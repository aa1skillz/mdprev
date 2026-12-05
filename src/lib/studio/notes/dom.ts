/**
 * Lớp DOM của highlight/ghi chú: đi qua `.md-doc` thành các đoạn văn bản (bỏ phần lặp hay không phải chữ đọc), đổi vùng chọn ↔ chỉ mục của
 * `anchor.ts`, vẽ bằng CSS Custom Highlight API. Không sửa DOM của bản xem (worker render lại thay toàn bộ nội dung). Chỉ nạp cùng islands/ReadNotes.tsx.
 */
import { buildIndex, indexAt, trimSpan, type Chunk, type Span, type TextIndex } from './anchor';

/** Phần không tính là chữ của tài liệu: MathML lặp lại TeX, sơ đồ (nguồn rồi SVG), đầu khối code (nhãn, nút Copy), nút. */
export const SKIP = '.katex-mathml, svg, figure.mermaid, [data-mermaid], .cb-h, button, script, style';
const BLOCK = 'p, li, h1, h2, h3, h4, h5, h6, td, th, pre, dt, dd, figcaption, caption, blockquote, summary, div';

export interface DocIndex { ix: TextIndex; nodes: Text[]; pos: Map<Text, number> }

type Reg = Map<string, unknown>;
type HCtor = new (...r: Range[]) => unknown;
const api = (): { reg: Reg; H: HCtor } | null => {
  const reg = (globalThis.CSS as unknown as { highlights?: Reg } | undefined)?.highlights;
  const H = (globalThis as unknown as { Highlight?: HCtor }).Highlight;
  return reg && H ? { reg, H } : null;
};
export const supported = (): boolean => api() !== null;

export function indexDoc(doc: HTMLElement): DocIndex {
  const chunks: Chunk[] = [], nodes: Text[] = [];
  const meta = new Map<Element, { line: number; block: number }>();
  const blocks = new Map<Element, number>();
  const w = document.createTreeWalker(doc, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.nodeType === 1 ? ((n as Element).matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP) : NodeFilter.FILTER_ACCEPT),
  });
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const t = n as Text, p = t.parentElement;
    if (!p || !t.data) continue;
    let m = meta.get(p);
    if (!m) {
      const b = p.closest(BLOCK) ?? doc;
      let bi = blocks.get(b);
      if (bi === undefined) { bi = blocks.size; blocks.set(b, bi); }
      m = { line: Number(p.closest<HTMLElement>('[data-line]')?.dataset['line']) || 0, block: bi };
      meta.set(p, m);
    }
    chunks.push({ text: t.data, line: m.line, block: m.block });
    nodes.push(t);
  }
  return { ix: buildIndex(chunks), nodes, pos: new Map(nodes.map((t, i) => [t, i])) };
}

/** Điểm DOM → chỉ số: trong nút văn bản đã biết thì đổi thẳng; còn lại (điểm trên phần tử, trong phần bị bỏ) lấy đầu đoạn đầu tiên đứng sau điểm đó. */
function pointIndex(d: DocIndex, node: Node, off: number): number {
  const k = node.nodeType === 3 ? d.pos.get(node as Text) : undefined;
  if (k !== undefined) return indexAt(d.ix, k, off);
  const r = document.createRange();
  r.setStart(node, off);
  let lo = 0, hi = d.nodes.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (r.comparePoint(d.nodes[m]!, 0) < 0) lo = m + 1; else hi = m; }
  return lo < d.nodes.length ? indexAt(d.ix, lo, 0) : d.ix.text.length;
}

/** Vùng chọn → khoảng chữ (đã cắt khoảng trắng), hoặc null (ngoài tài liệu, bắt đầu trong công thức/sơ đồ, rỗng, quá dài). */
export function spanOfRange(d: DocIndex, doc: HTMLElement, r: Range): Span | null {
  if (!doc.contains(r.commonAncestorContainer)) return null;
  const sc = r.startContainer, se = sc.nodeType === 1 ? (sc as Element) : sc.parentElement;
  if (se?.closest(SKIP)) return null;
  return trimSpan(d.ix, { start: pointIndex(d, r.startContainer, r.startOffset), end: pointIndex(d, r.endContainer, r.endOffset) });
}

export function rangeOf(d: DocIndex, s: Span): Range | null {
  const { ix, nodes } = d;
  if (s.end <= s.start || s.end > ix.text.length) return null;
  const a = nodes[ix.chunk[s.start]!], b = nodes[ix.chunk[s.end - 1]!];
  if (!a || !b) return null;
  const r = document.createRange();
  r.setStart(a, ix.off[s.start]!);
  r.setEnd(b, ix.off[s.end - 1]! + 1);
  return r;
}

export const NAMES = ['mdprev-note-1', 'mdprev-note-2', 'mdprev-note-3', 'mdprev-note-4', 'mdprev-note-txt', 'mdprev-note-cur'] as const;

/** Đăng ký highlight: `byColor[i]` cho màu i+1, `txt` (mục có ghi chú), `cur` (mục đang mở hoặc vừa nhảy tới). */
export function paint(byColor: Range[][], txt: Range[], cur: Range | null): void {
  const a = api(); if (!a) return;
  const set = (name: string, rs: Range[]) => { if (rs.length) a.reg.set(name, new a.H(...rs)); else a.reg.delete(name); };
  byColor.forEach((rs, i) => set(NAMES[i]!, rs));
  set(NAMES[4], txt);
  set(NAMES[5], cur ? [cur] : []);
}
export function setCur(cur: Range | null): void {
  const a = api(); if (!a) return;
  if (cur) a.reg.set(NAMES[5], new a.H(cur)); else a.reg.delete(NAMES[5]);
}
export function unpaint(): void { const a = api(); if (a) for (const n of NAMES) a.reg.delete(n); }

/** Điểm (x, y) có nằm trên chữ của Range không (theo hình chữ nhật từng dòng). */
export function hits(r: Range, x: number, y: number): boolean {
  for (const b of r.getClientRects()) if (x >= b.left && x <= b.right && y >= b.top && y <= b.bottom) return true;
  return false;
}
