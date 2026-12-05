/**
 * Giữ chỗ khi đọc (MarkdownStudio gọi một lần): nhớ vị trí đọc theo tab, giữ chỗ khi chuyển Write ↔ Read, tiến độ + số phút còn lại ở Read.
 * Mọi tính toán nằm ở `lib/studio/reading.ts` (neo theo dòng nguồn) và `lib/studio/read-store.ts` (khoá lưu); ở đây chỉ nối với React.
 *
 * Bề mặt (`Surf`): src (Edit) · split · pv (Read) · zw (Zen Write) · zr (Zen Read). Bản xem chỉ đo được khi nó đang hiện, nên
 * khoảng đang thấy được ĐO NGAY TRONG LÚC RENDER khi bề mặt vừa đổi (DOM vẫn là của bề mặt cũ), còn việc cuộn làm ở layout effect sau commit.
 */
import { useEffect, useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import { KEYS, readJson, writeJson } from '../../lib/storage';
import { anchorForLine, flashEl, holdAnchor, jumpToHeading, minsLeft, readAnchor, readPct, type Anchor, type ReadView } from '../../lib/studio/reading';
import { docSig, parseReadMap, pruneRead, putRead, usableRead } from '../../lib/studio/read-store';

export type Surf = 'src' | 'split' | 'pv' | 'zw' | 'zr';

export interface ReadCtx {
  out: HTMLElement | null; doc: HTMLElement | null;
  view: 'src' | 'split' | 'pv'; zen: boolean; zr: boolean;
  documentVersion: number; previewReady: boolean; src: string; html: string; pvStale: boolean; tabId: string; words: number;
  /** cửa sổ này được ghi (giữ khoá soạn, không chỉ đọc, không ở workspace) */
  persist: boolean; syncOn: boolean;
  /** dòng nguồn của con trỏ; `zenRead` = ô soạn đang ẩn ở mặt Read của Zen (lấy vị trí đã lưu, vì vùng chọn của ô ẩn có thể bị đặt lại) */
  caretLine: (zenRead: boolean) => number;
  /** đưa con trỏ tới đầu dòng và cuộn ô soạn tới đó (không lấy focus) */
  placeCaret: (line: number) => void;
  /** cuộn ô soạn tới dòng, giữ nguyên con trỏ */
  scrollEditor: (line: number) => void;
  /** kéo bản xem theo ô soạn (sync scroll của Split) */
  syncPreview: () => void;
}

export const surfOf = (c: Pick<ReadCtx, 'view' | 'zen' | 'zr'>): Surf => (c.zen ? (c.zr ? 'zr' : 'zw') : c.view);
const readish = (s: Surf | null) => s === 'pv' || s === 'zr';
const ON_READ = (c: ReadCtx) => (c.view === 'pv' && !c.zen) || (c.zen && c.zr);

interface State {
  surf: Surf; from: Surf | null; tab: string; version: number;
  last: ReadView | null; cursor: number;
  pending: string | null; settled: boolean; holding: boolean; placing: boolean; placeTok: number;
  stop: (() => void) | null; saveT: number; raf: number; pruneKey: string; leftText: string;
}

export function useReadingPlace(get: () => ReadCtx) {
  const g = useRef(get); g.current = get;
  const c0 = get();
  const surf = surfOf(c0);
  const S = useRef<State>({ surf, from: null, tab: c0.tabId, version: c0.documentVersion, last: null, cursor: 1, pending: c0.tabId, settled: false, holding: false, placing: false, placeTok: 0, stop: null, saveT: 0, raf: 0, pruneKey: '', leftText: '' });
  const s = S.current;
  const barRef = useRef<HTMLElement>(null);
  const leftRef = useRef<HTMLSpanElement>(null);

  // ---- lúc render: bề mặt hoặc tab vừa đổi, DOM vẫn của bản cũ ----
  if (c0.tabId !== s.tab || c0.documentVersion !== s.version) { // đổi tab: không giữ chỗ theo chế độ, mà khôi phục vị trí đã lưu của tab mới (effect bên dưới)
    s.stop?.(); s.stop = null; s.holding = false; s.placing = false; s.placeTok++;
    s.tab = c0.tabId; s.version = c0.documentVersion; s.pending = c0.tabId; s.settled = false; s.from = null; s.surf = surf; s.last = null;
  } else if (surf !== s.surf) {
    s.placing = false; s.placeTok++;
    const was = s.surf;
    s.from = was;
    s.last = (was === 'pv' || was === 'zr' || was === 'split') && c0.out && c0.doc ? readAnchor(c0.out, c0.doc) : null;
    s.cursor = c0.caretLine(was === 'zr');
    s.surf = surf;
  }

  const api = useMemo(() => {
    const ctx = () => g.current();
    const hold = (a: Anchor, at: number) => {
      const c = ctx(); if (!c.out || !c.doc) return;
      S.current.stop?.();
      S.current.holding = true;
      S.current.stop = holdAnchor(c.out, c.doc, a, { at, ready: () => ctx().documentVersion === c.documentVersion && ctx().previewReady, quiet: !c.zen && matchMedia('(max-width: 640px)').matches ? 1200 : 700, onStop: () => { S.current.holding = false; S.current.stop = null; save(); } });
    };
    const progress = () => {
      const c = ctx(), o = c.out, bar = barRef.current, left = leftRef.current;
      const p = c.view === 'pv' && !c.zen && o ? readPct(o.scrollTop, o.scrollHeight, o.clientHeight) : null;
      if (bar) {
        bar.hidden = p === null;
        if (p !== null && o) bar.style.transform = `scaleX(${(o.scrollTop / Math.max(1, o.scrollHeight - o.clientHeight)).toFixed(4)})`;
      }
      if (left) {
        const t = p === null ? '' : `${minsLeft(c.words, p)} min left`;
        if (t !== S.current.leftText) { S.current.leftText = t; left.textContent = t; }
        left.hidden = p === null;
      }
    };
    const save = () => {
      clearTimeout(S.current.saveT);
      const c = ctx(), st = S.current;
      if (!c.persist || st.holding || st.pending !== null || c.pvStale || c.src.trim() === '' || !c.out || !c.doc || !ON_READ(c)) return;
      const v = readAnchor(c.out, c.doc); if (!v) return;
      st.last = v;
      const rec = { l: v.anchor.line, f: Math.round(v.anchor.frac * 1000) / 1000, k: docSig(c.src) };
      const m = parseReadMap(readJson<unknown>(KEYS.mdRead, {}));
      const cur = m[c.tabId];
      if (cur && cur.l === rec.l && cur.f === rec.f && cur.k === rec.k) return;
      writeJson(KEYS.mdRead, putRead(m, c.tabId, rec));
    };
    return {
      hold, save, progress,
      isPlacing: () => S.current.placing,
      /** Cuộn của bản xem (gọi từ onScroll): cập nhật tiến độ ngay khung sau, lưu vị trí khi ngừng cuộn ~250 ms. */
      onScroll() {
        const st = S.current;
        cancelAnimationFrame(st.raf); st.raf = requestAnimationFrame(progress);
        clearTimeout(st.saveT); st.saveT = window.setTimeout(save, 250);
      },
      /** Heading đích của Outline, hash, mục lục: cuộn rồi nháy. Là ý định của người dùng nên dừng việc giữ chỗ đang chạy. */
      jump(el: HTMLElement, smooth = false) {
        const c = ctx(); if (!c.out) return;
        S.current.stop?.();
        jumpToHeading(c.out, el, smooth);
      },
      flash: flashEl,
      /** Dừng việc giữ chỗ đang chạy: dùng trước khi cuộn bản xem bằng code theo ý người dùng (Find). */
      stop() { S.current.stop?.(); },
      /** Tab gỡ hẳn thì bỏ vị trí của nó (gọi trong persistTabs); chỉ làm khi tập id đổi. */
      prune(ids: ReadonlySet<string>) {
        const key = [...ids].sort().join(',');
        if (key === S.current.pruneKey) return;
        S.current.pruneKey = key;
        const m = parseReadMap(readJson<unknown>(KEYS.mdRead, {}));
        const next = pruneRead(m, ids);
        if (Object.keys(next).length !== Object.keys(m).length) writeJson(KEYS.mdRead, next);
      },
    };
  }, []);

  // ---- khôi phục vị trí đã lưu: mở lại, reload, đổi tab (chỉ ở Read và Zen Read; Split do sync scroll lo) ----
  useEffect(() => {
    const st = S.current, c = g.current();
    if (st.pending !== c.tabId || c.pvStale) return;
    if (c.src.trim() === '') { st.pending = null; st.settled = true; return; } // tài liệu mới/trống: không đè gì
    if (!c.html) return; // lần dựng đầu chưa xong
    if (!ON_READ(c)) { st.pending = null; st.settled = true; return; }
    if (!c.out || !c.doc || !c.out.clientHeight) return;
    st.pending = null; st.settled = true;
    const a = usableRead(parseReadMap(readJson<unknown>(KEYS.mdRead, {}))[c.tabId], c.src);
    if (a) api.hold(a, 0);
  }, [c0.tabId, c0.html, c0.pvStale, surf]);

  // ---- chuyển Write ↔ Read: giữ chỗ (layout effect: cuộn trước khi vẽ để không thấy nhảy) ----
  useLayoutEffect(() => {
    const st = S.current, from = st.from; st.from = null;
    const c = g.current(), to = surfOf(c);
    if (!from || from === to || !st.settled) return;
    if (readish(to)) {
      if (!c.out || !c.doc) return;
      const last = st.last;
      if (last && (readish(from) || (from === 'split' && st.cursor >= last.topLine && st.cursor <= last.botLine))) { api.hold(last.anchor, 0); return; } // Read ↔ Zen Read, hoặc Split mà con trỏ đang thấy ở bản xem: giữ nguyên chỗ đang đọc
      api.hold((c.pvStale ? null : anchorForLine(c.out, c.doc, st.cursor)) ?? { line: st.cursor, frac: 0 }, 0.3); // từ ô soạn: bản xem tới đúng dòng con trỏ
    } else if (to === 'split' && (from === 'src' || from === 'zw')) {
      if (c.syncOn && !c.pvStale) c.syncPreview();
      else if (c.out && c.doc) api.hold((c.pvStale ? null : anchorForLine(c.out, c.doc, st.cursor)) ?? { line: st.cursor, frac: 0 }, 0.3);
    } else if (readish(from)) { // Read → Edit/Split/Zen Write: ô soạn tới chỗ đang đọc
      const last = st.last; if (!last) return;
      const my = ++st.placeTok;
      st.placing = true; // scroll do reflow/hold chưa được kéo ngược editor trước khi khôi phục xong
      if (to === 'split' && c.out && c.doc) api.hold(last.anchor, 0); // Split: bản xem thu hẹp và reflow; giữ chỗ đang đọc (goToLine bên dưới tạm chặn sync scroll 250 ms)
      // Ô soạn vừa hiện: lớp tô màu (rộng `--zw`, cửa sổ ảo) chỉ có kích thước đúng sau các effect của studio và một khung hình, mà yOfLine đo trên lớp đó. Đợi hai khung rồi mới cuộn.
      const cursor = st.cursor, inRange = cursor >= last.topLine && cursor <= last.botLine, line = Math.max(1, Math.round(last.topLine));
      // Hai khung đầu sau khi ô soạn hiện có thể kéo dài ~100 ms (WebKit): người dùng gõ hay nhấp trong lúc đó thì đừng giành lại con trỏ của họ
      let touched = false;
      const touch = () => { touched = true; };
      document.addEventListener('keydown', touch, true); document.addEventListener('pointerdown', touch, true);
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (S.current.placeTok === my) S.current.placing = false;
        document.removeEventListener('keydown', touch, true); document.removeEventListener('pointerdown', touch, true);
        if (touched || S.current.placeTok !== my || S.current.surf !== to) return; // người dùng đã gõ/nhấp, hoặc đã đổi chế độ tiếp
        const x = g.current();
        if (from === 'pv' && x.caretLine(false) !== cursor) return; // con trỏ đã được đặt lại từ lúc đổi chế độ (nhấp đúp một khối ở Read gọi goToLine ở setTimeout 0, đến trước hai khung này): giữ nguyên, đừng kéo về chỗ đang đọc
        if (inRange) x.scrollEditor(cursor); // con trỏ đang thấy ở bản xem: giữ con trỏ, đưa nó vào giữa
        else x.placeCaret(line); // con trỏ đã ra khỏi vùng đang đọc: viết tiếp ở chỗ đang đọc
      }));
    }
  }, [surf]);

  // ---- tiến độ (Read thường): theo cuộn, đổi kích thước (Mermaid, ảnh, font), nội dung và số chữ ----
  useEffect(() => {
    const st = S.current; const c = g.current();
    cancelAnimationFrame(st.raf); st.raf = requestAnimationFrame(api.progress);
    if (!(c.view === 'pv' && !c.zen) || !c.out || !c.doc || typeof ResizeObserver !== 'function') return;
    const ro = new ResizeObserver(() => { cancelAnimationFrame(st.raf); st.raf = requestAnimationFrame(api.progress); });
    ro.observe(c.out); ro.observe(c.doc);
    return () => ro.disconnect();
  }, [surf, c0.html, c0.words]);

  // ---- rời trang / ẩn tab: lưu ngay, không chờ ngừng cuộn ----
  useEffect(() => {
    const flush = () => api.save();
    const hide = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', hide); window.addEventListener('pagehide', flush);
    return () => { document.removeEventListener('visibilitychange', hide); window.removeEventListener('pagehide', flush); S.current.stop?.(); clearTimeout(S.current.saveT); cancelAnimationFrame(S.current.raf); };
  }, []);

  return { ...api, barRef, leftRef };
}
