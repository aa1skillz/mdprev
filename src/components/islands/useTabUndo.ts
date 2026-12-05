import type { RefObject } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { breakRun, emptyLog, fitReplay, hashText, logOf, pack, record as recordUndo, unpack, type Replay, type ULog, type UStep } from '../../lib/studio/undo-log';
import { deleteUndo, getUndo, pruneUndo, putUndo } from '../../lib/studio/undo-store';

type HistoryKey = { redo: boolean; at: number };
type UndoBinding = boolean | ULog | null;

/** Giữ nhật ký từng tab và dựng lại ngăn xếp undo gốc trên cùng textarea. */
export function useTabUndo(
  src: string,
  getTextarea: () => HTMLTextAreaElement | null,
  canPersist: () => boolean,
) {
  const nativeRedo = useRef(false);
  // Ghi nhật ký theo tab và dựng lại phần undo native của tab đó khi ô soạn lấy focus.
  const ulog = useRef<ULog>(emptyLog()), ulogId = useRef(''), ulogs = useRef(new Map<string, ULog>()), ulText = useRef(src);
  const pendingU = useRef<{ text: string; p: Replay; keys: HistoryKey[] | undefined } | null>(null); // đã có nhật ký cho văn bản đang trong ô nhưng ngăn xếp gốc chưa dựng lại
  const readingUndo = useRef<{ keys: HistoryKey[]; done: Promise<void> } | null>(null);
  const interrupted = useRef<UStep>(undefined);
  const needsReplay = useRef(false);
  const replaying = useRef(false), undoSig = useRef(new Map<string, string | null>()), undoPruned = useRef(false);
  const [, setUndoTick] = useState(0); // render lại nút Undo/Redo sau khi dựng lại ngăn xếp
  const atBoundary = (redo: boolean) => {
    const { floor, steps, idx } = ulog.current;
    return floor !== undefined && (redo ? idx >= steps.length : idx <= floor);
  };
  const emptyBoundedLog = (): ULog => ({ ...emptyLog(), floor: 0 });

  // ---- nhật ký undo từng tab: ghi ở onInput, lưu IndexedDB (DB riêng), dựng lại ngăn xếp gốc bằng replay ----
  /** Lưu (hoặc xoá, nếu không còn gì để undo) nhật ký của một tab. Chỉ cửa sổ giữ khoá soạn mới ghi. */
  const saveUndoFor = (id: string, l: ULog, text: string, replace = false) => {
    if (!id || !canPersist()) return;
    const rec = pack(l, text), sig = rec ? hashText(JSON.stringify(rec)) : '';
    const previous = undoSig.current.get(id);
    if (previous === sig || (!rec && !replace && previous === null)) return;
    undoSig.current.set(id, sig);
    void (rec ? putUndo(id, rec) : deleteUndo(id)).catch(() => undoSig.current.delete(id));
  };
  /** Chuẩn bị dựng lại ngăn xếp gốc cho `text`: không hợp lệ (không khớp, hỏng) thì nhật ký bị bỏ. */
  const armUndo = (u: Replay | null, text: string, keys?: HistoryKey[]) => {
    const p = u ? fitReplay(u, text.split('\n').length) : null;
    ulog.current = p ? logOf(p) : emptyBoundedLog();
    pendingU.current = p?.steps.length ? { text, p, keys } : null;
    nativeRedo.current = false;
  };
  const execHistory = (redo: boolean) => {
    if (atBoundary(redo)) return;
    try { document.execCommand(redo ? 'redo' : 'undo'); } catch { /* bỏ qua */ }
  };
  /** Dựng lại ngăn xếp undo gốc: ô về văn bản đầu, `insertText` từng bước (đặt vùng chọn trước mỗi bước để trình duyệt không gộp), rồi undo các bước nằm sau con trỏ thành redo. */
  const flushU = () => {
    const pw = pendingU.current, t = getTextarea();
    if (!pw || !t || t.readOnly) return;
    pendingU.current = null;
    if (t.value !== pw.text) { ulog.current = emptyBoundedLog(); return; }
    const { p } = pw, sel = [t.selectionStart, t.selectionEnd, t.selectionDirection] as const, top = t.scrollTop;
    replaying.current = true;
    let ok = false;
    const t0 = performance.now();
    try {
      if (document.activeElement !== t) t.focus({ preventScroll: true });
      t.value = p.base;
      for (const st of p.steps) {
        if (performance.now() - t0 > 1500) throw new Error('replay too slow'); // máy/tài liệu quá nặng: bỏ, chấp nhận không có undo hơn là đơ
        t.setSelectionRange(st.f, st.f + st.d.length);
        if (st.i === '') document.execCommand('delete'); else document.execCommand('insertText', false, st.i);
      }
      for (let k = p.steps.length; k > p.idx; k--) document.execCommand('undo');
      ok = t.value === pw.text;
    } catch { ok = false; }
    if (!ok) { t.value = pw.text; ulog.current = emptyBoundedLog(); }
    t.setSelectionRange(sel[0], sel[1], sel[2]); t.scrollTop = top;
    replaying.current = false;
    setUndoTick((n) => n + 1);
    if (ok && pw.keys) for (const { redo, at } of pw.keys) {
      if (performance.now() - at < 2000) execHistory(redo);
    }
  };
  /** Đọc nhật ký đã lưu của tab chưa có trong bộ nhớ (sau reload, hoặc tab chưa chọn lần nào trong phiên này). */
  const adoptStoredUndo = (id: string, text: string) => {
    const keys: HistoryKey[] = [];
    const done = getUndo(id).then((rec) => {
      if (readingUndo.current?.keys !== keys) return; // trong lúc chờ đã gõ hoặc đổi tab
      readingUndo.current = null;
      if (!rec) return;
      const u = unpack(rec, text); if (!u) return;
      armUndo(u, text, keys);
      undoSig.current.set(id, hashText(JSON.stringify(rec)));
      const t = getTextarea();
      if (t && document.activeElement === t && !t.readOnly) flushU();
      else setUndoTick((n) => n + 1);
    }).catch(() => { if (readingUndo.current?.keys === keys) readingUndo.current = null; });
    readingUndo.current = { keys, done };
  };
  const waitForRead = () => {
    const read = readingUndo.current;
    return read && Promise.race([read.done, new Promise<void>((resolve) => setTimeout(resolve, 1500))]);
  };
  /** Gắn nhật ký cho tab. Khi thay tại chỗ, truyền true để bỏ lịch sử, null để giữ bản lưu, hoặc nhật ký đã chụp để replay. */
  const bindUndo = (id: string, text: string, replacement: UndoBinding) => {
    const prev = ulogId.current;
    if (prev && prev !== id && !readingUndo.current) { ulogs.current.set(prev, ulog.current); saveUndoFor(prev, ulog.current, ulText.current); } // chỉ lưu nếu đã đọc nhật ký tab vừa rời
    readingUndo.current = null;
    const known = typeof replacement === 'object' ? replacement : replacement ? undefined : ulogs.current.get(id);
    ulogs.current.delete(id);
    interrupted.current = undefined; needsReplay.current = false;
    ulogId.current = id; ulText.current = text;
    armUndo(known ? unpack(pack(known, text), text) : null, text);
    // Lượt đọc hết hạn khi Replace: bắt đầu lịch sử native mới, giữ bản lưu qua cả autosave và đổi tab.
    if (replacement === null) undoSig.current.set(id, null);
    else if (replacement) saveUndoFor(id, ulog.current, text, true);
    else if (!known) adoptStoredUndo(id, text);
    if (pendingU.current && document.activeElement === getTextarea()) flushU();
    else if (pendingU.current) setUndoTick((n) => n + 1);
  };

  const restore = (id: string, text: RefObject<string>) => {
    ulogId.current = id;
    adoptStoredUndo(id, text.current);
  };
  const syncValue = () => {
    const t = getTextarea();
    // Render có thể trễ hơn khi đang gõ nhanh. So với giá trị thật của ô soạn.
    if (t && !replaying.current && t.value !== ulText.current) {
      resetLog(t.value);
    }
  };
  const saveActive = (id: string, text: RefObject<string>) => {
    if (!readingUndo.current && ulogId.current === id && ulText.current === text.current) saveUndoFor(id, ulog.current, ulText.current);
  };
  const drop = (id: string) => {
    ulogs.current.delete(id);
    undoSig.current.delete(id);
    void deleteUndo(id).catch(() => undefined);
  };
  const prune = (ids: Set<string>) => {
    if (!undoPruned.current) { undoPruned.current = true; void pruneUndo(ids); }
  };

  const resetLog = (text: string) => { armUndo(null, text); ulText.current = text; readingUndo.current = null; interrupted.current = undefined; needsReplay.current = false; };
  /** Undo/redo bằng lịch sử gốc của ô soạn (commit đi qua execCommand nên cùng một ngăn xếp với Ctrl+Z). */
  const qce = (c: string) => { try { return document.queryCommandEnabled(c); } catch { return true; } };
  const availability = () => ulog.current.floor !== undefined
    ? { canUndo: !atBoundary(false), canRedo: !atBoundary(true) }
    : { canUndo: qce('undo'), canRedo: nativeRedo.current && qce('redo') };
  // Blink đóng nhóm gõ khi morph gỡ nút. Chỉ dựng lại ngăn xếp nếu lần gõ sau thực sự nối vào nhóm bị ngắt.
  const domRemoved = () => {
    const l = ulog.current;
    if (l.run && document.activeElement === getTextarea()) interrupted.current = l.steps[l.idx - 1];
  };
  const prepareHistory = () => {
    const t = getTextarea();
    if (needsReplay.current && t && !t.readOnly && t.value === ulText.current) {
      needsReplay.current = false;
      armUndo(unpack(pack(ulog.current, t.value), t.value), t.value);
    }
    flushU();
  };
  const stepHistory = (redo: boolean) => { const t = getTextarea(); if (!t) return; t.focus(); prepareHistory(); execHistory(redo); };

  const onKeyDown = (ev: KeyboardEvent) => {
    if (pendingU.current) flushU(); // Ctrl+Z đầu tiên sau reload/đổi tab: dựng lại ngăn xếp gốc trước khi trình duyệt xử lý phím
    const keys = readingUndo.current?.keys;
    if ((keys || needsReplay.current || ulog.current.floor !== undefined) && !ev.defaultPrevented && !ev.isComposing && !ev.altKey && getTextarea()?.readOnly === false) {
      const mac = /Mac|iPhone|iPad/.test(navigator.platform);
      const mod = mac ? ev.metaKey && !ev.ctrlKey : ev.ctrlKey && !ev.metaKey;
      const key = ev.key.toLowerCase();
      if (mod && (key === 'z' || (!mac && key === 'y' && !ev.shiftKey))) {
        const redo = key === 'y' || ev.shiftKey;
        if (keys) {
          ev.preventDefault();
          keys.push({ redo, at: performance.now() });
        } else {
          prepareHistory();
          if (atBoundary(redo)) ev.preventDefault();
        }
      }
    }
    if (ev.key.length > 1 && /^(Arrow|Home$|End$|Page)/.test(ev.key)) breakRun(ulog.current); // con trỏ nhảy chỗ khác: chữ gõ tiếp theo là bước undo mới
  };
  const onInput = (ev: InputEvent, lastInput: RefObject<number>, inCommit: RefObject<boolean>) => {
    if (replaying.current) return false;
    const it = ev.inputType;
    nativeRedo.current = it === 'historyUndo' || (it === 'historyRedo' && nativeRedo.current);
    lastInput.current = performance.now();
    const v = (ev.target as HTMLTextAreaElement).value;
    readingUndo.current = null;
    if (pendingU.current) { pendingU.current = null; ulog.current = emptyBoundedLog(); }
    recordUndo(ulog.current, ulText.current, v, it, inCommit.current);
    const l = ulog.current;
    if (interrupted.current && l.run && l.steps[l.idx - 1] === interrupted.current && v !== ulText.current) needsReplay.current = true;
    interrupted.current = undefined;
    ulText.current = v;
    return true;
  };
  return {
    bind: bindUndo, flush: flushU, restore, syncValue, saveActive, drop, prune, resetLog, availability,
    waitForRead,
    snapshot: (text: string): UndoBinding => readingUndo.current ? null : ulText.current === text ? ulog.current : true,
    onBeforeInput: (ev: InputEvent) => {
      if (!replaying.current && (ev.inputType === 'historyUndo' || ev.inputType === 'historyRedo') && atBoundary(ev.inputType === 'historyRedo')) ev.preventDefault();
    },
    stepHistory, domRemoved, onInput, onKeyDown, breakRun: () => breakRun(ulog.current),
  };
}
