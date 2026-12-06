import type { JSX } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { isDark, setDark, type NavMode } from '../../lib/prefs';
import { PSIZE_LABEL, PSIZES, type PSize } from '../../lib/studio/psize';
import { TEMPLATES } from '../../lib/studio/templates';
import { url } from '../../lib/url';
import { Icon, type IconName } from './icons';
import { PhoneFilename } from './PhoneFilename';
import { usePhoneSheet } from './usePhoneSheet';

type Style = 'default' | 'paper' | 'compact';
type Spell = 'off' | 'en';
type Face = 'file' | 'view' | 'template';
type Preference<T> = [value: T, change: (value: T) => void];
type Toggle = [value: boolean, change: () => void];
type Action = () => void;
type ActionOptions = { sync?: boolean; disabled?: boolean; retain?: boolean; icon?: IconName | JSX.Element; description?: string; class?: string };

const shareIcon = <svg class="ic" width="20" height="20" viewBox="0 0 24 24" fill="none"
  stroke="currentColor" stroke-width="1.85" stroke-linecap="butt" stroke-linejoin="round" aria-hidden="true">
  <path d="M12 14V3M8 7l4-4 4 4M8 10H5v11h11a3 3 0 0 0 3-3v-8h-3" />
</svg>;

function updateFade(body: HTMLDivElement) {
  body.toggleAttribute('data-more', body.scrollHeight - body.clientHeight - body.scrollTop > 1);
}

interface Props {
  name: string;
  initial: 'file' | 'template';
  opener: HTMLElement | null;
  dismiss: Action;
  documents: Action;
  output: Action;
  outline: Action;
  images: Action;
  newTab: Action;
  template: (id: string) => void;
  saveAs: Action;
  clear: Action | false;
  sample: boolean;
  editable: boolean;
  workspace: boolean;
  paste: Action | false;
  issue?: [message: string, open: Action] | undefined;
  commands: Action;
  about: boolean;
  status: string;
  size: Preference<PSize>;
  style: Preference<Style>;
  width: Toggle;
  navigator: Preference<NavMode>;
  editing: false | { spell: Preference<Spell>; wrap: Toggle; lines: Toggle; pair: Toggle; authorship: Toggle; undo: boolean; redo: boolean; stepHistory: (redo: boolean) => void };
  documentTheme: Action;
  popout: Action;
  zen: Action;
  present: Action;
}

function choices<T extends string>(label: string, options: readonly T[], names: Record<T, string>, [value, change]: Preference<T>) {
  return <div class="pv-file-choice">
    <span>{label}</span>
    <div role="group" aria-label={label}>
      {options.map((option) => <button type="button" key={option} aria-pressed={value === option} onClick={() => change(option)}>{names[option]}</button>)}
    </div>
  </div>;
}

function toggle(label: string, [value, change]: Toggle) {
  return <button type="button" role="switch" aria-checked={value} onClick={change}>{label}<i class="pv-sw" aria-hidden="true" /></button>;
}

