/**
 * Vị trí đọc của bản xem (`.pv-out`) neo theo DÒNG NGUỒN, không theo `scrollTop` thô: Mermaid nạp muộn, KaTeX, ảnh và web font làm layout dịch,
 * còn dòng nguồn thì không đổi. Các lô sau (mục lục dưới 900px, scrollspy, highlight, Find) import lại file này.
 *
 * API nhỏ:
 *   Anchor { line, frac }        line = dòng nguồn (nguyên) của khối đang ở đỉnh, 0 = đỉnh tài liệu; frac 0..1 = đã đi được bao nhiêu từ khối đó tới khối kế
 *
 *   LÕI THUẦN (không DOM, có test; `rows` = các khối đã đo, theo thứ tự DOM, `line` và `top` không giảm):
 *   anchorAt(rows, y)            toạ độ nội dung y  → Anchor
 *   topFor(rows, anchor)         Anchor → toạ độ nội dung y (ngược của anchorAt)
 *   anchorOfLine(rows, line)     dòng nguồn bất kỳ, có thể lẻ (ví dụ dòng con trỏ)  → Anchor
 *   lineOfAnchor(rows, anchor)   Anchor → dòng nguồn (lẻ)
 *   readPct / minsFor / minsLeft tiến độ đọc và số phút còn lại (Zen và Read thường dùng chung)
 *
 *   LỚP DOM (`scroller` = .pv-out, `root` = .md-doc):
 *   measureRows(root, scroller)                  đo các khối `[data-line]` đang hiện
 *   readAnchor(scroller, root)                   khối ở đỉnh viewport + dòng đỉnh/đáy đang thấy, hoặc null nếu chưa có gì để đo
 *   scrollToAnchor(scroller, root, anchor, o)    cuộn tới Anchor một lần; `o.at` = tỉ lệ chiều cao viewport mà dòng đó rơi vào (0 = sát đỉnh)
 *   holdAnchor(scroller, root, anchor, o)        cuộn rồi ÁP LẠI mỗi khi layout dịch, tới khi yên (o.quiet ms) hoặc người dùng bắt đầu cuộn; trả hàm dừng
 *   anchorForLine(scroller, root, line)          dòng nguồn → Anchor (đo mới)
 *   jumpToHeading(scroller, el, smooth)          cuộn tới heading/ mục tiêu hash theo scroll-margin-top rồi nháy nó
 *   flashEl(el)                                  nháy nhẹ một phần tử (thuộc tính data-flash; CSS ở studio.css)
 */

export interface Row { line: number; top: number; h: number }
export interface Anchor { line: number; frac: number }

/** Số px dưới mép trên viewport được tính là "đỉnh" (khớp độ lệch của sync.ts). */
export const LEAD = 16;
export const WPM = 200;
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

// ---------------------------------------------------------------- lõi thuần

/** Chỉ số khối cuối có `top <= y`, hoặc -1. */
function lastTop(rows: readonly Row[], y: number): number {
  let lo = 0, hi = rows.length - 1, a = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (rows[m]!.top <= y) { a = m; lo = m + 1; } else hi = m - 1; }
  return a;
}
/** Chỉ số khối cuối có `line <= line`, hoặc -1. */
function lastLine(rows: readonly Row[], line: number): number {
  let lo = 0, hi = rows.length - 1, a = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (rows[m]!.line <= line) { a = m; lo = m + 1; } else hi = m - 1; }
  return a;
}
/** Khối kế sau `i` có dòng lớn hơn: mốc cuối của đoạn nội suy (khối lồng nhau cùng dòng, như ul và li đầu, không tính). */
function nextBy(rows: readonly Row[], i: number): Row | undefined {
  const l = rows[i]!.line;
  for (let j = i + 1; j < rows.length; j++) if (rows[j]!.line > l) return rows[j];
  return undefined;
}

export function anchorAt(rows: readonly Row[], y: number): Anchor {
  const i = lastTop(rows, y);
  if (i < 0) return { line: 0, frac: 0 };
  const A = rows[i]!, B = nextBy(rows, i);
  const span = (B ? B.top : A.top + A.h) - A.top;
  return { line: A.line, frac: span > 0 ? clamp01((y - A.top) / span) : 0 };
}

