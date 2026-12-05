import { cols, lineOf } from '../../lib/studio/display-text';
import { tableRangeAt } from '../../lib/studio/edit';
import { caretBox } from './caret-box';

export const PAD = 16;

function overlayAnchor(t: HTMLTextAreaElement, src: string, start: number, wrapped: boolean, cw: number, lh: number) {
  if (wrapped) {
    const b = caretBox(t, start);
    return { left: b.x, top: b.top - t.scrollTop, h: b.h };
  }
  const ls = src.lastIndexOf('\n', start - 1) + 1;
  return {
    left: PAD + cols(src.slice(ls, start)) * cw - t.scrollLeft,
    top: PAD + (lineOf(src, start) - 1) * lh - t.scrollTop,
    h: lh,
  };
}

// Gạch chấm dưới phần chữ của các dòng có cảnh báo trong cửa sổ ảo.
export function measureLintBoxes(src: string, lines: Iterable<number>, from: number, to: number, cw: number, lh: number) {
  const boxes: { left: number; top: number; width: number; key: number }[] = [];
  const ls = src.split('\n');
  for (const n of lines) {
    if (n - 1 < from || n - 1 >= to) continue;
    const l = ls[n - 1] ?? '';
    const lead = cols(/^\s*/.exec(l)?.[0] ?? '');
    const w = Math.max(2, cols(l) - lead);
    boxes.push({ left: PAD + lead * cw, top: PAD + (n - 1) * lh, width: w * cw, key: n });
  }
  return boxes;
}

// Menu / nằm ngay dưới dòng con trỏ, lật lên trên khi đủ chỗ.
export function placeSlashMenu(t: HTMLTextAreaElement, src: string, start: number, count: number, wrapped: boolean, cw: number, lh: number) {
  const { left, top, h } = overlayAnchor(t, src, start, wrapped, cw, lh);
  const below = top + h + 4, menuH = Math.min(320, count * 30 + 8);
  return {
    left: Math.max(4, Math.min(left, t.clientWidth - 260)),
    top: below + menuH > t.clientHeight && top - menuH - 4 > 0 ? top - menuH - 4 : below,
  };
}

// Thanh định dạng nổi neo vào đầu vùng chọn còn nằm trong khung.
export function placeSelectionBar(t: HTMLTextAreaElement, src: string, start: number, wrapped: boolean, cw: number, lh: number) {
  const { left, top, h } = overlayAnchor(t, src, start, wrapped, cw, lh);
  if (top < -h || top > t.clientHeight) return null;
  const W = 200; // thanh nổi + nút ⋯
  return { left: Math.max(4, Math.min(left, t.clientWidth - W - 4)), top: top - 38 >= 2 ? top - 38 : top + h + 6 };
}

// Thanh bảng nằm bên phải dòng đầu nếu đủ chỗ, hoặc ngay trên/dưới bảng.
export function placeTableBar(t: HTMLTextAreaElement, src: string, wrapped: boolean, lh: number, cw: number) {
  const rg = tableRangeAt(src, t.selectionStart);
  if (!rg) return null;
  const [a0, b0] = rg, last = Math.max(a0, b0 - 1), H = 34, W = 336;
  let top: number, bottom: number;
  if (wrapped) {
    const ba = caretBox(t, a0), bb = caretBox(t, last);
    top = ba.top - t.scrollTop;
    bottom = bb.top - t.scrollTop + bb.h;
  } else {
    top = PAD + (lineOf(src, a0) - 1) * lh - t.scrollTop;
    bottom = PAD + lineOf(src, last) * lh - t.scrollTop;
  }
  // Dòng bị ngắt thành nhiều hàng thì coi như bên phải bảng không còn chỗ.
  let right = 0, tooWide = false;
  if (wrapped) {
    let off = a0;
    for (const l of src.slice(a0, b0).split('\n')) {
      const x0 = caretBox(t, off), x1 = caretBox(t, off + l.length);
      if (x1.top !== x0.top) tooWide = true;
      right = Math.max(right, x1.x);
      off += l.length + 1;
    }
  } else right = PAD + Math.max(...src.slice(a0, b0).split('\n').map((l) => cols(l))) * cw - t.scrollLeft;
  const left = right + 20;
  if (!tooWide && left + W <= t.clientWidth - 8 && top >= 0 && top + H <= t.clientHeight) return { top: Math.max(2, top - 4), left };
  return { top: top - H - 4 >= 2 ? top - H - 4 : Math.max(2, Math.min(bottom + 6, t.clientHeight - H - 4)), left: 12 };
}
