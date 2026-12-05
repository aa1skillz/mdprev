import { useLayoutEffect, useRef } from 'preact/hooks';
import { matchesBrokenPreviewImage } from './preview-dom';

/**
 * Cập nhật DOM của lớp tô màu bằng các thay đổi nhỏ nhất (đổi chữ trong nút văn bản sẵn có, chỉ thay nút khi cấu trúc đổi) thay vì ghi lại innerHTML.
 * Lý do: mỗi lần gỡ nút khỏi lớp tô màu giữa lúc gõ, Chrome ngắt nhóm hoàn tác đang gom, nên Ctrl+Z chỉ lùi từng ký tự (đã đo: ô soạn trần gom cả câu).
 */
export function morphChildren(a: Node, b: Node, onRemove: () => void, preview = false): void {
  const bc = b.childNodes;
  for (let i = 0; i < bc.length; i++) {
    const x = a.childNodes[i], y = bc[i]!;
    if (!x) { a.appendChild(y.cloneNode(true)); continue; }
    if (preview && (x.isEqualNode(y) || matchesBrokenPreviewImage(x, y))) continue;
    if (x.nodeType === 3 && y.nodeType === 3) { if (x.nodeValue !== y.nodeValue) x.nodeValue = y.nodeValue; continue; }
    // Với SVG/MathML, giữ nguyên cả khối nếu bằng nhau; khi thay đổi thì giữ namespace bằng clone.
    if (x.nodeType === 1 && y.nodeType === 1 && (x as Element).tagName === (y as Element).tagName
        && (!preview || (x instanceof HTMLElement && y instanceof HTMLElement))) {
      const ex = x as Element, ey = y as Element;
      for (const at of [...ex.attributes]) if (!ey.hasAttribute(at.name)) ex.removeAttribute(at.name);
      for (const at of [...ey.attributes]) if (ex.getAttribute(at.name) !== at.value) ex.setAttribute(at.name, at.value);
      morphChildren(ex, ey, onRemove, preview);
      continue;
    }
    onRemove();
    a.replaceChild(y.cloneNode(true), x);
  }
  if (a.childNodes.length > bc.length) onRemove();
  while (a.childNodes.length > bc.length) a.removeChild(a.lastChild!);
}
export function HlChunk({ html, onRemove }: { html: string; onRemove: () => void }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    const tpl = document.createElement('template');
    tpl.innerHTML = html;
    morphChildren(el, tpl.content, onRemove);
    if (el.innerHTML !== tpl.innerHTML) { onRemove(); el.innerHTML = html; } // phòng khi bản tối thiểu lệch (không xảy ra với HTML do highlighter sinh)
  }, [html]);
  return <span class="hc" ref={ref} />;
}
