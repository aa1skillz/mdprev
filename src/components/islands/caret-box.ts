import { lineOf } from '../../lib/studio/display-text';

/**
 * Hộp (x, đỉnh dòng hiển thị, cao dòng) của vị trí p trong ô soạn khi xuống dòng mềm, theo toạ độ nội dung của ô (chưa trừ scrollTop).
 * Nhanh: lớp tô màu đã dựng đủ số dòng thì lấy đỉnh dòng từ chính nó, chỉ dựng gương cho phần xuống dòng của riêng dòng này.
 * Chậm (lớp tô màu chưa kịp cập nhật, ví dụ vừa xuống dòng): gương cả văn bản.
 */
export function caretBox(t: HTMLTextAreaElement, p: number, mirror?: HTMLDivElement): { x: number; top: number; h: number } {
  const cs = getComputedStyle(t);
  const hl = t.parentElement?.querySelector<HTMLElement>('.ed-hl');
  let nl = 1; for (let i = t.value.indexOf('\n'); i !== -1; i = t.value.indexOf('\n', i + 1)) nl++;
  const ln = lineOf(t.value, p);
  const kids = hl?.querySelectorAll('.l');
  const el = kids && kids.length === nl ? (kids[ln - 1] as HTMLElement | undefined) : undefined;
  const ls = el && p > 0 ? t.value.lastIndexOf('\n', p - 1) + 1 : 0;
  const m = mirror ?? document.createElement('div');
  m.style.cssText = `position:fixed;left:-9999px;top:0;visibility:hidden;box-sizing:border-box;white-space:pre-wrap;overflow-wrap:break-word;width:${t.clientWidth}px;padding:${el ? `0 ${cs.paddingRight} 0 ${cs.paddingLeft}` : cs.padding};font-family:${cs.fontFamily};font-size:${cs.fontSize};font-weight:${cs.fontWeight};line-height:${cs.lineHeight};letter-spacing:${cs.letterSpacing};font-kerning:${cs.fontKerning};font-variant-ligatures:${cs.fontVariantLigatures};font-feature-settings:${cs.fontFeatureSettings};tab-size:${cs.tabSize}`;
  if (!m.firstChild) {
    const mark = document.createElement('span');
    mark.textContent = '\u200b';
    m.append(document.createTextNode(''), mark);
  }
  (m.firstChild as Text).data = t.value.slice(ls, p);
  const mark = m.lastElementChild as HTMLElement;
  if (!mirror) document.body.appendChild(m);
  const box = { x: mark.offsetLeft, top: (el ? el.offsetTop : 0) + mark.offsetTop, h: mark.offsetHeight };
  if (!mirror) m.remove();
  return box;
}
/** Toạ độ y giữa dòng hiển thị của p (căn typewriter). */
export function caretY(t: HTMLTextAreaElement, p: number): number {
  const b = caretBox(t, p);
  return b.top + b.h / 2;
}
