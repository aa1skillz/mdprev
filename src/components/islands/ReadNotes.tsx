/**
 * Highlight và ghi chú trong bản xem (Read, Zen Read). Nạp lười (MarkdownStudio gọi `mount` khi bản xem có vùng chọn, khi tab đã có ghi chú,
 * khi mở tab Notes hay lệnh Palette); ngân sách tools/js-budget.cjs rất sát nên mọi thứ (lõi, IndexedDB, giao diện) nằm ở chunk này.
 * Một controller duy nhất (singleton) giữ ghi chú của tab đang mở; thanh nổi, ô sửa và danh sách Notes (tab Inspector) cùng đọc nó.
 * Vẽ bằng CSS.highlights (không sửa DOM bản xem); nhảy tới ghi chú đi qua `hold` của useReadingPlace.
 */
import { render } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { on } from '../../lib/bus';
import type { Anchor } from '../../lib/studio/reading';
import { expandToWord, locate, lineAt, quoteAt, trimSpan, type Span } from '../../lib/studio/notes/anchor';
import { hits, indexDoc, paint, rangeOf, setCur, spanOfRange, supported, unpaint } from '../../lib/studio/notes/dom';
import { addNote, COLOR_NAMES, coveringNote, excerpt, newId, patchNote, reanchor, removeNote, restoreNote, sortNotes, uncoveredSpans, type Color, type Note } from '../../lib/studio/notes/model';
import { getNotes, putNotes } from '../../lib/studio/notes/store';
import { Icon } from './icons';
import { keyboardLayer, layerNavigation, layerRequests } from './studio-layers';

export interface NotesCtx {
  out: HTMLElement | null; doc: HTMLElement | null; tab: string;
  claimLayer: () => void;
  /** đang ở mặt đọc: Read hoặc Zen Read */
  read: boolean;
  /** cửa sổ giữ khoá soạn (được ghi) */
  rw: boolean;
  /** chế độ workspace (bản sao skill, vault): tắt hẳn vì id tab dùng chung cho nhiều file */
  off: boolean;
  hold: (a: Anchor, at: number) => void;
  /** toạ độ nội dung y của bản xem → Anchor (reading.ts: anchorAt trên measureRows); truyền vào để chunk này không kéo reading.ts ra chunk riêng */
  at: (y: number) => Anchor;
  /** đưa con trỏ ô soạn tới dòng (Edit) */
  goto: (line: number) => void;
  /** đóng pane Inspector (dưới 900px nó phủ lên bản xem) */
  closeInsp: () => void;
}
export interface NotesApi { sync(): void }

interface Bar { range: Range }
interface Edit { id: string; fresh: boolean }
interface Undo { note: Note; at: number; tab: string }

const SAVE_MS = 300, FLASH_MS = 1600, UNDO_MS = 6000;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const narrow = () => matchMedia('(max-width: 899px)').matches;

class Controller {
  get: () => NotesCtx;
  tab = '';
  notes: Note[] = [];
  loaded = false;
  ok = supported();
  ranges = new Map<string, Range>();
  pos = new Map<string, number>();
  /** phím h/n tới khi ghi chú của tab chưa nạp xong: chạy lại ngay sau khi nạp (không nuốt phím) */
  pending: { a: { type: string; note?: boolean }; at: number; finish: () => boolean } | null = null;
  lines = new Map<string, number>();
  bar: Bar | null = null;
  edit: Edit | null = null;
  undo: Undo | null = null;
  color: Color = 1;
  /** chữ đang gõ trong ô sửa (Layer ghi vào), để Esc/nhấp ra ngoài lưu được */
  draft: string | null = null;
  subs = new Set<() => void>();
  saveT = 0; raf = 0; flashT = 0; undoT = 0; selRaf = 0;
  mo: MutationObserver | null = null;
  watched: HTMLElement | null = null;
  host: HTMLElement | null = null;

