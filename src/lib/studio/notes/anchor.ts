/**
 * Anchor của highlight/ghi chú trong bản xem: trích dẫn chữ (exact + prefix/suffix) kèm dòng nguồn gần đúng. Lõi thuần (không DOM, có test):
 * lớp DOM (`notes/dom.ts`) đi qua các nút văn bản của `.md-doc` thành các đoạn `Chunk`, ở đây gộp thành một chuỗi đã chuẩn hoá khoảng trắng
 * có bảng ánh xạ ký tự → (đoạn, offset). Tạo anchor và định vị lại đều dùng CHÍNH chỉ mục này (không dùng Selection.toString()).
 */

export interface Chunk { text: string; line: number; block: number }
export interface TextIndex {
  text: string;
  /** đoạn và offset trong đoạn của từng ký tự của `text` */
  chunk: Int32Array; off: Int32Array;
  lines: readonly number[];
}
export interface Quote { exact: string; prefix: string; suffix: string; line: number }
export interface Span { start: number; end: number }

export const CTX = 32;
export const MAX_EXACT = 4000;
/** trích dẫn duy nhất từ chừng này ký tự thì nhận dù ngữ cảnh đã đổi */
export const UNIQUE_MIN = 12;

const WS = /\s/;

/** Gộp các đoạn thành chuỗi: mọi dãy khoảng trắng thành một dấu cách, thêm một dấu cách khi đổi khối; bỏ khoảng trắng đầu chuỗi. */
export function buildIndex(chunks: readonly Chunk[]): TextIndex {
  let total = 0;
  for (const c of chunks) total += c.text.length + 1;
  const chunk = new Int32Array(total), off = new Int32Array(total);
  let n = 0, space = true, block = chunks[0]?.block ?? 0;
  const parts: string[] = [];
  for (let k = 0; k < chunks.length; k++) {
    const c = chunks[k]!, t = c.text;
    if (c.block !== block) {
      block = c.block;
      if (!space) { parts.push(' '); chunk[n] = k; off[n] = 0; n++; space = true; }
    }
    let run = '';
    for (let i = 0; i < t.length; i++) {
      const ch = t[i]!;
      if (WS.test(ch)) { if (space) continue; run += ' '; space = true; }
      else { run += ch; space = false; }
      chunk[n] = k; off[n] = i; n++;
    }
    parts.push(run);
  }
  return { text: parts.join(''), chunk: chunk.subarray(0, n), off: off.subarray(0, n), lines: chunks.map((c) => c.line) };
}

/** Vị trí (đoạn k, offset o) → chỉ số đầu tiên trong `text` ở tại hoặc sau đó (độ dài text nếu ở sau hết). */
export function indexAt(ix: TextIndex, k: number, o: number): number {
  let lo = 0, hi = ix.text.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1, ck = ix.chunk[m]!;
    if (ck < k || (ck === k && ix.off[m]! < o)) lo = m + 1; else hi = m;
  }
  return lo;
}

export const lineAt = (ix: TextIndex, i: number): number => (ix.text.length ? ix.lines[ix.chunk[Math.min(i, ix.text.length - 1)]!] ?? 0 : 0);

/** Cắt khoảng trắng hai đầu; null nếu rỗng hoặc dài quá MAX_EXACT. */
export function trimSpan(ix: TextIndex, s: Span): Span | null {
  let { start, end } = s;
  start = Math.max(0, start); end = Math.min(ix.text.length, end);
  while (start < end && ix.text[start] === ' ') start++;
  while (end > start && ix.text[end - 1] === ' ') end--;
  if (end <= start || end - start > MAX_EXACT) return null;
  return { start, end };
}

/** từ dài hơn chừng này không mở rộng nữa (chuỗi băm, URL dài): chỉ nhìn một cửa sổ nhỏ quanh hai đầu, không quét cả chỉ mục */
export const WORD_MAX = 48;
const WORD_CH = /[\p{L}\p{N}\p{M}_]/u;
let segmenter: Intl.Segmenter | null | undefined;

