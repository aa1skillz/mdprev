export const layerNavigation = 'mdprev:layer-navigation';
const modals = new WeakMap<Element, { order: number; href: string }>();
let sheetBackUrl: string | undefined;

/** Đóng sheet qua history nhưng giữ user activation cho lệnh được bấm cùng lúc. */
export function backFromSheet() {
  sheetBackUrl = location.href;
  history.back();
}

export function consumeSheetPop(event: Event) {
  if (event.type !== 'popstate') return false;
  const sameUrl = sheetBackUrl === location.href;
  sheetBackUrl = undefined;
  return sameUrl;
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
  let token = 0;
  let pending: { cancel?: (() => void) | undefined } | undefined;
  const invalidate = () => {
    const request = pending;
    pending = undefined;
    token++;
    request?.cancel?.();
    return !!request;
  };
  const claim = (cancel?: () => void) => {
    invalidate();
    const request = { cancel };
    pending = request;
    return () => {
      if (pending !== request) return false;
      pending = undefined;
      return true;
    };
  };
  const load = <T,>(work: Promise<T>, mount: (value: T) => void, failed?: () => void, cancel?: () => void) => {
    const finish = claim(cancel);
    void work.then((value) => { if (finish()) mount(value); }, () => {
      if (finish()) failed?.();
    });
  };
  return { claim, invalidate, load, current: () => token };
}

export const layerRequests = createLayerRequests();
