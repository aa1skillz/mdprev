export function watchChromeTooltips(compact: MediaQueryList, mobileIcon: string, first?: Event) {
  // tooltip chung: thay tooltip gốc bằng một phần tử duy nhất (không bị cắt trong khung overflow); title được cất đi lúc hiện và trả lại khi ẩn nên tên truy cập và test không đổi
  const landmark = document.getElementById('main') ?? document.body;
  let tip: HTMLDivElement | null = null, cur: HTMLElement | null = null, timer = 0;
  const hide = () => {
    clearTimeout(timer);
    if (tip) tip.hidden = true;
    if (cur) { const t = cur.dataset['tip']; if (t !== undefined && !cur.hasAttribute('title')) cur.setAttribute('title', t); delete cur.dataset['tip']; cur = null; }
  };
  const show = (el: HTMLElement, stash = true) => {
    const title = el.getAttribute('title');
    const t = title || el.getAttribute('aria-label');
    if (!t) return;
    if (!tip) { tip = document.createElement('div'); tip.className = 'tip'; tip.setAttribute('role', 'tooltip'); tip.setAttribute('data-noprint', ''); }
    if (stash && title) { el.dataset['tip'] = title; el.removeAttribute('title'); } // hover: cất title để không có hai tooltip; focus bàn phím: giữ title (tên truy cập khi nhãn bị ẩn)
    cur = el;
    const parent = el.closest('dialog[open]') ?? landmark;
    if (tip.parentElement !== parent) parent.append(tip);
    tip.textContent = t; tip.hidden = false;
    const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    const below = r.bottom + 8 + h <= window.innerHeight - 4;
    tip.style.top = `${below ? r.bottom + 8 : Math.max(4, r.top - 8 - h)}px`;
    tip.style.left = `${Math.max(4, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 4))}px`;
  };
  const fine = matchMedia('(hover: hover)');
  const target = (e: Event) => {
    const el = (e.target as Element | null)?.closest?.<HTMLElement>('[title], button[aria-label]');
    return el && (el.hasAttribute('title') || (compact.matches && el.matches(mobileIcon))) ? el : null;
  };
  const over = (e: Event) => {
    const el = target(e);
    if (!fine.matches || !el || el === cur) return;
    hide();
    timer = window.setTimeout(() => show(el), 420);
  };
  const focus = (e: Event) => {
    const el = target(e);
    if (!el?.matches(':focus-visible') || (!fine.matches && el.closest('dialog.pv-insp .pv-insp-head'))) return;
    hide();
    show(el, false);
  };
  let pressed: HTMLElement | undefined;
  const listeners = new AbortController();
  const signal = listeners.signal;
  document.addEventListener('pointerover', over, { signal });
  document.addEventListener('pointerout', (e) => { if (!pressed || !pressed.contains(e.relatedTarget as Node)) hide(); }, { signal });
  document.addEventListener('focusin', focus, { signal });
  document.addEventListener('focusout', hide, { signal });
  document.addEventListener('keydown', hide, { signal, capture: true });
  window.addEventListener('scroll', hide, { signal, capture: true });
  if (first?.type === 'pointerover' && target(first)?.matches(':hover')) over(first);
  if (first?.type === 'focusin') focus(first);
  return {
    hold: (button: HTMLElement, delay: number) => {
      pressed = button;
      timer = window.setTimeout(() => show(button), Math.max(0, delay));
    },
    end: () => { pressed = undefined; hide(); },
    stop: () => { listeners.abort(); hide(); tip?.remove(); },
  };
}
