import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { docTitle } from '../../lib/studio/display-text';
import { listSnapshots, type Snap } from '../../lib/studio/history';
import { recentAge, recentDocuments } from '../../lib/studio/recent';
import type { TabsState } from '../../lib/studio/tabs';
import { Icon } from './icons';
import { backFromSheet, layerNavigation, showNativeLayer } from './studio-layers';

interface Props {
  request: number;
  invoker: HTMLElement | null;
  compact: boolean;
  status: string;
  tabs: TabsState;
  items: { id: string; full: string }[];
  text: string;
  name: string;
  readOnly: boolean;
  workspace: boolean;
  toast: { message: string; multiple?: boolean } | null;
  notice: string;
  onNew: () => void;
  onOpen?: (() => void) | undefined;
  onSwitch: (id: string, ready: () => void) => void;
  onRename: (id: string, label: string) => void;
  onDuplicate: (id: string) => void;
  onCloseTab: (id: string) => void;
  onCloseOthers: (id: string) => void;
  onCloseRight: (id: string) => void;
  onReopen: (id?: string) => void;
  onRecent: (snap: Snap, title: string) => void;
  onDismissToast: () => void;
  tools: (run: (action: () => void) => void) => ComponentChildren;
}

const atDocuments = () => history.state?.mdprevDocuments === location.href;

