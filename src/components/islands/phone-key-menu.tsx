import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Icon, type IconName } from './icons';
import { phoneKeyPress, type KeyStart } from './studio-phone-keys';
import { TOOLS } from './studio-tools';
import type { TransformId } from '../../lib/studio/transform';

type Item = readonly [id: string, label: string, icon: IconName];
const tool = (id: string, label: string, icon = TOOLS[id]!.icon!): Item => [id, label, icon];
const transform = (id: TransformId, label: string, icon: IconName): Item => [`transform-${id}`, label, icon];
const tabs = ['Text', 'Markdown', 'More'];
const groups: Item[][] = [
  [
    ['all', 'Select all', 'selectAll'], ['copy', 'Copy', 'phoneCopy'], ['paste', 'Paste', 'paste'], ['line', 'Select line', 'line'],
    ['word', 'Select word', 'word'], ['prevWord', 'Prev word', 'prevWord'], ['nextWord', 'Next word', 'nextWord'], ['cut', 'Cut', 'cut'],
    ['lineStart', 'Line start', 'lineStart'], ['lineEnd', 'Line end', 'lineEnd'], ['Redo', 'Redo', 'phoneRedo'], ['Find', 'Find', 'phoneFind'],
  ],
  [
    tool('b', 'Bold', 'phoneBold'), tool('i', 'Italic', 'phoneItalic'), tool('link', 'Link', 'phoneLink'), tool('task', 'Task list', 'phoneTask'),
    tool('code', 'Code'), tool('h2', 'H2'), tool('ul', 'List'), tool('quote', 'Quote'),
    tool('table', 'Table'), tool('image', 'Image'), ['Indent', 'Indent', 'indent'], ['Outdent', 'Outdent', 'outdent'],
  ],
  [
    ['Tab', 'Tab', 'tab'], tool('h1', 'H1'), tool('h3', 'H3'), tool('toc', 'Contents'),
    tool('s', 'Strike'), tool('ol', 'Numbered list'), tool('fence', 'Code block'), tool('hr', 'Rule'),
    tool('math', 'Formula'), transform('sort', 'Sort A→Z', 'sortasc'), transform('unique', 'Deduplicate', 'line'), transform('title', 'Title Case', 'h1'),
    transform('wrap-80', 'Wrap at 80', 'lineEnd'), transform('quotes-curly', 'Curly quotes', 'quote'),
    transform('upper', 'Uppercase', 'phoneBold'), transform('lower', 'Lowercase', 'phoneItalic'),
  ],
];

export function PhoneKeyMenu({ open, keyStart, run, canRedo, writable, selected }: {
  open: boolean;
  keyStart: KeyStart;
  run: (id: string, keyboard: boolean) => void;
  canRedo: boolean;
  writable: boolean;
  selected: boolean;
}) {
  const [tab, setTab] = useState(0);
  const panel = useRef<HTMLDivElement>(null);
  const syncFade = () => {
    const el = panel.current!;
    el.toggleAttribute('data-more', el.scrollHeight - el.clientHeight - el.scrollTop > 1);
  };
  useLayoutEffect(() => {
    if (!open) { setTab(0); return; }
    const el = panel.current!;
    el.scrollTop = 0;
    syncFade();
    const resize = new ResizeObserver(syncFade);
    resize.observe(el);
    return () => resize.disconnect();
  }, [open, tab]);

  return <div class="pv-menu-keys" role="dialog" aria-label="More formatting" hidden={!open}>
    <div class="pv-key-tabs" role="tablist" aria-label="Command groups" onKeyDown={(ev) => {
      let next: number;
      switch (ev.key) {
        case 'ArrowLeft': next = (tab + tabs.length - 1) % tabs.length; break;
        case 'ArrowRight': next = (tab + 1) % tabs.length; break;
        case 'Home': next = 0; break;
        case 'End': next = tabs.length - 1; break;
        default: return;
      }
      ev.preventDefault();
      ev.stopPropagation();
      setTab(next);
      (ev.currentTarget.children[next] as HTMLElement).focus({ preventScroll: true });
    }}>
      {tabs.map((label, index) => <button key={label} type="button" role="tab" id={`pv-key-tab-${index}`}
        aria-controls="pv-key-panel" aria-selected={index === tab} tabIndex={index === tab ? 0 : -1}
        {...phoneKeyPress(keyStart, () => setTab(index))}>{label}</button>)}
    </div>
    <div class="pv-key-scroll" ref={panel} id="pv-key-panel" role="tabpanel" aria-labelledby={`pv-key-tab-${tab}`} onScroll={syncFade}>
      <div class="pv-key-grid">
        {groups[tab]!.map(([id, label, icon]) => <button key={id} type="button" class={id === 'cut' ? 'pv-key-cut' : undefined} aria-label={label}
          disabled={(id === 'Redo' && !canRedo) || (id === 'copy' && !selected) ||
            (id === 'cut' && !selected) || (!writable && (tab !== 0 || id === 'Redo' || id === 'cut' || id === 'paste'))}
          {...phoneKeyPress(keyStart, (keyboard) => run(id, keyboard))}>
          <Icon n={icon} s={20} stroke={1.75} />{label}
        </button>)}
      </div>
    </div>
  </div>;
}

export async function phoneClipboard(
  id: 'copy' | 'cut' | 'paste', selected: string, valid: () => boolean,
  replace: (text: string) => void, say: (message: string) => void,
) {
  try {
    if (id === 'paste') {
      const value = await navigator.clipboard?.readText?.();
      if (!valid()) return;
      if (value === undefined) say('Nhấn giữ trong ô soạn rồi chọn Dán');
      else if (value) replace(value.replace(/\r\n?/g, '\n'));
    } else {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(selected);
      if (valid() && id === 'cut') replace('');
    }
  } catch (error) {
    if (!valid()) return;
    if (id === 'paste') say((error as Error)?.name === 'NotAllowedError'
      ? 'Nhấn giữ trong ô soạn rồi chọn Dán' : 'Paste failed');
    else say('Copy failed');
  }
}