export default function MobileFileSheet(p: Props) {
  const [face, setFace] = useState<Face>(p.initial);
  const [dark, setTheme] = useState(isDark);
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const templates = useRef<HTMLButtonElement>(null);
  const templateTitle = useRef<HTMLHeadingElement>(null);

  const back = () => {
    if (face !== 'template') return false;
    setFace('file');
    requestAnimationFrame(() => templates.current?.focus({ preventScroll: true }));
    return true;
  };
  const sheet = usePhoneSheet(dialog, 'file', p.dismiss, p.opener, back);
  useLayoutEffect(() => {
    const scroller = body.current!;
    scroller.scrollTop = 0;
    updateFade(scroller);
    const observer = new ResizeObserver(() => updateFade(scroller));
    observer.observe(scroller);
    if (scroller.firstElementChild) observer.observe(scroller.firstElementChild);
    if (face === 'template') templateTitle.current?.focus({ preventScroll: true });
    return () => observer.disconnect();
  }, [face]);
  useLayoutEffect(() => {
    const viewport = window.visualViewport, box = dialog.current;
    if (!viewport || !box) return;
    const size = () => {
      box.style.setProperty('--file-viewport-height', viewport.height + 'px');
      box.style.setProperty('--file-viewport-bottom', Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) + 'px');
    };
    size();
    viewport.addEventListener('resize', size);
    viewport.addEventListener('scroll', size);
    return () => {
      viewport.removeEventListener('resize', size);
      viewport.removeEventListener('scroll', size);
    };
  }, []);

  const fromOpener = (action: Action) => () => {
    p.opener?.focus({ preventScroll: true });
    action();
  };
  useLayoutEffect(() => {
    const observer = new MutationObserver(() => setTheme(isDark()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);
  const run = (action: Action) => {
    sheet.close();
    action();
  };
  const action = (label: string, handle: Action | false, options: ActionOptions = {}) =>
    <button type="button" class={options.class} aria-label={options.description} disabled={!handle || options.disabled}
      onClick={() => handle && (options.sync ? run : sheet.handoff)(fromOpener(handle), options.retain)}>
      {options.icon ? <>{typeof options.icon === 'string' ? <Icon n={options.icon} s={20} /> : options.icon}<span>{label}</span></> : label}
    </button>;

  return <dialog class="pv-file-sheet" aria-label="File" aria-modal="true" ref={dialog} {...sheet.attrs}>
    <div class="pv-file-name"><PhoneFilename name={p.name} /></div>
    <header class="pv-file-sheet-head">
      {face === 'template' ? <>
        <button type="button" aria-label="Back" onClick={back}><Icon n="back" s={20} /></button>
        <h2 ref={templateTitle} tabIndex={-1}>New from template</h2>
      </> : <div class="pv-file-tabs" role="tablist" aria-label="File and View" onKeyDown={(ev) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(ev.key)) return;
        ev.preventDefault();
        const next = ev.key === 'Home' ? 'file' : ev.key === 'End' ? 'view' : face === 'file' ? 'view' : 'file';
        setFace(next);
        ev.currentTarget.querySelector<HTMLElement>('#pv-file-tab-' + next)?.focus();
      }}>
        {(['file', 'view'] as const).map((tab) => <button key={tab} type="button" role="tab" id={'pv-file-tab-' + tab}
          aria-controls="pv-file-body" tabIndex={tab === face ? 0 : -1} aria-selected={tab === face} onClick={() => setFace(tab)}>
          {tab === 'file' ? 'File' : 'View'}
        </button>)}
      </div>}
      <button type="button" aria-label="Close File and View" onClick={sheet.close}><Icon n="x" s={20} /></button>
    </header>
    <div class="pv-file-body" id="pv-file-body" ref={body} onScroll={(ev) => updateFade(ev.currentTarget)} role={face === 'template' ? undefined : 'tabpanel'}
      aria-labelledby={face === 'template' ? undefined : 'pv-file-tab-' + face}>
      {face === 'file' && <div class="pv-key-grid pv-file-grid">
        {action('Present', p.present, { icon: 'play', retain: true, class: 'pv-file-present' })}
        {action('Documents', p.documents, { icon: 'phoneCopy', retain: true })}
        {action('New tab', !p.workspace && p.newTab, { icon: 'fplus', disabled: !p.editable })}
        <button type="button" ref={templates} disabled={p.workspace || !p.editable} onClick={() => setFace('template')}>
          <Icon n="fdoc" s={20} /><span>Template</span>
        </button>
        {action('Save as', p.saveAs, { icon: 'download', sync: true })}
        {action('Output', p.output, { icon: shareIcon, retain: true })}
        {action('Images', p.images, { icon: 'image', retain: true })}
        {action('Paste', p.paste, { icon: 'paste', description: 'Paste (replace with clipboard)', sync: true, disabled: !p.editable })}
        <div class="pv-file-clear">{action(p.sample ? 'Clear sample' : 'Clear', p.clear, { icon: 'trash', disabled: !p.editable })}</div>
        {action('Outline', p.outline, { icon: 'toc', retain: true })}
        {action('Commands', p.commands, { icon: 'cmd' })}
        {p.about ? <a href="#about" onClick={(ev) => {
          ev.preventDefault();
          sheet.handoff(() => { location.hash = 'about'; });
        }}><Icon n="help" s={20} /><span>About</span></a> : <a href={url('/app/inspect/')}><Icon n="scan" s={20} /><span>Inspect</span></a>}
      </div>}
      {face === 'view' && <div class="pv-file-settings">
        {choices('Text size', PSIZES, PSIZE_LABEL, p.size)}
        {choices('Style', ['default', 'paper', 'compact'], { default: 'Default', paper: 'Paper', compact: 'Compact' }, p.style)}
        {choices('Width', ['narrow', 'wide'], { narrow: 'Narrow', wide: 'Wide' }, [p.width[0] ? 'wide' : 'narrow', (value) => {
          if ((value === 'wide') !== p.width[0]) p.width[1]();
        }])}
        {choices('Section navigator', ['always', 'auto', 'hidden'], { always: 'Always', auto: 'Auto', hidden: 'Hidden' }, p.navigator)}
        {choices('App theme', ['light', 'dark'], { light: 'Light', dark: 'Dark' }, [dark ? 'dark' : 'light', (value) => setDark(value === 'dark')])}
        {p.editing && <>
          <h3>Editing</h3>
          <div class="pv-file-toggles">
            {toggle('Wrap lines', p.editing.wrap)}
            {toggle('Line numbers', p.editing.lines)}
            {toggle('Auto-close', p.editing.pair)}
            {toggle('Authorship', p.editing.authorship)}
            {toggle('Spellcheck', [p.editing.spell[0] === 'en', () => {
              if (p.editing) p.editing.spell[1](p.editing.spell[0] === 'en' ? 'off' : 'en');
            }])}
          </div>
          <div class="pv-file-history">
            {action('Undo', () => p.editing && p.editing.stepHistory(false), { sync: true, disabled: !p.editable || !p.editing.undo })}
            {action('Redo', () => p.editing && p.editing.stepHistory(true), { sync: true, disabled: !p.editable || !p.editing.redo })}
          </div>
        </>}
        <footer class="pv-file-toggles">
          {action('Document theme', p.documentTheme, { icon: 'chevr', retain: true })}
          {action('Pop out', p.popout, { icon: 'expand', sync: true })}
          {action('Zen', p.zen)}
          {p.status && <p class="pv-file-status">{p.status}</p>}
          {p.issue && action('Issue on this line: ' + p.issue[0], p.issue[1], { retain: true })}
        </footer>
      </div>}
      {face === 'template' && TEMPLATES.map((template) => <button key={template.id} type="button" class="pv-file-template"
        onClick={() => sheet.handoff(() => p.template(template.id))}>
        {template.label}<small>{template.hint}</small>
      </button>)}
    </div>
  </dialog>;
}