  constructor(get: () => NotesCtx) {
    this.get = get;
    document.addEventListener('selectionchange', this.onSel);
    document.addEventListener(layerNavigation, () => { this.close(this.draft); this.hideBar(true); });
    on<{ type: string; note?: boolean }>('key', this.onKey); // phím h, n qua lib/keys.ts (Shell phát lên bus)
    window.addEventListener('pagehide', this.flush);
    window.addEventListener('keydown', this.onEsc, true); // capture, gắn một lần: không đua với lần hiện thanh nổi; chỉ chặn Escape khi lớp của mình đang mở
    document.addEventListener('visibilitychange', this.onVis);
    window.addEventListener('scroll', this.onScroll, true);
    window.addEventListener('resize', this.onScroll);
    this.sync();
    this.onSel();
  }

  emit() { for (const f of this.subs) f(); }
  sub(f: () => void) { this.subs.add(f); return () => { this.subs.delete(f); }; }

  /** Tab đổi (nạp ghi chú của tab mới) hoặc bản xem đổi (vẽ lại). */
  sync = () => {
    const c = this.get();
    this.watch(c.out);
    this.mountHost(c.out);
    if (c.tab !== this.tab) {
      this.flush();
      this.tab = c.tab; this.notes = []; this.loaded = false; this.edit = null; this.bar = null; this.undo = null;
      this.ranges.clear(); this.pos.clear(); unpaint(); this.emit();
      const tab = c.tab;
      if (!this.ok) { this.loaded = true; this.emit(); return; }
      getNotes(tab).catch(() => [] as Note[]).then((list) => {
        if (this.tab !== tab) return;
        this.notes = list; this.loaded = true; this.repaint(); this.emit();
        this.checkSel(); // vùng chọn có sẵn từ trước khi nạp xong (lần nạp đầu do chính vùng chọn kích hoạt)
        const p = this.pending; this.pending = null;
        if (p?.finish() && performance.now() - p.at < 3000) this.onKey(p.a);
      });
      return;
    }
    this.schedule();
    this.onSel(); // đổi chế độ (Read → Edit/Split): thanh nổi chỉ thuộc mặt đọc
  };

  watch(out: HTMLElement | null) {
    if (out === this.watched) return;
    this.mo?.disconnect(); this.watched?.removeEventListener('click', this.click);
    this.watched = out;
    if (!out) return;
    this.mo = new MutationObserver(() => this.schedule());
    this.mo.observe(out, { childList: true, subtree: true, characterData: true, attributeFilter: ['data-line'] });
    out.addEventListener('click', this.click);
  }

  mountHost(out: HTMLElement | null) {
    const pv = out?.closest('.pv');
    if (!pv || (this.host && this.host.parentElement === pv)) return;
    this.host?.remove();
    const h = document.createElement('div');
    h.className = 'pv-nhost'; h.style.display = 'contents'; h.setAttribute('data-noprint', '');
    pv.append(h);
    this.host = h;
    render(<Layer c={this} />, h);
  }

  schedule() { cancelAnimationFrame(this.raf); this.raf = requestAnimationFrame(() => { this.repaint(); this.emit(); }); }

  /** Dựng lại chỉ mục chữ, định vị lại mọi ghi chú, đăng ký lại highlight. Range cũ chết sau mỗi lần render lại. */
  repaint() {
    const c = this.get();
    this.ranges.clear(); this.pos.clear(); this.lines.clear();
    if (!this.ok || c.off || !c.doc || !this.notes.length) { unpaint(); return; }
    const d = indexDoc(c.doc);
    const byColor: Range[][] = [[], [], [], []], txt: Range[] = [];
    let drift: Note[] | null = null;
    for (const n of this.notes) {
      const s = locate(d.ix, n); if (!s) continue;
      const r = rangeOf(d, s); if (!r) continue;
      this.ranges.set(n.id, r); this.pos.set(n.id, s.start); this.lines.set(n.id, lineAt(d.ix, s.start));
      byColor[n.color - 1]!.push(r);
      if (n.note.trim()) txt.push(r);
      const upd = c.rw ? reanchor(n, quoteAt(d.ix, s)) : null;
      if (upd) (drift ??= [...this.notes]).splice(drift.findIndex((x) => x.id === n.id), 1, upd);
    }
    const curId = this.edit?.id;
    paint(byColor, txt, curId ? this.ranges.get(curId) ?? null : null);
    if (drift) { this.notes = drift; this.save(); } // ngữ cảnh/dòng mới: lần định vị sau chắc hơn (không đổi chữ, không vẽ lại)
  }

