export const layerNavigation = 'mdprev:layer-navigation';
export const restoreSectionFocus = 'mdprev:restore-section-focus';
const modals = new WeakMap<Element, { order: number; href: string }>();
let sheetBack: { href: string; complete?: () => void } | undefined;

/** Đóng sheet qua history nhưng giữ user activation cho lệnh được bấm cùng lúc. */
export function backFromSheet(next?: () => void) {
  const finish = next && layerRequests.claim();
  sheetBack = {
    href: location.href,
    ...(next && finish && { complete: () => { if (finish()) next(); } }),
  };
  history.back();
}

export function enterSheet(state: object, replace = false) {
  const entry = { ...history.state, ...state };
  if (replace || history.state?.mdprevSheet === 'handoff') history.replaceState(entry, '');
  else history.pushState(entry, '');
}

/** Keep one Back step until the incoming layer can take over the File entry. */
export function holdSheetEntry(action: () => void, replace: boolean) {
  enterSheet({ mdprevSheet: 'handoff' }, replace);
  const entry = history.state;
  action();
  const release = () => {
    if (layerRequests.pending()) return;
    requestAnimationFrame(() => {
      // A new request may have superseded the original one before this frame.
      if (layerRequests.pending() && history.state === entry) return;
      unsubscribe();
      if (history.state !== entry) return;
      history.replaceState({ ...entry, mdprevSheet: null }, '');
      backFromSheet();
    });
  };
  const unsubscribe = layerRequests.subscribe(release);
  release();
}

export function consumeSheetPop(event: Event) {
  if (event.type !== 'popstate') return false;
  const back = sheetBack;
  sheetBack = undefined;
  if (back?.href !== location.href) return false;
  // Let popstate listeners and the browser’s scroll restoration finish before the next layer.
  if (back.complete) setTimeout(back.complete, 0);
  return true;
}

export function showNativeLayer(dialog: HTMLDialogElement) {
  layerRequests.invalidate();
  modals.set(dialog, { order: layerRequests.current(), href: location.href });
  dialog.showModal();
}

export function navigateNativeLayers(changed: boolean) {
  let closed = false;
  for (const dialog of document.querySelectorAll(':modal')) {
    // Back at the same URL is also used by the nested Documents and Output views.
    if (!changed && !dialog.matches('.sl-modal')) continue;
    dialog.dispatchEvent(new Event(layerNavigation));
    closed = true;
  }
  return closed;
}

/** Native dialogs own their keyboard and nested actions. The active dialog wins over DOM order. */
export function nativeLayer() {
  const active = document.activeElement?.closest(':modal');
  if (active) return active;
  let top: Element | undefined;
  for (const dialog of document.querySelectorAll(':modal')) {
    if (!top || (modals.get(dialog)?.order ?? 0) > (modals.get(top)?.order ?? 0)) top = dialog;
  }
  return top;
}

export function nativeLayerUrl() {
  const layer = nativeLayer();
  return layer && modals.get(layer)?.href;
}

const controls = 'button, input, select, textarea, a[href], summary, [tabindex]';
const softDialog = () => document.querySelector<HTMLElement>('.pal, .hp, .hp-copy, .pv-guard, .pv-thdlg');

/** Dialog trong luồng trang giữ pointer và thứ tự Tab trong cùng lớp. */
export function watchDialogInput(signal: AbortSignal) {
  const outside = (event: Event) => {
    if (!event.isTrusted) return; // Site export kích hoạt liên kết tải xuống bằng click do ứng dụng phát.
    const layer = softDialog();
    const target = event.target;
    if (!layer || nativeLayer() || !(target instanceof Element) || layer.contains(target) || target.contains(layer)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  document.addEventListener('pointerdown', outside, { capture: true, signal });
  document.addEventListener('click', outside, { capture: true, signal });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab' || nativeLayer()) return;
    const layer = softDialog();
    if (!layer) return;
    const items = [...layer.querySelectorAll<HTMLElement>(controls)].filter((el) =>
      el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length);
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (index >= 0 && (event.shiftKey ? index > 0 : index < items.length - 1)) return;
    event.preventDefault();
    (event.shiftKey ? items.at(-1) : items[0])?.focus();
  }, { capture: true, signal });
}

const popup = '[role="dialog"][aria-modal="true"], .pv-guard, .pv-thdlg, .pv-lb, .pv-nedit, .hs.as';
export const keyboardLayer = () => nativeLayer() ?? document.querySelector('.pal') ??
  document.activeElement?.closest(popup) ?? document.querySelector(popup) ?? document.querySelector('.pv-insp[data-cover]');

/** A request is the top layer until it mounts or is cancelled. */
function createLayerRequests() {
  const listeners = new Set<() => void>();
  const notify = () => { for (const listener of listeners) listener(); };
  let token = 0;
  let pending: { cancel?: (() => void) | undefined } | undefined;
  const invalidate = () => {
    const request = pending;
    pending = undefined;
    token++;
    request?.cancel?.();
    if (request) notify();
    return !!request;
  };
  const claim = (cancel?: () => void) => {
    invalidate();
    const request = { cancel };
    pending = request;
    notify();
    return () => {
      if (pending !== request) return false;
      pending = undefined;
      notify();
      return true;
    };
  };
  const load = <T,>(work: Promise<T>, mount: (value: T) => void, failed?: () => void, cancel?: () => void) => {
    const finish = claim(cancel);
    void work.then((value) => { if (finish()) mount(value); }, () => {
      if (finish()) failed?.();
    });
  };
  return {
    claim, invalidate, load, current: () => token, pending: () => !!pending,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

export const layerRequests = createLayerRequests();

const readingLayers = `:modal, ${popup}, .pv-insp[data-cover], .pv-scrim, .pv-rf, .pv-find:not([hidden]), .pv-nbar, .hs:not(.hs-embedded), .pv:not([data-wsclosed]) .wp`;

/** Read chrome yields to mounted overlays and to requests still loading their UI. */
export function watchReadingLayers(article: HTMLElement, update: (blocked: boolean) => void) {
  let frame = 0;
  const check = () => {
    frame = 0;
    update(layerRequests.pending() || !!document.querySelector(readingLayers));
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(check); };
  const observer = new MutationObserver((changes) => {
    if (changes.some(({ target }) => !article.contains(target))) schedule();
  });
  observer.observe(document.body, {
    subtree: true, childList: true, attributes: true,
    attributeFilter: ['open', 'hidden', 'aria-modal', 'data-cover', 'data-wsclosed'],
  });
  const unsubscribe = layerRequests.subscribe(schedule);
  check();
  return () => {
    unsubscribe();
    observer.disconnect();
    cancelAnimationFrame(frame);
  };
}
