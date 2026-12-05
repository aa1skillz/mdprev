export function watchModeTips(compact: MediaQueryList, signal: AbortSignal) {
  const template = document.querySelector<HTMLTemplateElement>('#phone-mode-tip');
  if (!template) return;
  const tip = template.content.firstElementChild!.cloneNode(true) as HTMLDivElement;
  const content = tip.firstElementChild!, close = tip.lastElementChild!;
  const landmark = document.getElementById('main') ?? document.body;
  type Mode = 'src' | 'pv' | 'documents';
  const dismissed = new Set<Mode>();
  let mode: Mode | undefined;
  const key = (value: Mode) => 'mdprev-phone-tip-' + value;
  const alreadyDismissed = (value: Mode) => {
    if (dismissed.has(value)) return true;
    try { return sessionStorage.getItem(key(value)) === '1'; } catch { return false; }
  };
  const sync = () => {
    const doc = document.querySelector('dialog.mds[open]');
    const studio = document.querySelector<HTMLElement>('.pv[data-mobile]:not([data-zen])');
    const next = doc ? 'documents' : studio?.dataset['sview'] === 'pv' ? 'pv' : studio ? 'src' : undefined;
    if (!compact.matches || !next || alreadyDismissed(next)) {
      tip.remove();
      mode = undefined;
      return;
    }
    const parent = doc ?? landmark;
    if (tip.parentElement === parent && mode === next) return;
    mode = next;
    content.textContent = template.dataset[next] ?? '';
    parent.append(tip);
  };
  close.addEventListener('click', () => {
    if (mode) {
      dismissed.add(mode);
      try { sessionStorage.setItem(key(mode), '1'); } catch { /* session storage is optional */ }
    }
    sync();
  }, { signal });
  const observer = new MutationObserver(sync);
  observer.observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['data-studio', 'data-sview', 'data-zen', 'data-mobile', 'open'] });
  compact.addEventListener('change', sync, { signal });
  sync();
  return () => { observer.disconnect(); tip.remove(); };
}