  save() { clearTimeout(this.saveT); this.saveT = window.setTimeout(this.flush, SAVE_MS); }
  flush = () => {
    if (!this.saveT) return;
    clearTimeout(this.saveT); this.saveT = 0;
    if (this.get().rw && this.loaded) void putNotes(this.tab, this.notes).catch(() => undefined);
  };
  onVis = () => { if (document.visibilityState === 'hidden') this.flush(); };

  commit(next: Note[]) { this.notes = next; this.repaint(); this.save(); this.emit(); }

  // ---- vùng chọn → thanh nổi ----
  canCreate() { const c = this.get(); return this.ok && this.loaded && c.read && c.rw && !c.off && !!c.doc; }
  onSel = () => { cancelAnimationFrame(this.selRaf); this.selRaf = requestAnimationFrame(this.checkSel); };
  checkSel = () => {
    const c = this.get(), s = getSelection();
    let bar: Bar | null = null;
    if (this.canCreate() && s && s.rangeCount && !s.isCollapsed && c.doc) {
      const r = s.getRangeAt(0);
      if (c.doc.contains(r.commonAncestorContainer) && !r.collapsed) bar = { range: r.cloneRange() };
    }
    if (!bar && !this.bar) return;
    this.bar = bar; this.emit();
  };
  hideBar(collapse: boolean) { if (collapse) getSelection()?.removeAllRanges(); this.bar = null; this.emit(); }

  create(color: Color, withNote: boolean) {
    const c = this.get(), b = this.bar;
    if (!b || !c.doc || !this.canCreate()) { this.hideBar(false); return; }
    const d = indexDoc(c.doc), s0 = spanOfRange(d, c.doc, b.range);
    if (!s0) { this.hideBar(true); return; }
    const s = expandToWord(d.ix, s0); // tô theo từ: vùng chọn dừng giữa từ thì lấy hết từ
    // Dùng cùng chỉ mục với vùng chọn vì bản xem có thể vừa đổi trước khi repaint chạy.
    const spans = new Map<string, Span>();
    for (const n of this.notes) {
      const at = locate(d.ix, n);
      if (at) spans.set(n.id, at);
    }
    const dup = coveringNote(spans, s) ?? coveringNote(spans, s0);
    if (dup) {
      this.hideBar(true);
      const old = this.notes.find((x) => x.id === dup);
      if (old && old.color !== color) this.recolor(dup, color); // khác màu: đổi màu mục có sẵn
      else this.repaint(); // lấy Range hiện hành nếu bản xem vừa đổi
      if (withNote) this.open(dup, false); // n: sửa ghi chú của mục có sẵn
      else this.flash(dup); // cùng màu: chỉ nháy lại mục đó cho khách thấy nó đã có
      return;
    }
    const t = Date.now(), added: Note[] = [];
    for (const rest of uncoveredSpans(spans.values(), s)) {
      const part = trimSpan(d.ix, rest);
      if (part) added.push({ id: newId(t), color, note: '', t, ...quoteAt(d.ix, part) });
    }
    this.hideBar(true);
    if (!added.length) return;
    this.color = color;
    this.commit(added.reduce(addNote, this.notes));
    const first = withNote ? added.find((n) => this.ranges.has(n.id)) : undefined;
    if (first) this.open(first.id, true);
  }

