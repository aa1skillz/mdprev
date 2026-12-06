import { KEYS, readString, writeString } from '../../lib/storage';

type Mode = 'src' | 'pv' | 'documents';
const seen = () => readString(KEYS.phoneTips) ?? '';

export function watchModeTips(compact: MediaQueryList, signal: AbortSignal) {
  const template = document.querySelector<HTMLTemplateElement>('#phone-mode-tip');
  if (!template) return;
  const hint = template.content.firstElementChild!.cloneNode(true) as HTMLElement;
  let loadScroll = !!document.querySelector('.home-tool');
  const warmScroll = () => {
    if (!loadScroll) return;
    loadScroll = false;
    void import('./mobile-home-scroll').then((m) => m.watchHomeScroll(compact, signal)).catch(() => { loadScroll = true; });
  };
  if (loadScroll) document.addEventListener('focusin', warmScroll, { signal, once: true });
  const shown = new Set<Mode>();
  let timer = 0, frame = 0;
  let mode: Mode | undefined;
  const dismiss = () => {
    if (!mode) return;
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    hint.textContent = '';
    mode = undefined;
  };
  const show = (next: Mode) => {
    if (mode || shown.has(next) || seen().includes(',' + next)) return;
    mode = next;
    // Để live region rỗng vào cây accessibility trước khi cập nhật nội dung.
    frame = requestAnimationFrame(() => {
      hint.textContent = template.dataset[next] ?? '';
      shown.add(next);
      writeString(KEYS.phoneTips, seen() + ',' + next);
      timer = window.setTimeout(dismiss, 4000);
    });
  };
  const getStudio = () => compact.matches
    ? document.querySelector<HTMLElement>('.pv[data-mobile]:not([data-zen])')
    : null;
  const sync = () => {
    if (!compact.matches) return dismiss();
    const modal = document.querySelector(':modal');
    if (modal && !modal.matches('.mds')) return dismiss();
    const host = modal ?? getStudio();
    if (!host) return dismiss();
    const next = modal ? 'documents' : (host as HTMLElement).dataset['sview'] === 'pv' ? 'pv' : 'src';
    if (mode && (mode !== next || hint.parentElement !== host ||
        (mode === 'src' && !document.documentElement.hasAttribute('data-kb')))) dismiss();
    if (hint.parentElement !== host) host.append(hint);
    if (next !== 'src') show(next);
  };
  const capture = { signal, capture: true, passive: true };
  document.addEventListener('pointerdown', (event) => {
    warmScroll();
    if (mode) { dismiss(); return; }
    const key = (event.target as Element | null)?.closest?.('.pv-keys .pv-key');
    if (key && !key.closest('.pv-keys-more') && getStudio()?.dataset['sview'] === 'src') {
      show('src');
    }
  }, capture);
  // Bắt thao tác cuộn của người dùng, để khôi phục vị trí đọc không làm mất tip.
  for (const event of ['keydown', 'input', 'wheel', 'touchmove']) {
    document.addEventListener(event, dismiss, capture);
  }
  const observer = new MutationObserver(sync);
  observer.observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['data-studio', 'data-sview', 'data-zen', 'data-mobile', 'data-kb', 'open'] });
  compact.addEventListener('change', sync, { signal });
  sync();
  return () => { observer.disconnect(); dismiss(); hint.remove(); };
}
