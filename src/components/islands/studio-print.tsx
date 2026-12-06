import { render, type RefObject } from 'preact';
import { splitSlides } from '../../lib/studio/slides';
import type { ThemeState } from '../../lib/studio/theme';
import { SlideView, type SlideTheme } from './SlideView';

interface PrintDocument {
  fileName: string;
  baseTitle: RefObject<string>;
  ta: RefObject<HTMLTextAreaElement | null>;
  say: (message: string) => void;
  valid?: (() => boolean) | undefined;
}

interface SlidePrint extends PrintDocument {
  docStyle: string;
  slideDt: SlideTheme | null;
  closeMenu: () => void;
}

function printPage(done: () => void, say: PrintDocument['say'], valid?: () => boolean) {
  if (valid && !valid()) { done(); return; }
  try { window.print(); } catch { say('PRINTING IS NOT AVAILABLE IN THIS BROWSER'); done(); return; }
  setTimeout(done, 5000);
}

/** Slide ra PDF: dựng mọi slide (khung 1280×720, cùng cách fit với màn chiếu) ngoài màn hình, in mỗi slide một trang, in xong thì gỡ. */
export function printSlideDeck(h: string, { fileName, docStyle, slideDt, baseTitle, ta, say, closeMenu, valid }: SlidePrint) {
  const list = splitSlides(h);
  if (!list.length) { say('NOTHING TO PRINT'); return; }
  closeMenu();
  const host = document.createElement('div');
  host.className = 'slp';
  document.body.appendChild(host);
  render(<>{list.map((sl, k) => <div class="slp-page" key={k}><SlideView html={sl.html} doc={docStyle} dt={slideDt} fixed /></div>)}</>, host);
  const rootEl = document.documentElement;
  rootEl.setAttribute('data-slprint', '1');
  document.title = fileName.replace(/\.[^./]*$/, '') + '-slides';
  let fin = false;
  const done = () => {
    if (fin) return;
    fin = true;
    window.removeEventListener('afterprint', done);
    render(null, host);
    host.remove();
    rootEl.removeAttribute('data-slprint');
    document.title = baseTitle.current;
    if (!valid) ta.current?.focus({ preventScroll: true });
  };
  window.addEventListener('afterprint', done);
  // Safari hoặc trình duyệt không giao diện có thể bỏ qua afterprint, nên printPage vẫn hẹn dọn sau khi print() trả về.
  void document.fonts?.ready.then(() => requestAnimationFrame(() => printPage(done, say, valid)));
}

/** In ra PDF: tên file gợi ý theo tên tài liệu (trình duyệt lấy từ document.title), tuỳ chọn mục lục ở đầu. */
export function printDocument(toc: boolean, { fileName, baseTitle, ta, say, setPrintToc, valid }: PrintDocument & { setPrintToc: (toc: boolean) => void }, theme: ThemeState | null) {
  document.title = fileName.replace(/\.[^./]*$/, '');
  setPrintToc(toc);
  const appearance = theme ? document.createElement('style') : null;
  if (appearance && theme) {
    appearance.media = 'print';
    appearance.textContent = theme.css.replace(':root', '.pv .pv-out');
    document.head.append(appearance);
  }
  let fin = false;
  const done = () => {
    if (fin) return;
    fin = true;
    document.title = baseTitle.current;
    setPrintToc(false);
    appearance?.remove();
    window.removeEventListener('afterprint', done);
    if (!valid) ta.current?.focus({ preventScroll: true });
  };
  window.addEventListener('afterprint', done);
  setTimeout(() => printPage(done, say, valid), 80);
}