  onKey = (a: { type: string; note?: boolean }) => {
    if (a.type !== 'note' || keyboardLayer()) return;
    if (!this.bar) this.checkSel(); // phím tới trước khung hình kế (selectionchange chưa kịp dựng thanh)
    if (this.bar) this.create(this.color, !!a.note);
    else if (!this.loaded && this.ok && this.get().read && !getSelection()?.isCollapsed) {
      this.pending = { a, at: performance.now(), finish: layerRequests.claim(() => { this.pending = null; }) };
    }
  };
  /** Esc đóng lớp trên cùng (ô sửa, rồi thanh nổi) trước khi tới Zen. Lightbox mở, hay focus ở ô nhập/hộp thoại khác: không phải việc của mình. */
  onEsc = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || (!this.bar && !this.edit)) return;
    const layer = keyboardLayer();
    if (layer && !this.host?.contains(layer)) return;
    const a = document.activeElement, mine = !!a && !!this.host?.contains(a);
    if (!mine && a?.closest('input, textarea, select, [role="dialog"], [contenteditable="true"]')) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (this.edit) this.close(this.draft); else this.hideBar(true);
  };
  onScroll = () => { if (this.bar || this.edit) this.emit(); };

  // ---- ô sửa ----
  open(id: string, fresh = false) {
    if (!this.ranges.has(id)) return;
    this.get().claimLayer();
    this.edit = { id, fresh };
    setCur(this.ranges.get(id) ?? null);
    this.emit();
  }
  close(text: string | null) {
    const e = this.edit; if (!e) return;
    this.edit = null; setCur(null);
    const n = this.notes.find((x) => x.id === e.id);
    if (n && text !== null && text !== n.note) this.commit(patchNote(this.notes, n.id, { note: text }));
    else this.emit();
  }
  recolor(id: string, color: Color) { this.color = color; this.commit(patchNote(this.notes, id, { color })); if (this.edit?.id === id) setCur(this.ranges.get(id) ?? null); }
  remove(id: string) {
    const at = this.notes.findIndex((x) => x.id === id); if (at < 0) return;
    const note = this.notes[at]!;
    if (this.edit?.id === id) { this.edit = null; setCur(null); }
    clearTimeout(this.undoT);
    this.undo = { note, at, tab: this.tab };
    this.undoT = window.setTimeout(() => { this.undo = null; this.emit(); }, UNDO_MS);
    this.commit(removeNote(this.notes, id));
  }
  restore() {
    const u = this.undo; if (!u) return;
    clearTimeout(this.undoT); this.undo = null;
    if (u.tab === this.tab) this.commit(restoreNote(this.notes, u.note, u.at)); else this.emit();
  }
  removeOrphans() { this.commit(this.notes.filter((n) => this.ranges.has(n.id))); }

  /** Nháy ghi chú đã có (không cuộn). */
  flash(id: string) {
    const r = this.ranges.get(id); if (!r) return;
    setCur(r); clearTimeout(this.flashT);
    this.flashT = window.setTimeout(() => { if (this.edit?.id !== id) setCur(null); }, FLASH_MS);
  }

  /** Nhảy tới ghi chú: bản xem đang hiện thì giữ chỗ bằng `hold` (neo theo dòng nguồn), không thì đưa con trỏ ô soạn tới dòng. */
  jump(id: string, then?: () => void) {
    const c = this.get(), r = this.ranges.get(id), line = this.lines.get(id) ?? 1;
    if (!r) return;
    if (narrow()) c.closeInsp();
    const o = c.out, doc = c.doc;
    if (o && doc && o.clientHeight) {
      c.hold(c.at(r.getBoundingClientRect().top - o.getBoundingClientRect().top + o.scrollTop), 0.3);
    } else c.goto(line);
    if (this.edit?.id !== id) { setCur(r); clearTimeout(this.flashT); this.flashT = window.setTimeout(() => { if (this.edit?.id !== id) setCur(null); }, FLASH_MS); }
    if (then) setTimeout(then, reduced() ? 0 : 60);
  }

  /** Nhấp chữ đã tô (vùng chọn rỗng, không phải liên kết/ảnh/nút) → mở ô sửa. */
  click = (ev: MouseEvent) => {
    const c = this.get();
    if (!this.ok || !c.read || !c.rw || c.off || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || !this.ranges.size) return;
    const s = getSelection(); if (s && !s.isCollapsed) return;
    const el = ev.target as Element | null;
    if (!el || !c.doc?.contains(el) || el.closest('a, button, img, input, label, summary, .cb-copy')) return;
    let best: [string, number] | null = null;
    for (const [id, r] of this.ranges) if (hits(r, ev.clientX, ev.clientY)) { const len = r.toString().length; if (!best || len < best[1]) best = [id, len]; }
    if (best) this.open(best[0]);
  };
}