export function topFor(rows: readonly Row[], a: Anchor): number {
  if (a.line <= 0) return 0;
  const i = lastLine(rows, a.line);
  if (i < 0) return 0;
  const A = rows[i]!, B = nextBy(rows, i);
  return A.top + clamp01(a.frac) * ((B ? B.top : A.top + A.h) - A.top);
}

export function anchorOfLine(rows: readonly Row[], line: number): Anchor {
  const i = line > 0 ? lastLine(rows, line) : -1;
  if (i < 0) return { line: 0, frac: 0 };
  const A = rows[i]!, B = nextBy(rows, i);
  return { line: A.line, frac: B ? clamp01((line - A.line) / (B.line - A.line)) : 0 };
}

export function lineOfAnchor(rows: readonly Row[], a: Anchor): number {
  if (a.line <= 0) return 0;
  const i = lastLine(rows, a.line);
  if (i < 0) return a.line;
  const A = rows[i]!, B = nextBy(rows, i);
  return B ? A.line + clamp01(a.frac) * (B.line - A.line) : A.line;
}

/** % đã đọc (nguyên), hoặc null khi trang quá ngắn để cuộn. Logic cũ của `zProg` trong Zen. */
export function readPct(scrollTop: number, scrollHeight: number, clientHeight: number): number | null {
  const max = scrollHeight - clientHeight;
  return max > 8 ? Math.max(0, Math.min(100, Math.round((scrollTop / max) * 100))) : null;
}
/** Số phút đọc cả bài (làm tròn, tối thiểu 1). Khác `stats().minutes` (làm tròn lên) có chủ đích: giữ nguyên số của Zen. */
export const minsFor = (words: number): number => Math.max(1, Math.round(words / WPM));
export const minsLeft = (words: number, pct: number): number => Math.max(0, Math.ceil(minsFor(words) * (1 - pct / 100)));

// ---------------------------------------------------------------- lớp DOM

/**
 * Đo các khối `[data-line]` đang hiện. Bỏ khối ẩn (offsetParent null: bản xem đang `display:none`, `<details>` đóng), khối cao 0,
 * dòng ≤ 0 (khối `cb` không có vị trí nguồn) và khối làm dòng/vị trí lùi (chú thích cuối trang có dòng nguồn ở giữa bài nhưng hiện ở đáy).
 * Toạ độ là toạ độ nội dung của `scroller`.
 */
export function measureRows(root: ParentNode, scroller: HTMLElement): Row[] {
  const base = scroller.getBoundingClientRect().top - scroller.scrollTop;
  const rows: Row[] = [];
  let pl = 0, pt = -Infinity;
  for (const el of root.querySelectorAll<HTMLElement>('[data-line]')) {
    const line = Number(el.dataset['line']);
    if (!(line > 0) || line < pl || !el.offsetParent) continue;
    const r = el.getBoundingClientRect();
    if (r.height <= 0) continue;
    const top = r.top - base;
    if (top < pt - 1) continue;
    rows.push({ line, top, h: r.height });
    pl = line; pt = top;
  }
  return rows;
}

export interface ReadView { anchor: Anchor; topLine: number; botLine: number }

/** Khối ở đỉnh viewport và khoảng dòng nguồn đang thấy. null nếu bản xem ẩn hay chưa có khối. */
export function readAnchor(scroller: HTMLElement, root: ParentNode, lead = LEAD): ReadView | null {
  if (!scroller.clientHeight) return null;
  const rows = measureRows(root, scroller);
  if (!rows.length) return null;
  const anchor = anchorAt(rows, scroller.scrollTop + lead);
  return { anchor, topLine: lineOfAnchor(rows, anchor), botLine: lineOfAnchor(rows, anchorAt(rows, scroller.scrollTop + scroller.clientHeight)) };
}

