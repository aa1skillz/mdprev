import { useEffect, useRef, useState } from 'preact/hooks';
import { emit, on } from '../../lib/bus';
import { handleKey } from '../../lib/keys';
import { followSystem, isDark, setDark } from '../../lib/prefs';
import { keyboardLayer, layerNavigation, layerRequests, nativeLayer, watchDialogInput } from './studio-layers';

const viewOf = () => document.body.dataset['view'] ?? '';
const mobileIcon = '.pv-mobile-mode, .pv-key, .zc-top button[aria-label], .mds-top button, .mds-more, .pv-output-sheet header button, dialog.pv-insp .pv-insp-head button';
const holdDelay = 550;

/** Island toàn cục: phím tắt, bảng phím, hộp chép thủ công, sáng/tối. */
export default function Shell() {
  const [help, setHelp] = useState(false);
  const [fb, setFb] = useState<string | null>(null);
  const [Dialogs, setDialogs] = useState<typeof import('./ShellDialogs')>();
  const helpFrom = useRef<HTMLElement | null>(null);
  const overlayOpen = useRef(false);
  overlayOpen.current = !!(help || fb);
  const openDialog = (text: string | null) => {
    if (nativeLayer()) return;
    emit('shell-overlay');
    const opener = document.activeElement as HTMLElement | null;
    layerRequests.load(import('./ShellDialogs'), (m) => {
      setDialogs(m);
      helpFrom.current = text === null ? opener : null;
      setHelp(text === null);
      setFb(text);
    });
  };
  const openHelp = () => openDialog(null);
  useEffect(() => { // chụp focus trước khi dialog (đã cache hoặc vừa nạp) nhận autofocus
    if (help) return;
    const el = helpFrom.current; helpFrom.current = null;
    if (el && el !== document.body && el.isConnected) el.focus({ preventScroll: true });
  }, [help]);
  const searchOpen = useRef(false);

  const toggleTheme = () => setDark(!isDark());

  useEffect(() => {
    const offs = [
      on('help', openHelp), on('theme', toggleTheme), on('theme-system', followSystem),
      on<string>('copy-fallback', openDialog),
      on<boolean>('search-state', (open) => { searchOpen.current = !!open; }),
    ];
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || (e.key === 'Escape' ? nativeLayer() : keyboardLayer())) return;
      if (viewOf() === 'markdown-popout' || viewOf() === 'markdown-presenter') return; // cửa sổ pop-out và presenter có phím riêng
      const t = e.target as HTMLElement | null;
      const r = handleKey({ key: e.key, metaKey: e.metaKey, ctrlKey: e.ctrlKey, altKey: e.altKey, targetTag: t?.tagName ?? '' }, searchOpen.current);
      const a = r.action;
      if (r.preventDefault) e.preventDefault();
      if (a.type === 'help') openHelp();
      else if (a.type === 'theme') toggleTheme();
      else if (a.type === 'escape') {
        if (overlayOpen.current) { setHelp(false); setFb(null); }
        else if (!searchOpen.current && layerRequests.invalidate()) e.preventDefault();
        else emit('key', a);
      }
      else if (a.type === 'search') emit('search', true);
      else if (a.type !== 'none') emit('key', a);
    };
    const navigate = () => { helpFrom.current = null; setHelp(false); setFb(null); };
    document.addEventListener(layerNavigation, navigate);
    window.addEventListener('keydown', onKey);
    const bootstrap = new AbortController();
    const lifetime = new AbortController();
    watchDialogInput(lifetime.signal);
    const compact = matchMedia('(max-width: 640px)');
    let loading = false, tips: ReturnType<typeof import('./chrome-tooltip')['watchChromeTooltips']> | undefined;
    let pendingTarget: Event | undefined;
    let press: { event: PointerEvent; button: HTMLElement } | undefined;
    let suppress: HTMLElement | undefined;
    const showPress = () => {
      if (press) tips?.hold(press.button, holdDelay - (performance.now() - press.event.timeStamp));
    };
    const loadTips = () => {
      if (loading) return;
      loading = true;
      void import('./chrome-tooltip').then((m) => {
        if (lifetime.signal.aborted) return;
        tips = m.watchChromeTooltips(compact, mobileIcon, press ? undefined : pendingTarget);
        pendingTarget = undefined;
        showPress();
        bootstrap.abort();
      }).catch(() => { loading = false; });
    };
    const queueTip = (ev: Event) => {
      const target = (ev.target as Element | null)?.closest?.('[title], button[aria-label]');
      if (!target || !(target.hasAttribute('title') || (compact.matches && target.matches(mobileIcon)))) return;
      if (ev.type === 'pointerover' ? !matchMedia('(hover: hover)').matches : !target.matches(':focus-visible')) return;
      pendingTarget = ev;
      loadTips();
    };
    document.addEventListener('pointerover', queueTip, { signal: bootstrap.signal });
    document.addEventListener('focusin', queueTip, { signal: bootstrap.signal });
    const signal = lifetime.signal;
    const endPress = (ev: PointerEvent) => {
      if (press?.event.pointerId !== ev.pointerId) return;
      if (ev.type === 'pointerup' && ev.timeStamp - press.event.timeStamp >= holdDelay) {
        suppress = press.button;
        suppress.removeAttribute('data-pressed');
        ev.preventDefault();
        ev.stopPropagation();
      }
      press = undefined;
      tips?.end();
    };
    const root = document.documentElement;
    document.addEventListener('keydown', () => root.removeAttribute('data-pointer-focus'), { signal, capture: true });
    document.addEventListener('pointerdown', (ev) => {
      if (compact.matches) root.setAttribute('data-pointer-focus', '');
      suppress = press = undefined;
      tips?.end();
      if (!compact.matches || ev.pointerType !== 'touch') return;
      const button = (ev.target as Element | null)?.closest?.<HTMLElement>('button');
      if (!button?.matches(mobileIcon)) return;
      press = { event: ev, button };
      if (tips) showPress(); else loadTips();
    }, { signal, capture: true });
    document.addEventListener('pointerup', endPress, { signal, capture: true });
    document.addEventListener('pointercancel', endPress, { signal, capture: true });
    document.addEventListener('pointermove', (ev) => {
      if (press && Math.hypot(ev.clientX - press.event.clientX, ev.clientY - press.event.clientY) > 8) endPress(ev);
    }, { signal, passive: true });
    document.addEventListener('click', (ev) => {
      if (!ev.detail || !suppress?.contains(ev.target as Node)) return;
      suppress = undefined;
      ev.preventDefault();
      ev.stopImmediatePropagation();
    }, { signal, capture: true });
    document.addEventListener('contextmenu', (ev) => { if (press?.button.contains(ev.target as Node)) ev.preventDefault(); }, { signal });

    let stopHints: (() => void) | undefined;
    const startHints = () => {
      if (!compact.matches) return;
      compact.removeEventListener('change', startHints);
      void import('./mobile-mode-tips').then((m) => {
        if (!lifetime.signal.aborted) stopHints = m.watchModeTips(compact, lifetime.signal);
      }).catch(() => {});
    };
    compact.addEventListener('change', startHints, { signal: lifetime.signal });
    startHints();

    return () => {
      window.removeEventListener('keydown', onKey); offs.forEach((f) => f());
      document.removeEventListener(layerNavigation, navigate);
      bootstrap.abort();
      lifetime.abort();
      stopHints?.();
      tips?.stop();
    };
  }, []);

  return (
    <>
      {help && Dialogs && <Dialogs.KeyboardHelp studio={viewOf() === 'app'} onClose={() => setHelp(false)} />}
      {fb !== null && Dialogs && <Dialogs.ManualCopy text={fb} onClose={() => setFb(null)} />}
    </>
  );
}