let ctl: Controller | null = null;

export function mount(get: () => NotesCtx): NotesApi {
  if (!ctl) ctl = new Controller(get);
  else ctl.get = get;
  return { sync: () => ctl?.sync() };
}

/** `own`: Layer được dựng ngay trong constructor (biến `ctl` chưa gán) nên nhận controller qua prop. */
function useCtl(own?: Controller): Controller | null {
  const [, tick] = useState(0);
  const k = own ?? ctl;
  useLayoutEffect(() => k?.sub(() => tick((n) => n + 1)), []); // đăng ký đồng bộ lúc mount: useEffect trễ tới sau một khung (WebKit ~100 ms) và emit() rơi vào khoảng đó thì thanh nổi không bao giờ hiện
  return k;
}

/** Vị trí cố định gần một hình chữ nhật: trên (chuột) hoặc dưới (cảm ứng, tránh menu gốc của hệ điều hành), kẹp trong viewport. */
function place(el: HTMLElement | null, rect: DOMRect | null, below: boolean) {
  if (!el || !rect) return;
  el.style.visibility = rect.bottom < 0 || rect.top > innerHeight ? 'hidden' : ''; // vùng chọn/chữ đã cuộn ra khỏi màn hình: không treo thanh ở mép
  const w = el.offsetWidth, h = el.offsetHeight, vw = innerWidth, vh = innerHeight, gap = below ? 14 : 8;
  let top = below ? rect.bottom + gap : rect.top - h - gap;
  if (top < 8) top = rect.bottom + gap;
  if (top + h > vh - 8) top = Math.max(8, rect.top - h - gap);
  const left = Math.max(8, Math.min(rect.left + rect.width / 2 - w / 2, vw - w - 8));
  el.style.top = `${Math.round(top)}px`; el.style.left = `${Math.round(left)}px`;
}
/**
 * Ô sửa không được che chữ đã tô. Có lề trống bên phải cột chữ (màn rộng, Zen) thì đứng ở đó, ngang với dòng đầu của vùng tô;
 * không thì ở phía trên hoặc dưới vùng tô (cả khối, từ dòng đầu tới dòng cuối), phía nhiều chỗ hơn, kẹp trong khung nhìn.
 */
function placeEdit(el: HTMLElement | null, r: Range, ctx: NotesCtx) {
  if (!el) return;
  const rs = r.getClientRects(), first = rs[0] ?? r.getBoundingClientRect(), last = rs[rs.length - 1] ?? first;
  const w = el.offsetWidth, h = el.offsetHeight, vw = innerWidth, vh = innerHeight, gap = 8, m = 8;
  el.style.visibility = last.bottom < 0 || first.top > vh ? 'hidden' : ''; // chữ đã cuộn ra khỏi màn hình: không treo ô ở mép
  const dr = ctx.doc?.getBoundingClientRect(), orr = ctx.out?.getBoundingClientRect();
  const right = Math.min(vw, orr?.right ?? vw);
  let top: number, left: number;
  if (dr && dr.right + gap * 2 + w + m <= right) { // lề phải đủ rộng; chừa dock Zen ở góc trên và dải số liệu ở đáy
    left = dr.right + gap * 2; top = Math.max(56, Math.min(first.top, vh - h - 72));
  } else {
    const below = vh - last.bottom >= first.top; // phía nhiều chỗ hơn
    top = below ? last.bottom + gap : first.top - h - gap;
    top = Math.max(m, Math.min(top, vh - h - m));
    left = Math.max(m, Math.min(first.left + (last.right - first.left) / 2 - w / 2, vw - w - m));
  }
  el.style.top = `${Math.round(top)}px`; el.style.left = `${Math.round(left)}px`;
}
const coarse = () => matchMedia('(pointer: coarse)').matches;

