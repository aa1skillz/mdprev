export function observePhoneViewport(
  root: HTMLElement, editor: HTMLTextAreaElement, composing: () => boolean,
  caretTop: (offset: number, mirror: HTMLDivElement, style: CSSStyleDeclaration, lh: number) => number,
) {
  const vv = window.visualViewport;
  const compactEditor = matchMedia('(max-width: 899px)');
  const keys = root.querySelector<HTMLElement>('.pv-keys')!;
  const error = root.querySelector<HTMLElement>('.pv-save-error')!;
  // Giữ một gương cho cả vòng đời editor. Gỡ node trong lúc gõ ngắt nhóm native Undo trên Blink.
  let mirror = root.querySelector<HTMLDivElement>('.pv-caret-mirror');
  if (!mirror) {
    mirror = document.createElement('div');
    mirror.className = 'pv-caret-mirror';
    mirror.setAttribute('aria-hidden', 'true');
    root.append(mirror);
  }
  let frame = 0;
  const pointers = new Set<number>();
  // Trình duyệt có thể phát pointercancel khi tiếp quản cử chỉ chạm, trước touchend.
  let touching = false;
  const sync = () => {
    frame = 0;
    const top = vv?.offsetTop ?? 0;
    const bottom = top + (vv?.height ?? window.innerHeight);
    root.style.setProperty('--keys-top', `${top}px`);
    root.style.setProperty('--keys-bottom', `${bottom}px`);
    const bar = keys.getBoundingClientRect();
    const errorHeight = getComputedStyle(error).position === 'fixed' ? error.offsetHeight : 0;
    const edge = bar.top - errorHeight;
    if (compactEditor.matches) {
      root.style.setProperty('--keys-error-height', `${errorHeight}px`);
      const rootTop = root.getBoundingClientRect().top;
      root.style.setProperty('--keys-editor-inset', `${Math.max(0, top - rootTop)}px`);
      root.style.setProperty('--keys-editor-height', `${Math.max(0, Math.floor(edge - rootTop))}px`);
    }
    if (composing() || touching || pointers.size) return;

    const sheet = keys.querySelector<HTMLElement>('.pv-menu-keys:not([hidden])');
    if (!sheet) editor.style.removeProperty('--keys-caret-padding');
    if (document.activeElement !== editor || (!compactEditor.matches && !sheet)) return;
    const rect = editor.getBoundingClientRect();
    const visibleTop = Math.max(top, rect.top);
    const visibleBottom = Math.min(edge - 4, rect.bottom, sheet ? sheet.getBoundingClientRect().top - 32 : Infinity);
    // Bảo đảm dòng cuối cũng cuộn lên được trên sheet, không đụng tới value hay selection.
    if (sheet) editor.style.setProperty('--keys-caret-padding', `${Math.max(0, rect.bottom - visibleBottom)}px`);
    const style = getComputedStyle(editor);
    const lh = parseFloat(style.lineHeight);
    if (visibleBottom - visibleTop < lh) return;
    const offset = editor.selectionDirection === 'backward' ? editor.selectionStart : editor.selectionEnd;
    const y = rect.top + caretTop(offset, mirror, style, lh) - editor.scrollTop;
    if (y < visibleTop) editor.scrollTop += Math.floor(y - visibleTop);
    else if (y + lh > visibleBottom) editor.scrollTop += Math.ceil(y + lh - visibleBottom);
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(sync); };
  const pointerStart = (ev: PointerEvent) => { if (ev.button === 0) pointers.add(ev.pointerId); };
  const pointerEnd = (ev: PointerEvent) => { if (pointers.delete(ev.pointerId)) schedule(); };
  const touchStart = () => { touching = true; };
  const touchEnd = (ev: TouchEvent) => {
    if (!touching || ev.touches.length) return;
    touching = false;
    schedule();
  };
  const orientation = screen.orientation;
  const resize = new ResizeObserver(schedule);
  resize.observe(keys);
  resize.observe(error);
  const sheetChanges = new MutationObserver(schedule);
  sheetChanges.observe(keys, { childList: true, attributes: true, attributeFilter: ['hidden'], subtree: true });
  vv?.addEventListener('resize', schedule);
  vv?.addEventListener('scroll', schedule);
  window.addEventListener('resize', schedule);
  window.addEventListener('scroll', schedule);
  window.addEventListener('orientationchange', schedule);
  orientation?.addEventListener('change', schedule);
  editor.addEventListener('input', schedule);
  editor.addEventListener('compositionend', schedule);
  editor.addEventListener('pointerdown', pointerStart);
  editor.addEventListener('touchstart', touchStart, { passive: true });
  window.addEventListener('pointerup', pointerEnd, true);
  window.addEventListener('pointercancel', pointerEnd, true);
  window.addEventListener('touchend', touchEnd, true);
  window.addEventListener('touchcancel', touchEnd, true);
  document.addEventListener('selectionchange', schedule);
  schedule();
  return () => {
    cancelAnimationFrame(frame);
    resize.disconnect();
    sheetChanges.disconnect();
    vv?.removeEventListener('resize', schedule);
    vv?.removeEventListener('scroll', schedule);
    window.removeEventListener('resize', schedule);
    window.removeEventListener('scroll', schedule);
    window.removeEventListener('orientationchange', schedule);
    orientation?.removeEventListener('change', schedule);
    editor.removeEventListener('input', schedule);
    editor.removeEventListener('compositionend', schedule);
    editor.removeEventListener('pointerdown', pointerStart);
    editor.removeEventListener('touchstart', touchStart);
    window.removeEventListener('pointerup', pointerEnd, true);
    window.removeEventListener('pointercancel', pointerEnd, true);
    window.removeEventListener('touchend', touchEnd, true);
    window.removeEventListener('touchcancel', touchEnd, true);
    document.removeEventListener('selectionchange', schedule);
    root.style.removeProperty('--keys-top');
    root.style.removeProperty('--keys-bottom');
    root.style.removeProperty('--keys-editor-height');
    root.style.removeProperty('--keys-editor-inset');
    root.style.removeProperty('--keys-error-height');
    editor.style.removeProperty('--keys-caret-padding');
  };
}
