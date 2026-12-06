import type { RefObject } from 'preact';
import { useEffect, useLayoutEffect, useRef, type StateUpdater } from 'preact/hooks';
import { PAD } from './useEditorOverlays';

const OVERSCAN = 40;

interface SizingOptions {
  ta: RefObject<HTMLTextAreaElement | null>;
  root: RefObject<HTMLDivElement | null>;
  zen: boolean;
  wrapped: boolean;
  lh: number;
  lineCount: number;
  view: 'split' | 'src' | 'pv';
  eds: 's' | 'm' | 'l';
  setMetrics: (update: StateUpdater<{ lh: number; cw: number }>) => void;
  setWin: (update: StateUpdater<{ from: number; to: number }>) => void;
}

export function useEditorSizing({
  ta, root, zen, wrapped, lh, lineCount, view, eds, setMetrics, setWin,
}: SizingOptions) {
  // Lấy cỡ dòng và độ rộng ký tự từ CSS để khớp khi đổi cỡ chữ.
  const measure = () => {
    const t = ta.current; if (!t || winRef.current.zen) return; // zen đổi phông và dòng cao: giữ số đo của chế độ thường
    const cs = getComputedStyle(t);
    // độ rộng ký tự đo bằng canvas: không chèn nút vào trang nên không ép reflow cả trang ở lần dựng đầu (TBT)
    const c2d = document.createElement('canvas').getContext('2d');
    let w = 0;
    if (c2d) { c2d.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; w = c2d.measureText('0'.repeat(100)).width / 100 + (parseFloat(cs.letterSpacing) || 0); }
    else {
      const probe = document.createElement('span');
      probe.textContent = '0'.repeat(100);
      probe.style.cssText = `position:absolute;visibility:hidden;white-space:pre;font-family:${cs.fontFamily};font-size:${cs.fontSize};font-weight:${cs.fontWeight};letter-spacing:${cs.letterSpacing};font-variant-ligatures:none`;
      document.body.appendChild(probe);
      w = probe.getBoundingClientRect().width / 100;
      probe.remove();
    }
    const l = parseFloat(cs.lineHeight);
    if (l > 0 && w > 0) setMetrics((m) => (m.lh === l && Math.abs(m.cw - w) < 0.01 ? m : { lh: l, cw: w }));
  };
  const winRef = useRef({ zen, wrap: wrapped, lh });
  winRef.current = { zen, wrap: wrapped, lh };
  const updateWin = () => {
    const t = ta.current; if (!t) return;
    // Khi ngắt dòng mềm, dòng N không còn nằm ở (N-1)*lh: dựng cả văn bản.
    // đọc qua ref: handler resize đăng ký một lần ở lần dựng đầu nên closure của nó cũ (zen, lh, lineCount)
    const { wrap, lh: l } = winRef.current;
    if (wrap) return; // giữ cửa sổ ảo cho lần trở lại chế độ không ngắt dòng
    const from = Math.max(0, Math.floor((t.scrollTop - PAD) / l) - OVERSCAN);
    const to = Math.ceil((t.scrollTop + t.clientHeight) / l) + OVERSCAN;
    setWin((w) => (w.from === from && w.to === to ? w : { from, to }));
  };
  useEffect(() => {
    document.documentElement.dataset['studio'] = 'ready'; // trang chủ `/` đang hiện khung tĩnh dựng sẵn: editor thật đã lên, ẩn khung đó đi
    document.querySelector('.studio-facade--app')?.remove(); // /app/: khung tĩnh chỉ để có nội dung ngay khi HTML tới; gỡ hẳn để không trùng selector với bản xem thật
    measure();
    document.fonts?.ready.then(measure).catch(() => undefined);
    const fit = () => { const el = root.current; if (el) el.style.setProperty('--pv-top', el.getBoundingClientRect().top + window.scrollY + 'px'); measure(); updateWin(); };
    fit();
    window.addEventListener('resize', fit);
    const id = setTimeout(fit, 300); // sau khi font nạp xong
    return () => { window.removeEventListener('resize', fit); clearTimeout(id); };
  }, []);
  // Chuyển khỏi wrap phải phủ đúng scrollTop trước khi trình duyệt vẽ frame đầu.
  useLayoutEffect(() => { updateWin(); }, [lineCount, lh, view, zen, wrapped]);
  useEffect(() => { if (!zen) measure(); }, [zen]); // ra khỏi zen: đo lại sau khi bố cục thường đã áp
  useEffect(() => { if (!zen) { measure(); updateWin(); } }, [eds]); // đổi cỡ chữ ô soạn: dòng cao/ký tự rộng đổi nhưng ô soạn không đổi kích thước nên ResizeObserver không báo; đo lại
  // Khi ngắt dòng, lớp tô màu phải rộng đúng bằng vùng chữ của ô soạn.
  useEffect(() => {
    const t = ta.current; if (!wrapped || !t) return;
    // The hidden pane reports 0. Keep its last width so switching back does not reflow the wrapped layer twice.
    const sync = () => {
      const width = t.clientWidth;
      if (width) t.parentElement?.style.setProperty('--zw', width + 'px');
    };
    sync();
    const ro = new ResizeObserver(sync); ro.observe(t);
    return () => { ro.disconnect(); t.parentElement?.style.removeProperty('--zw'); };
  }, [wrapped]);

  return { winRef, updateWin };
}
