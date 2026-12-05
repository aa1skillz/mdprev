/**
 * Lớp phủ xem ảnh lớn (Read và Zen Read). Nạp lười ở lần nhấp ảnh đầu tiên (MarkdownStudio gọi `openLightbox`; ngân sách tools/js-budget.cjs rất sát,
 * nên bundle chính không giữ state hay hook nào cho nó): `openLightbox` tự dựng một nút chủ trong `.pv` và render vào đó. Danh sách ảnh là ảnh mở được của tài liệu lúc mở (chụp một lần:
 * chuỗi nguồn và alt, không giữ nút DOM của bản xem). Phím xử lý ở pha capture của window để Esc/mũi tên không lọt xuống Zen hay bản xem
 * dù focus đang ở đâu: Esc chỉ đóng lớp này (lớp trên cùng), lần Esc kế mới thoát Zen. Không innerHTML: ảnh dựng bằng <img>.
 */
import { render } from 'preact';
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { lightboxable } from '../../lib/studio/lightbox';
import { Icon } from './icons';
import { layerNavigation, nativeLayer } from './studio-layers';

export interface LbProps { img: HTMLImageElement; root: HTMLElement | null; onClose: () => void }

function Lightbox({ img, root, onClose }: LbProps) {
  const { pics, at } = useMemo(() => {
    const all = [...(root ?? document).querySelectorAll<HTMLImageElement>('img')].filter(lightboxable);
    const k = all.indexOf(img);
    const list = (k < 0 ? [img] : all).map((i) => ({ src: i.currentSrc || i.src, alt: i.alt.trim() }));
    return { pics: list, at: Math.max(0, k) };
  }, []);
  const [i, setI] = useState(at);
  const box = useRef<HTMLDivElement>(null);
  const live = useRef({ n: pics.length, close: onClose });
  live.current = { n: pics.length, close: onClose };

  useLayoutEffect(() => { // layout effect: chạy đồng bộ trong `render()` ngay lúc mount, nên không có khoảng hở giữa lúc hộp hiện và lúc listener phím gắn (useEffect chạy sau paint, phím bấm ngay sau khi mở lọt xuống Zen)
    box.current?.focus();
    const go = (d: number) => setI((n) => Math.min(live.current.n - 1, Math.max(0, n + d)));
    const onKey = (ev: KeyboardEvent) => {
      if (nativeLayer()) return;
      ev.stopImmediatePropagation(); // hộp thoại modal: mọi phím (kể cả Alt+V, ⌘/Ctrl+/) không rơi xuống Zen, bản xem hay Palette; phím của trình duyệt (zoom, đóng tab) không bị ảnh hưởng vì ta không preventDefault
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      if (ev.key === 'Escape') { ev.preventDefault(); live.current.close(); }
      else if (ev.key === 'ArrowLeft') { ev.preventDefault(); go(-1); }
      else if (ev.key === 'ArrowRight') { ev.preventDefault(); go(1); }
      else if (ev.key === 'Tab') { // giữ focus trong hộp thoại
        const fs = [...(box.current?.querySelectorAll<HTMLElement>('button') ?? [])], a = document.activeElement, first = fs[0], last = fs[fs.length - 1];
        if (!first || !last) ev.preventDefault();
        else if (ev.shiftKey && (a === first || a === box.current || !box.current?.contains(a))) { ev.preventDefault(); last.focus(); }
        else if (!ev.shiftKey && (a === last || !box.current?.contains(a))) { ev.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
    };
  }, []);

  const p = pics[i]!, many = pics.length > 1;
  const step = (d: number) => setI((n) => Math.min(pics.length - 1, Math.max(0, n + d)));
  return (
    <div class="pv-lb" role="dialog" aria-modal="true" aria-label="Image viewer" tabIndex={-1} ref={box} onClick={(ev) => { if (ev.target === ev.currentTarget || (ev.target as HTMLElement).classList.contains('pv-lb-stage')) onClose(); }}>
      <button type="button" class="pv-btn pv-ic pv-lb-x" aria-label="Close image" title="Close (Esc)" onClick={onClose}><Icon n="x" s={16} /></button>
      {many && <button type="button" class="pv-btn pv-ic pv-lb-nav pv-lb-prev" aria-label="Previous image" aria-disabled={i === 0} title="Previous (←)" onClick={() => step(-1)}><Icon n="chevl" s={16} /></button>}
      {many && <button type="button" class="pv-btn pv-ic pv-lb-nav pv-lb-next" aria-label="Next image" aria-disabled={i === pics.length - 1} title="Next (→)" onClick={() => step(1)}><Icon n="chevr" s={16} /></button>}
      <div class="pv-lb-stage"><img class="pv-lb-img" src={p.src} alt={p.alt} /></div>
      <p class="pv-lb-cap" aria-live="polite">{p.alt}{p.alt && many ? ' · ' : ''}{many ? `${i + 1} / ${pics.length}` : ''}</p>
    </div>
  );
}

/** Mở lớp phủ cho `img` (một lớp tại một thời điểm). `root` là `.md-doc` để lấy các ảnh còn lại làm danh sách ←/→. */
export function openLightbox(img: HTMLImageElement, root: HTMLElement | null): void {
  if (document.querySelector('.pv-lb-host')) return;
  const host = document.createElement('div');
  const from = document.activeElement;
  host.className = 'pv-lb-host'; host.style.display = 'contents';
  (root?.closest('.pv') ?? document.body).append(host);
  const close = (restore = true) => {
    if (!host.isConnected) return;
    render(null, host); host.remove();
    if (restore && from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true });
  };
  host.addEventListener(layerNavigation, () => close(false));
  render(<Lightbox img={img} root={root} onClose={() => close()} />, host);
}