function Swatches({ cur, hk, onPick, label }: { cur: Color | null; hk?: Color; onPick: (c: Color) => void; label: string }) {
  return (
    <span class="pv-nsw" role="group" aria-label={label}>
      {([1, 2, 3, 4] as Color[]).map((k) => (
        <button key={k} type="button" class="pv-nsw-b" data-c={k} aria-pressed={cur === null ? undefined : cur === k} aria-label={`${label}: ${COLOR_NAMES[k - 1]}`} title={COLOR_NAMES[k - 1]![0]!.toUpperCase() + COLOR_NAMES[k - 1]!.slice(1) + (hk === k ? ' (h)' : '')}
          onPointerDown={(e) => e.preventDefault()} onClick={() => onPick(k)}><i /></button>
      ))}
    </span>
  );
}

function Layer({ c }: { c: Controller }) {
  useCtl(c);
  const barEl = useRef<HTMLDivElement>(null), edEl = useRef<HTMLDivElement>(null), ta = useRef<HTMLTextAreaElement>(null);
  const from = useRef<Element | null>(null);
  const bar = c.bar, edit = c.edit, note = edit ? c.notes.find((n) => n.id === edit.id) : undefined;
  const [text, setText] = useState(''), textFor = useRef('');
  c.draft = edit && textFor.current === edit.id ? text : null; // chưa nạp chữ của ghi chú này (khung đầu sau khi mở): null = không đổi ghi chú

  useLayoutEffect(() => {
    if (bar) { const rs = bar.range.getClientRects(); const r = coarse() ? rs[rs.length - 1] : rs[0]; place(barEl.current, r ?? bar.range.getBoundingClientRect(), coarse()); }
    if (edit) { const r = c.ranges.get(edit.id); if (r) placeEdit(edEl.current, r, c.get()); }
  });
  // mở ô sửa: lấy chữ của ghi chú, focus ô nhập, nhớ nơi focus trước đó để trả lại
  useEffect(() => {
    if (!edit) return;
    setText(note?.note ?? ''); textFor.current = edit.id;
    from.current = document.activeElement;
    requestAnimationFrame(() => { const t = ta.current; if (t) { t.focus({ preventScroll: true }); t.setSelectionRange(t.value.length, t.value.length); } });
    return () => { // ô sửa đã gỡ: focus rơi về body thì trả cho nơi đã mở (bản xem, danh sách Notes); nhấp sang chỗ khác thì để yên
      const f = from.current;
      if (document.activeElement === document.body || !document.activeElement) (f instanceof HTMLElement && f.isConnected ? f : c.get().out)?.focus({ preventScroll: true });
    };
  }, [edit?.id]);
  // nhấp ra ngoài đóng ô sửa (lưu chữ); Esc do controller lo (onEsc)
  useEffect(() => {
    if (!edit) return;
    const onDown = (e: PointerEvent) => { if (c.edit && !edEl.current?.contains(e.target as Node)) c.close(c.draft); };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [!!edit]);

  const trap = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); c.close(c.draft); return; }
    if (e.key !== 'Tab') return;
    const fs = [...(edEl.current?.querySelectorAll<HTMLElement>('button, textarea') ?? [])], first = fs[0], last = fs[fs.length - 1], a = document.activeElement;
    if (!first || !last) return;
    if (e.shiftKey && a === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
  };

  return (
    <>
      {bar && !edit && (
        <div class="pv-nbar" ref={barEl} role="toolbar" aria-label="Highlight selection">
          <Swatches cur={null} hk={c.color} label="Highlight" onPick={(k) => c.create(k, false)} />
          <i class="pv-nbar-sep" aria-hidden="true" />
          <button type="button" class="pv-nbar-note" title="Highlight and add a note (n)" onPointerDown={(e) => e.preventDefault()} onClick={() => c.create(c.color, true)}><Icon n="notes" s={15} /><span>Note</span>{!coarse() && <kbd aria-hidden="true">n</kbd>}</button>
        </div>
      )}
      {edit && note && (
        <div class="pv-nedit" ref={edEl} role="dialog" aria-label="Note" data-c={note.color} onKeyDown={trap}>
          <div class="pv-nedit-h"><Swatches cur={note.color} label="Color" onPick={(k) => c.recolor(note.id, k)} /><b aria-hidden="true">Note</b></div>
          <textarea ref={ta} class="pv-nedit-ta" rows={3} maxLength={4000} aria-label="Note" placeholder="Add a note" value={text} onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} />
          <div class="pv-nedit-acts">
            <button type="button" class="pv-btn pv-nedit-rm" onClick={() => c.remove(note.id)}><Icon n="trash" s={14} /><span>Remove</span></button>
            <button type="button" class="pv-btn pv-nedit-done" title="Done (⌘/Ctrl+Enter)" onClick={() => c.close(c.draft)}>Done</button>
          </div>
        </div>
      )}
      {c.undo && (
        <div class="pv-toast pv-nundo" role="status"><span>Highlight removed.</span><button type="button" onClick={() => c.restore()}>Undo</button></div>
      )}
    </>
  );
}

