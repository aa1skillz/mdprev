// Các điều khiển nằm ngoài scroller của studio. Giữ cuộn ở studio, để About vẫn mở được từ File hoặc Welcome.
const chrome = '.pv-compact, .pv-section-nav, .pv-phone-edit-status, .pv-keys';

export function watchHomeScroll(compact: MediaQueryList, signal: AbortSignal) {
  const home = document.querySelector('.home-tool');
  if (!home) return;
  const studioFor = (event: Event) => {
    const target = event.target as Element | null;
    if (!compact.matches || event.defaultPrevented || !target?.closest?.(chrome) ||
        target.closest('.pv-menu-keys') || location.hash === '#about') return;
    return home.querySelector<HTMLElement>('.pv[data-mobile]:not([data-zen])');
  };
  document.addEventListener('wheel', (event) => {
    if (!event.ctrlKey && event.deltaY && studioFor(event)) event.preventDefault();
  }, { passive: false, signal });
  document.addEventListener('keydown', (event) => {
    if (!['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End'].includes(event.key) ||
        event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const studio = studioFor(event);
    if (!studio) return;
    const pane = studio.querySelector<HTMLElement>(studio.dataset['sview'] === 'pv' ? '.pv-out' : '.ed-ta');
    if (!pane) return;
    event.preventDefault();
    if (event.key === 'Home' || event.key === 'End') {
      pane.scrollTop = event.key === 'Home' ? 0 : pane.scrollHeight;
    } else {
      const step = event.key.startsWith('Page') ? pane.clientHeight * 0.875 : 40;
      pane.scrollTop += event.key.endsWith('Down') ? step : -step;
    }
  }, { signal });
}
