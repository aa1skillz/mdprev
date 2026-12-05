import type { RefObject } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { lineOf } from '../../lib/studio/display-text';
import { caretBox } from './caret-box';
import { Icon, type IconName } from './icons';
import type { PhoneKeyMenu } from './phone-key-menu';

const COMPACT_VIEW = '(max-width: 640px)';
const PHONE_VIEW = '(max-width: 640px), (pointer: coarse) and (max-height: 500px)';

export function usePhoneKeys(focused: boolean, zen: boolean, editing: boolean) {
  // hàng phím: ghim ngay trên bàn phím ảo bằng visualViewport (iOS không co layout viewport khi bàn phím mở)
  const [phone, setPhone] = useState(() => matchMedia(PHONE_VIEW).matches);
  const [compact, setCompact] = useState(() => matchMedia(COMPACT_VIEW).matches);
  useEffect(() => {
    const narrow = matchMedia(COMPACT_VIEW);
    const mq = matchMedia(PHONE_VIEW);
    const sync = () => { setPhone(mq.matches); setCompact(narrow.matches); };
    narrow.addEventListener('change', sync);
    mq.addEventListener('change', sync);
    sync();
    return () => { mq.removeEventListener('change', sync); narrow.removeEventListener('change', sync); };
  }, []);
  const phoneKeys = focused && !zen && editing && phone;
  const keyStart = useRef<KeyPress | null>(null);
  return { phone, compact, phoneKeys, keyStart };
}

export function usePhoneKeyEffects(phoneKeys: boolean, root: RefObject<HTMLDivElement | null>, ta: RefObject<HTMLTextAreaElement | null>, composing: RefObject<boolean>) {
  useLayoutEffect(() => { // Áp layout của hàng phím trước khi Zen trả lại offset trang chủ.
    document.documentElement.toggleAttribute('data-kb', phoneKeys);
    return () => document.documentElement.removeAttribute('data-kb');
  }, [phoneKeys]);
  useEffect(() => {
    if (!phoneKeys) return;
    let dead = false, stop: (() => void) | undefined;
    void import('./phone-viewport').then(({ observePhoneViewport }) => {
      const t = ta.current;
      if (!dead && root.current && t) stop = observePhoneViewport(root.current, t, () => composing.current,
        (offset, mirror, style, lh) => t.wrap === 'off'
          ? parseFloat(style.paddingTop) + (lineOf(t.value, offset) - 1) * lh
          : caretBox(t, offset, mirror).top);
    }).catch(() => {});
    return () => { dead = true; stop?.(); };
  }, [phoneKeys]);
}

interface KeyPress { button: HTMLButtonElement; pointer: number; x: number; y: number }
export type KeyStart = RefObject<KeyPress | null>;

export function phoneKeyPress(press: KeyStart, run: (keyboard: boolean) => void) {
  const clearPress = () => {
    press.current?.button.removeAttribute('data-pressed');
    press.current = null;
  };
  return {
    onPointerDown: (ev: PointerEvent & { currentTarget: HTMLButtonElement }) => {
      if (ev.button !== 0) return;
      ev.preventDefault();
      clearPress();
      ev.currentTarget.setAttribute('data-pressed', '');
      press.current = { button: ev.currentTarget, pointer: ev.pointerId, x: ev.clientX, y: ev.clientY };
    },
    onPointerUp: (ev: PointerEvent & { currentTarget: HTMLButtonElement }) => {
      const start = press.current;
      clearPress();
      if (start?.button === ev.currentTarget && start.pointer === ev.pointerId &&
          Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 8) run(false);
    },
    onPointerCancel: clearPress,
    onPointerLeave: (ev: PointerEvent & { currentTarget: HTMLButtonElement }) => {
      if (press.current?.button === ev.currentTarget) clearPress();
    },
    onClick: (ev: MouseEvent) => { if (ev.detail === 0) run(true); },
  };
}

export function renderPhoneKeys(
  keyStart: KeyStart,
  run: (id: string, keyboard: boolean) => void,
  more: boolean, canUndo: boolean, canRedo: boolean, writable: boolean, selected: boolean,
  Menu: typeof PhoneKeyMenu | undefined,
  onFocusChange: (focused: boolean) => void,
) {
  const key = (id: string, icon: IconName, label: string, cls = '', disabled = false) => (
    <button type="button" class={'pv-key ' + cls} aria-label={label} disabled={disabled}
      aria-expanded={id === 'more' ? more : undefined} aria-haspopup={id === 'more' ? 'dialog' : undefined}
      {...phoneKeyPress(keyStart, (keyboard) => run(id, keyboard))}>
      <span><Icon n={icon} s={20} stroke={1.75} /></span>
    </button>
  );
  return (
    <div class="pv-keys" role="group" aria-label="Markdown keys"
      onFocusIn={() => onFocusChange(true)}
      onFocusOut={(ev) => { if (!(ev.relatedTarget as Element | null)?.closest('.pv-keys, .pv-save-error')) onFocusChange(false); }}>
      <div class="pv-key-capsule">
        {key('left', 'left', 'Previous character')}
        {key('right', 'right', 'Next character')}
        {key('word', 'word', 'Select word')}
      </div>
      <div class="pv-key-actions">
        {key('Undo', 'phoneUndo', 'Undo', '', !canUndo || !writable)}
        <span class="pv-menuwrap pv-keys-more">
          {key('more', 'dots', 'More formatting')}
          {Menu && <Menu open={more} keyStart={keyStart} run={run} canRedo={canRedo} writable={writable} selected={selected} />}
        </span>
        <i class="pv-key-divider" aria-hidden="true" />
        {key('read', 'book', 'Read', 'pv-keys-read')}
        {key('done', 'keyboardDown', 'Done editing', 'pv-keys-done')}
      </div>
    </div>
  );
}