/** The native modal keeps the editor tree mounted and makes the rest of the page inert. */
export default function MobileDocuments(p: Props) {
  const box = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const [row, setRow] = useState('');
  const [rename, setRename] = useState('');
  const [snapshots, setSnapshots] = useState<Snap[]>([]);
  const rowOpener = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const useEntry = () => { if (!atDocuments()) history.pushState({ ...history.state, mdprevDocuments: location.href }, ''); };
  const show = () => {
    if (!box.current || box.current.open) return;
    opener.current = p.invoker ?? document.querySelector('.pv-documents-go');
    showNativeLayer(box.current);
    setOpen(true);
  };
  const resetRow = () => {
    setRow(''); setRename('');
    requestAnimationFrame(() => {
      if (!box.current?.open) return;
      if (rowOpener.current?.isConnected) rowOpener.current.focus();
      else box.current?.querySelector<HTMLButtonElement>('.mds-back')?.focus();
    });
  };
  const collapseLayer = () => {
    if (row || rename) { resetRow(); return true; }
    const layer = box.current?.querySelector<HTMLDetailsElement>('details[open]');
    if (!layer) return false;
    layer.open = false;
    layer.querySelector('summary')?.focus();
    return true;
  };
  const hide = (restore = true) => {
    if (!box.current?.open) return;
    box.current.close();
    setOpen(false); setFilter(''); setRow(''); setRename('');
    if (restore) opener.current?.focus({ preventScroll: true });
  };
  const exit = () => { hide(); if (atDocuments()) backFromSheet(); };
  const run = (action: () => void) => { exit(); action(); };

  useLayoutEffect(() => {
    if (!p.compact) { exit(); return; }
    if (atDocuments()) show();
  }, [p.request, p.compact]);
  useLayoutEffect(() => { if (open) box.current?.querySelector<HTMLButtonElement>('.mds-back')?.focus(); }, [open]);
  // Back can arrive before passive effects after a row action opens.
  useLayoutEffect(() => {
    const dialog = box.current;
    const navigate = () => hide(false);
    dialog?.addEventListener(layerNavigation, navigate);
    const pop = () => {
      if (atDocuments() && p.compact) show();
      else if (p.compact && box.current?.open && collapseLayer()) useEntry();
      else hide();
    };
    window.addEventListener('popstate', pop);
    return () => {
      dialog?.removeEventListener(layerNavigation, navigate);
      window.removeEventListener('popstate', pop);
    };
  }, [p.compact, p.invoker, row, rename]);
  useEffect(() => {
    if (!open || p.workspace) return;
    let live = true;
    void listSnapshots().then((result) => { if (live && result) setSnapshots(result); });
    return () => { live = false; };
  }, [open, p.workspace, p.tabs.activeId]);

  const q = filter.trim().toLocaleLowerCase();
  const matches = (...values: string[]) => values.some((value) => value.toLocaleLowerCase().includes(q));
  const rows = (closed: boolean) => (closed ? p.tabs.closed : p.tabs.tabs).flatMap((t) => {
    const active = t.id === p.tabs.activeId;
    const name = p.items.find((item) => item.id === t.id)?.full || t.name || 'Untitled.md';
    const source = active ? p.text : t.text;
    const title = source ? docTitle(source) : '';
    if (!matches(name, title)) return [];
    const info = <>
      <span class="mds-name-line"><strong title={name}>{name}</strong>{active && <span class="mds-current">Current</span>}</span>
      <small>{[closed ? title.slice(0, 80) : title, source !== null && `Edited ${recentAge(t.updatedAt, Date.now())}`].filter(Boolean).join(' · ')}</small>
    </>;
    return [<li key={t.id} class="mds-row" data-active={active || undefined}>
      {closed ? <div class="mds-name">{info}</div> :
        <button class="mds-name" type="button" aria-current={active || undefined} onClick={() => p.onSwitch(t.id, exit)}>{info}</button>}
      {closed ? <button type="button" disabled={p.readOnly} onClick={() => p.onReopen(t.id)}>Reopen</button> :
        <button type="button" class="mds-more" aria-label={`Actions for ${name}`} title={`Actions for ${name}`} aria-expanded={row === t.id} disabled={p.readOnly}
          onClick={(ev) => { rowOpener.current = ev.currentTarget; setRow(row === t.id ? '' : t.id); setRename(''); }}><Icon n="dots" /></button>}
      {row === t.id && (rename === t.id ?
        <form class="mds-row-actions" onSubmit={(ev) => {
          ev.preventDefault();
          p.onRename(t.id, String(new FormData(ev.currentTarget).get('name') ?? ''));
          resetRow();
        }}>
          <input name="name" aria-label="Document name" required maxLength={120} defaultValue={name} ref={(el) => { el?.focus(); el?.select(); }} />
          <button>Rename</button><button type="button" onClick={resetRow}>Cancel</button>
        </form> :
        <div class="mds-row-actions" aria-label={`Actions for ${name}`} role="group">
          <button type="button" onClick={() => setRename(t.id)}>Rename</button>
          <button type="button" onClick={() => { p.onDuplicate(t.id); resetRow(); }}>Duplicate</button>
          <button type="button" onClick={() => { p.onCloseTab(t.id); resetRow(); }}>Close</button>
          {p.tabs.tabs.length > 1 && <button type="button" onClick={() => { p.onCloseOthers(t.id); resetRow(); }}>Close others</button>}
          {p.tabs.tabs.at(-1)?.id !== t.id && <button type="button" onClick={() => { p.onCloseRight(t.id); resetRow(); }}>Close tabs to the right</button>}
        </div>)}
    </li>];
  });
  const list = (title: string, items: ComponentChildren[]) => items.length > 0 &&
    <section><h3>{title}</h3><ul>{items}</ul></section>;
  const opened = open && !p.workspace ? rows(false) : [];
  const closed = open && !p.workspace ? rows(true) : [];
  const liveTexts = new Set(open ? [...p.tabs.tabs, ...p.tabs.closed].map((tab) => tab.text) : []);
  const recent = open && !p.workspace
    ? recentDocuments(snapshots.filter((snap) => !liveTexts.has(snap.text)), p.text, p.name).filter(({ title }) => matches(title))
    : [];
  const cancel = (ev: Event) => { ev.preventDefault(); if (!collapseLayer()) exit(); };

  return <dialog class="mds" ref={box} aria-labelledby="mds-title" aria-modal={open || undefined} role={open ? 'dialog' : undefined}
    onKeyDown={(ev) => {
      ev.stopPropagation();
      if (ev.key === 'Escape') { cancel(ev); return; }
      if (ev.key !== 'Tab') return;
      const controls = [...ev.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input, a[href], summary')].filter((el) =>
        el.offsetWidth && (!el.closest('details:not([open])') || el.matches('details:not([open]) > summary')));
      const first = controls[0], last = controls.at(-1);
      if (ev.shiftKey ? document.activeElement === first : document.activeElement === last) {
        ev.preventDefault();
        (ev.shiftKey ? last : first)?.focus();
      }
    }}
    onCancel={cancel}>
    {open && <>
      <div class="mds-top">
        <button type="button" class="mds-back" aria-label="Back to document" onClick={exit}><Icon n="chevl" s={20} /></button>
        <h2 id="mds-title">Documents</h2>
        {p.onOpen && <button type="button" class="mds-head-action" aria-label="Open file…" disabled={p.readOnly}
          onClick={() => run(p.onOpen!)}><Icon n="folder" s={20} /></button>}
        <button type="button" class="mds-head-action" aria-label="New" disabled={p.readOnly}
          onClick={() => run(p.onNew)}><Icon n="fplus" s={20} /></button>
      </div>
      <div class="mds-body">
        <p class="mds-status">{p.status}</p>
        {!p.workspace && <>
          <label class="mds-filter">
            <Icon n="phoneFind" s={18} />
            <input type="search" aria-label="Filter documents" placeholder="Filter documents" value={filter}
              onInput={(ev) => { setFilter(ev.currentTarget.value); setRow(''); setRename(''); }} />
          </label>
          {q && !opened.length && !closed.length && !recent.length && <p role="status">No matching documents.</p>}
          {list('Open documents', opened)}
        </>}
        {list('Recent', recent.map(({ snap, title }) => <li key={snap.id}>
          <button type="button" class="mds-name" disabled={p.readOnly} onClick={() => run(() => p.onRecent(snap, title))}>
            <strong>{title}</strong><small>{recentAge(snap.t, Date.now())}</small>
          </button>
        </li>))}
        {list('Recently closed', closed)}
        <section class="mds-tools"><h3>Tools</h3>{p.tools(run)}</section>
      </div>
      {!p.toast && p.notice && <div class="mds-toast" role="status">{p.notice}</div>}
      {p.toast && <div class="mds-toast" role="status">{p.toast.message}. <button type="button" disabled={p.readOnly} onClick={() => p.onReopen()}>{p.toast.multiple ? 'Reopen last tab' : 'Undo'}</button>
        <button type="button" aria-label="Dismiss" onClick={p.onDismissToast}>×</button></div>}
    </>}
  </dialog>;
}