export function anchorForLine(scroller: HTMLElement, root: ParentNode, line: number): Anchor | null {
  const rows = measureRows(root, scroller);
  return rows.length ? anchorOfLine(rows, line) : null;
}

interface PlaceOpts { at?: number; lead?: number }

/** Cuộn tới Anchor một lần (không áp lại). Trả scrollTop đã đặt, hoặc null nếu chưa có gì để đo. */
export function scrollToAnchor(scroller: HTMLElement, root: ParentNode, a: Anchor, o: PlaceOpts = {}): number | null {
  const rows = measureRows(root, scroller);
  if (!rows.length) return null;
  const y = Math.max(0, topFor(rows, a) - (o.lead ?? LEAD) - (o.at ?? 0) * scroller.clientHeight);
  if (Math.abs(scroller.scrollTop - y) > 1) scroller.scrollTop = y;
  return y;
}

interface HoldOpts extends PlaceOpts { quiet?: number; max?: number; ready?: () => boolean; onStop?: () => void }

/**
 * Cuộn tới Anchor rồi áp lại mỗi khi bản xem đổi kích thước hay nội dung (Mermaid thay cả `.md-doc`, KaTeX, ảnh, web font),
 * tới khi yên `quiet` ms, quá `max` ms, hoặc người dùng bắt đầu cuộn (wheel, chạm, nhấn chuột, phím trên bản xem). Cuộn do chương trình
 * và do `overflow-anchor` của trình duyệt cũng bắn `scroll` nên KHÔNG dùng sự kiện đó để nhận ra người dùng.
 */
export function holdAnchor(scroller: HTMLElement, root: HTMLElement, a: Anchor, o: HoldOpts = {}): () => void {
  const quiet = o.quiet ?? 700, max = o.max ?? 4000;
  let t0 = performance.now();
  let live = true, last = t0;
  const apply = () => { if (!live || o.ready?.() === false) return; scrollToAnchor(scroller, root, a, o); };
  const poke = () => { last = performance.now(); apply(); };
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(poke) : null;
  ro?.observe(root); ro?.observe(scroller);
  const mo = new MutationObserver(poke);
  mo.observe(root, { childList: true, subtree: true, characterData: true, attributeFilter: ['data-line'] });
  const stop = () => {
    if (!live) return;
    live = false; clearInterval(timer);
    ro?.disconnect(); mo.disconnect();
    for (const ev of INTENT) scroller.removeEventListener(ev, stop, true);
    root.removeEventListener('load', poke, true);
    o.onStop?.();
  };
  for (const ev of INTENT) scroller.addEventListener(ev, stop, { capture: true, passive: true });
  root.addEventListener('load', poke, true); // ảnh nạp xong (không nổi bọt)
  void document.fonts?.ready.then(() => { if (live) poke(); });
  const timer = window.setInterval(() => { const now = performance.now(); if (o.ready?.() === false) { t0 = last = now; return; } if (now - last > quiet || now - t0 > max) stop(); }, 100);
  apply();
  return stop;
}
const INTENT = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

// ---------------------------------------------------------------- nháy heading đích

const flashT = new WeakMap<HTMLElement, number>();
/** Nháy nhẹ phần tử (heading đích của Outline, hash, mục lục). Gọi lại trên cùng phần tử thì chạy lại từ đầu. */
export function flashEl(el: HTMLElement, ms = 1400): void {
  if (el.hasAttribute('data-flash')) {
    el.removeAttribute('data-flash');
    void el.offsetWidth; // chỉ buộc reflow khi cần chạy lại animation
  }
  el.setAttribute('data-flash', '');
  clearTimeout(flashT.get(el));
  flashT.set(el, window.setTimeout(() => el.removeAttribute('data-flash'), ms));
}

/** Cuộn bản xem tới `el` (đặt theo scroll-margin-top của nó) rồi nháy. `smooth` bị bỏ qua khi người dùng tắt chuyển động. */
export function jumpToHeading(scroller: HTMLElement, el: HTMLElement, smooth = false): void {
  const margin = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
  const top = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - margin;
  scroller.scrollTo({ top: Math.max(0, top), behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' });
  flashEl(el);
}