/**
 * Mở rộng vùng chọn tới hết từ ở hai đầu (chọn "Pro|duction" thì tô cả "Production"). Ranh giới theo Intl.Segmenter (từ), không có thì
 * dãy chữ/số/dấu kết hợp Unicode (Việt có dấu, cả dạng NFD). Đã đứng đúng ranh giới thì giữ nguyên; kết quả quá MAX_EXACT thì trả vùng gốc.
 */
export function expandToWord(ix: TextIndex, s: Span): Span {
  const t = ix.text;
  const lo = Math.max(0, s.start - WORD_MAX), hi = Math.min(t.length, s.end + WORD_MAX);
  let { start, end } = s;
  if (segmenter === undefined) segmenter = typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'word' }) : null;
  if (segmenter) {
    for (const g of segmenter.segment(t.slice(lo, hi))) {
      const a = lo + g.index, b = a + g.segment.length;
      if (!g.isWordLike) continue;
      if (a < s.start && s.start < b) start = a; // đầu vùng chọn nằm giữa từ
      if (a < s.end && s.end < b) end = b; // cuối vùng chọn nằm giữa từ
    }
  } else {
    while (start > lo && WORD_CH.test(t[start - 1]!) && WORD_CH.test(t[start]!)) start--;
    while (end < hi && WORD_CH.test(t[end - 1]!) && WORD_CH.test(t[end]!)) end++;
  }
  return end - start > MAX_EXACT ? s : { start, end };
}

export function quoteAt(ix: TextIndex, s: Span): Quote {
  const t = ix.text;
  return { exact: t.slice(s.start, s.end), prefix: t.slice(Math.max(0, s.start - CTX), s.start), suffix: t.slice(s.end, s.end + CTX), line: lineAt(ix, s.start) };
}

const commonTail = (a: string, b: string) => { let n = 0; while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n++; return n; };
const commonHead = (a: string, b: string) => { let n = 0; while (n < a.length && n < b.length && a[n] === b[n]) n++; return n; };

/**
 * Định vị lại một trích dẫn. Chỉ nhận chỗ khớp ĐÚNG `exact`; prefix/suffix và dòng chỉ để chọn giữa nhiều chỗ khớp.
 * Nhận khi ngữ cảnh khớp ≥ nửa, hoặc trích dẫn đủ dài và duy nhất. Không chắc thì null (orphaned), không đoán.
 */
export function locate(ix: TextIndex, q: Quote, limit = 500): Span | null {
  const t = ix.text, ex = q.exact;
  if (!ex) return null;
  const full = q.prefix.length + q.suffix.length;
  // Khớp cả ngữ cảnh trước để một chữ phổ biến vẫn tìm được sau giới hạn quét khớp từng phần.
  const exactWithContext = q.prefix + ex + q.suffix;
  let start = -1, distance = Infinity, tied = false;
  for (let i = t.indexOf(exactWithContext); i !== -1; i = t.indexOf(exactWithContext, i + 1)) {
    const at = i + q.prefix.length, d = Math.abs(lineAt(ix, at) - q.line);
    if (d < distance) { start = at; distance = d; tied = false; }
    else if (d === distance) tied = true;
    if (tied && distance === 0) return null;
  }
  if (start !== -1) return tied ? null : { start, end: start + ex.length };

  let best: { i: number; ctx: number; d: number } | null = null, count = 0;
  for (let i = t.indexOf(ex); i !== -1; i = t.indexOf(ex, i + 1)) {
    if (count >= limit) return null; // chưa xét hết các chỗ khớp thì không đoán
    count++;
    const ctx = commonTail(q.prefix, t.slice(Math.max(0, i - q.prefix.length), i)) + commonHead(q.suffix, t.slice(i + ex.length, i + ex.length + q.suffix.length));
    const d = Math.abs(lineAt(ix, i) - q.line);
    if (!best || ctx > best.ctx || (ctx === best.ctx && d < best.d)) { best = { i, ctx, d }; tied = false; }
    else if (ctx === best.ctx && d === best.d) tied = true;
  }
  if (!best || tied) return null;
  const ok = best.ctx * 2 >= full || (count === 1 && ex.length >= UNIQUE_MIN);
  return ok ? { start: best.i, end: best.i + ex.length } : null;
}
