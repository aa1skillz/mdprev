import type { RefObject } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { backFromSheet, enterSheet, holdSheetEntry, keyboardLayer, layerNavigation, layerRequests, restoreSectionFocus, showNativeLayer } from './studio-layers';

type Sheet = 'output' | 'inspector' | 'file';
const atSheet = (sheet: Sheet) => history.state?.mdprevSheet === sheet;
const push = (sheet: Sheet) => enterSheet({ mdprevSheet: sheet });

export function usePhoneSheet(
  ref: RefObject<HTMLDialogElement | null>, sheet: Sheet | false,
  dismiss: (() => void) | undefined, opener?: HTMLElement | null, back?: () => boolean, restore?: () => boolean,
) {
  const next = useRef<(() => void) | undefined>(undefined);
  const actions = useRef({ dismiss, back, restore });
  actions.current = { dismiss, back, restore };
  const close = () => {
    ref.current?.close();
    actions.current.dismiss?.();
  };
  const cancel = (ev: Event) => {
    ev.preventDefault();
    if (sheet === 'file' || !actions.current.back?.()) close();
  };
  useLayoutEffect(() => {
    const box = ref.current;
    if (!sheet || !box) return;
    const invoker = opener === undefined ? (document.activeElement as HTMLElement | null) : opener;
    if (!atSheet(sheet)) push(sheet);
    showNativeLayer(box);
    let navigating = false;
    const navigate = () => { navigating = true; close(); };
    box.addEventListener(layerNavigation, navigate);
    if (sheet === 'output') box.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
    const pop = () => {
      if (atSheet(sheet) || !box.open) return;
      if (actions.current.back?.()) push(sheet);
      else close();
    };
    window.addEventListener('popstate', pop);
    return () => {
      window.removeEventListener('popstate', pop);
      box.removeEventListener(layerNavigation, navigate);
      box.close();
      if (navigating) return;
      if (atSheet(sheet)) backFromSheet(next.current);
      next.current = undefined;
      requestAnimationFrame(() => {
        if (keyboardLayer() || layerRequests.pending() || document.activeElement?.matches('.ed-ta')) return;
        if (actions.current.restore?.()) return;
        if (invoker?.isConnected && invoker.matches('.pv-section-current')) {
          invoker.dispatchEvent(new Event(restoreSectionFocus));
          return;
        }
        const target = invoker !== document.body && invoker?.getClientRects().length ? invoker :
          document.querySelector<HTMLElement>('.pv-phone-file-go:not([data-phone-static] *)');
        target?.focus({ preventScroll: true });
      });
    };
  }, [sheet]);

  return {
    close,
    handoff(action: () => void, retain = false) {
      if (retain && atSheet('file')) {
        holdSheetEntry(() => { close(); action(); }, true);
        return;
      }
      next.current = action;
      close();
    },
    attrs: {
      onCancel: cancel,
      onClick: (ev: MouseEvent) => {
        const box = ref.current;
        if (!box?.open || ev.target !== box) return;
        const rect = box.getBoundingClientRect();
        if (ev.clientX < rect.left || ev.clientX >= rect.right || ev.clientY < rect.top || ev.clientY >= rect.bottom) close();
      },
      onKeyDown: (ev: KeyboardEvent) => {
        ev.stopPropagation();
        if (ev.key === 'Escape') { cancel(ev); return; }
        if (ev.key !== 'Tab') return;
        const controls = [...ref.current!.querySelectorAll<HTMLElement>(
          'button, input, select, textarea, a[href], summary, [tabindex]',
        )].filter((el) => el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length);
        const index = controls.indexOf(document.activeElement as HTMLElement);
        if (index < 0 || (ev.shiftKey ? index === 0 : index === controls.length - 1)) {
          ev.preventDefault();
          (ev.shiftKey ? controls.at(-1) : controls[0])?.focus();
        }
      },
    },
  };
}