/** Tab Notes của Inspector. */
export function NotesList() {
  const c = useCtl();
  if (!c) return null;
  const ctx = c.get();
  if (!c.ok) return <p class="pv-insp-empty">Highlights need a browser with the CSS Highlight API.</p>;
  if (ctx.off) return <p class="pv-insp-empty">Notes are off while editing a skill copy or a vault.</p>;
  if (!c.loaded) return <p class="pv-insp-empty">Loading…</p>;
  if (!c.notes.length) return <p class="pv-insp-empty">No highlights yet. Select text in Read to highlight it.</p>;
  const list = sortNotes(c.notes, c.pos);
  const orphans = list.filter((n) => !c.ranges.has(n.id)).length;
  return (
    <div class="pv-notes">
      <p class="pv-notes-n"><span>{list.length} {list.length === 1 ? 'highlight' : 'highlights'}{orphans ? ` · ${orphans} orphaned` : ''}{ctx.rw ? '' : ' · read-only here'}</span>
        <span class="pv-notes-dots" aria-hidden="true">{([1, 2, 3, 4] as Color[]).map((k) => { const n = list.filter((x) => x.color === k).length; return n ? <span key={k} data-c={k}><i />{n}</span> : null; })}</span></p>
      <ul class="pv-insp-list">
        {list.map((n) => {
          const orph = !c.ranges.has(n.id);
          return (
            <li key={n.id} class="pv-note" data-c={n.color} data-orphan={orph ? '' : undefined}>
              {orph
                ? <div class="pv-note-go"><span class="pv-note-tag">Orphaned</span><q><span><b>{excerpt(n.exact)}</b></span></q>{n.note && <span class="pv-note-txt"><Icon n="notes" s={12} />{excerpt(n.note, 200)}</span>}</div>
                : <button type="button" class="pv-note-go" onClick={() => c.jump(n.id)}><q><span><b>{excerpt(n.exact)}</b></span></q>{n.note && <span class="pv-note-txt"><Icon n="notes" s={12} />{excerpt(n.note, 200)}</span>}</button>}
              {ctx.rw && <span class="pv-note-acts">
                {!orph && <button type="button" class="pv-btn pv-ic" aria-label="Edit note" title="Edit note" onClick={() => c.jump(n.id, () => c.open(n.id))}><Icon n="pencil" s={14} /></button>}
                <button type="button" class="pv-btn pv-ic" aria-label="Remove highlight" title="Remove highlight" onClick={() => c.remove(n.id)}><Icon n="x" s={14} /></button>
              </span>}
            </li>
          );
        })}
      </ul>
      {ctx.rw && orphans > 0 && <button type="button" class="pv-btn pv-notes-orph" onClick={() => c.removeOrphans()}>Remove orphaned ({orphans})</button>}
      <p class="pv-insp-note">{orphans ? 'Orphaned: the highlighted text changed or is gone. ' : ''}Kept in this browser only, not in the file or exports.</p>
    </div>
  );
}

