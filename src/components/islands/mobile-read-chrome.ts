/** Gộp delta cuộn mà không thay đổi hình học vùng đọc. */
export function observeScrollChrome(out: HTMLElement, update: (hide: boolean) => void, pinned: () => boolean) {
  let last = out.scrollTop, distance = 0, direction = 0, frame = 0;
  const reset = () => { last = out.scrollTop; distance = 0; };
  const scroll = () => {
    frame = 0;
    const y = out.scrollTop, delta = y - last;
    last = y;
    if (pinned() || y <= 32 || y + out.clientHeight >= out.scrollHeight - 40) {
      distance = 0;
      update(false);
      return;
    }
    const next = Math.sign(delta);
    if (!next) return;
    if (next !== direction) { direction = next; distance = 0; }
    distance += Math.abs(delta);
    if (distance >= (direction > 0 ? 33 : 12)) {
      update(direction > 0);
      distance = 0;
    }
  };
  const queue = () => { if (!frame) frame = requestAnimationFrame(scroll); };
  const resized = () => { cancelAnimationFrame(frame); frame = 0; reset(); };
  const viewport = window.visualViewport;
  viewport?.addEventListener('resize', resized);
  viewport?.addEventListener('scroll', resized);
  out.addEventListener('scroll', queue, { passive: true });
  return () => {
    cancelAnimationFrame(frame);
    out.removeEventListener('scroll', queue);
    viewport?.removeEventListener('resize', resized);
    viewport?.removeEventListener('scroll', resized);
  };
}

export function observeReadChrome(root: HTMLElement, pinned: boolean) {
  const out = root.querySelector<HTMLElement>('.pv-out');
  if (!out) return;
  const show = () => { delete root.dataset.readHidden; };
  const keepVisible = () => pinned || !!document.activeElement?.matches('.pv-compact :focus-visible') ||
    !!document.activeElement?.closest('.pv-insp, .pv-rf, [role="dialog"], [role="alertdialog"]') ||
    !!document.querySelector('[aria-modal="true"]');
  const stop = observeScrollChrome(out, (hide) => root.toggleAttribute('data-read-hidden', hide), keepVisible);
  const edge = (ev: PointerEvent) => {
    if (ev.clientY <= 64 || ev.clientY >= innerHeight - 64) show();
  };
  show();
  document.addEventListener('pointerdown', edge, { passive: true });
  document.addEventListener('focusin', show);
  return () => {
    stop();
    document.removeEventListener('pointerdown', edge);
    document.removeEventListener('focusin', show);
    show();
  };
}
