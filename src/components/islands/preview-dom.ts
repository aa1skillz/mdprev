import type { RefObject } from 'preact';
import { detailsKeys } from '../../lib/studio/details-key';

// Khoá theo chữ summary và thứ tự trong nhóm trùng chữ. Sửa chữ summary thì khối đó mất trạng thái mở.
function detailsKeyList(root: HTMLElement) {
  const all = Array.from(root.querySelectorAll('details'));
  const keys = detailsKeys(all.map((d) => d.querySelector(':scope > summary')?.textContent ?? ''));
  return all.map((d, i) => [d, keys[i] ?? ''] as const);
}

// `toggle` không nổi bọt. Nghe ở pha capture trên document vì article có thể được dựng lại khi đổi chế độ.
export function watchPreviewDetails(doc: RefObject<HTMLElement | null>, openDetails: RefObject<Set<string>>) {
  const onToggle = (ev: Event) => {
    const d = ev.target as HTMLDetailsElement | null, root = doc.current;
    if (!root || !d || d.tagName !== 'DETAILS' || !root.contains(d)) return;
    const hit = detailsKeyList(root).find(([x]) => x === d);
    if (!hit) return;
    if (d.open) openDetails.current.add(hit[1]); else openDetails.current.delete(hit[1]);
  };
  document.addEventListener('toggle', onToggle, true);
  return () => document.removeEventListener('toggle', onToggle, true);
}

export function restorePreviewDetails(doc: RefObject<HTMLElement | null>, keep: Set<string>) {
  if (!keep.size) return;
  const root = doc.current;
  if (!root) return;
  detailsKeyList(root).forEach(([d, k]) => { if (keep.has(k) && !d.open) d.open = true; });
}

// Chỉ bật checkbox trong DOM của bản xem. HTML gốc giữ disabled cho file xuất.
export function enablePreviewCheckboxes(root: HTMLElement | null) {
  root?.querySelectorAll<HTMLInputElement>('.task-list-item input[type=checkbox]').forEach((i) => {
    if (i.checked !== i.defaultChecked) i.checked = i.defaultChecked;
    i.disabled = false;
  });
}

// Vùng cuộn ngang phải focus được để người dùng bàn phím cuộn được (axe: scrollable-region-focusable).
export function focusPreviewOverflow(doc: RefObject<HTMLElement | null>) {
  const id = requestAnimationFrame(() => {
    doc.current?.querySelectorAll<HTMLElement>('pre, .katex-display, table').forEach((e) => {
      // Chỉ thêm: Shiki đã có tabindex tĩnh. Safari coi mọi vùng overflow là cuộn được.
      if (e.scrollWidth > e.clientWidth || e.scrollHeight > e.clientHeight) e.tabIndex = 0;
    });
  });
  return () => cancelAnimationFrame(id);
}

// Nhớ ảnh gốc để lần morph kế tiếp giữ placeholder khi ảnh vẫn như cũ.
const brokenImages = new WeakMap<Node, HTMLImageElement>();
export const matchesBrokenPreviewImage = (current: Node, next: Node) => brokenImages.get(current)?.isEqualNode(next);

// Sự kiện error không nổi bọt. Nghe ở pha capture rồi quét các ảnh đã hỏng.
export function watchBrokenPreviewImages(root: HTMLElement | null) {
  if (!root) return;
  const mark = (img: HTMLImageElement) => {
    if (!img.closest('.md-doc') || img.dataset['missing'] !== undefined) return;
    const raw = img.getAttribute('src');
    if (!raw || raw === '#') return; // bộ lọc đã bỏ nguồn ảnh (src="#")
    const alt = img.getAttribute('alt')?.trim();
    let host = '';
    try { host = new URL(img.currentSrc || img.src).host; } catch { /* bỏ qua */ }
    const note = document.createElement('span');
    note.className = 'img-broken';
    note.setAttribute('role', 'img');
    note.setAttribute('aria-label', `Image failed to load${alt ? `: ${alt}` : ''}`);
    note.textContent = `Image not found${alt ? ` · ${alt}` : ''}${host ? ` · ${host}` : ''}`;
    brokenImages.set(note, img);
    img.replaceWith(note);
  };
  const onErr = (e: Event) => { if (e.target instanceof HTMLImageElement) mark(e.target); };
  root.addEventListener('error', onErr, true);
  // Ảnh lazy chưa tải cũng báo complete=true, naturalWidth=0.
  root.querySelectorAll('img').forEach((i) => {
    if (i.loading !== 'lazy' && i.complete && i.naturalWidth === 0 && i.getAttribute('src')) mark(i);
  });
  return () => root.removeEventListener('error', onErr, true);
}
