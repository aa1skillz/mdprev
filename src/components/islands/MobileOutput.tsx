import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { FsHandle } from './studio-file-io';
import type { ExportItem } from './export-menu';
import { Icon } from './icons';
import { usePhoneSheet } from './usePhoneSheet';
import '../../styles/mobile-output.css';

interface Props {
  items: ExportItem[];
  name: string;
  status: string;
  noted: boolean;
  handle: FsHandle | null;
  save?: (() => Promise<void>) | undefined;
  opener: HTMLElement | null;
  onClose: () => void;
}

export default function MobileOutput({ items, name, status, noted, handle, save, opener, onClose }: Props) {
  const [writable, setWritable] = useState<FsHandle | null>(null);
  useLayoutEffect(() => {
    if (!handle?.queryPermission || !save) return;
    let live = true;
    void Promise.resolve().then(() => handle.queryPermission!({ mode: 'readwrite' })).then((permission) => {
      if (live) setWritable(permission === 'granted' ? handle : null);
    }).catch(() => { if (live) setWritable(null); });
    return () => { live = false; };
  }, [handle, !!save]);
  const saveToFile = writable === handle ? save : undefined;
  const [more, setMore] = useState(false);
  const box = useRef<HTMLDialogElement>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const sheet = usePhoneSheet(box, 'output', onClose, opener, () => {
    if (!more) return false;
    setMore(false);
    requestAnimationFrame(() => moreButton.current?.focus());
    return true;
  });
  useLayoutEffect(() => {
    box.current?.scrollTo(0, 0);
    if (more) box.current?.querySelector('h2')?.focus();
  }, [more]);
  const button = (item: ExportItem | undefined, label = item?.label, hint = item?.hint) => item &&
    <button type="button" key={item.label} onClick={() => {
      if (item.label === 'Share with password…' || item.label === 'Static site (.zip)') {
        history.replaceState({ ...history.state, mdprevSheet: 'output-action' }, '');
      }
      sheet.close();
      item.run();
    }}>
      {label}{hint && <small>{hint}</small>}
    </button>;
  const command = (label: string, text?: string, hint?: string) => button(items.find((item) => item.label === label), text, hint);
  const markdown = 'Download Markdown (.md)', word = 'Word (.docx)';
  const site = items.find((item) => !item.group);

  return <dialog class="pv-output-sheet" aria-modal="true" aria-labelledby="phone-output-title" ref={box}
    {...sheet.attrs} onClick={(ev) => { if (ev.target === ev.currentTarget) sheet.close(); }}>
    <header>
      {more && <button type="button" onClick={() => { setMore(false); requestAnimationFrame(() => moreButton.current?.focus()); }} aria-label="Back" title="Back to Output"><Icon n="back" s={20} /></button>}
      <h2 id="phone-output-title" tabIndex={-1}>{more ? 'More formats' : 'Output'}</h2>
      <button type="button" onClick={sheet.close} aria-label="Close" title="Close Output"><Icon n="x" s={20} /></button>
    </header>
    <div class="pv-output-body">
      <strong class="pv-output-name">{name}</strong>
      {more ? <>
        {items.filter((item) => item.group === 'Download' && item.label !== markdown && item.label !== word).map((item) => button(item))}
        {command('PDF with contents')}
        {command('Slides PDF')}
        {site && button(site, site.label === 'Static site (.zip)' ? 'Static site ZIP' : 'Open a vault for ZIP…', 'Creates a local archive only')}
      </> : <>
        <p data-error={status === 'Not saved' || status === 'File write failed' || undefined}>{status !== 'In this browser only' && status !== 'File write failed' && status + '. '}{status === 'Not saved' ? 'Browser storage is full or blocked. Download a copy to keep your changes.' :
          status === 'File write failed' ? 'Couldn’t write to the original file. Download a copy to keep your changes.' :
          saveToFile ? 'Use Save to file to write to the original file. Downloads are separate copies.' :
          status === 'In this browser only' ? 'Edits are kept in this browser. Download to keep a copy in a file.' :
            'Edits are kept in this browser. Download a copy to keep your changes in a separate file.'}
          {noted && ' Notes stay in this browser.'}</p>
        {saveToFile && <button type="button" onClick={() => { sheet.close(); void saveToFile(); }}>Save to file</button>}
        <section aria-labelledby="phone-download"><h3 id="phone-download">Download a copy</h3>
          {command(markdown, 'Markdown', '.md · exact source')}
          {command(word, 'Word', '.docx')}
        </section>
        {command('PDF (print)', 'Print / Save PDF…', 'Opens print dialog')}
        <button type="button" ref={moreButton} onClick={() => setMore(true)}>More formats…<small>HTML · EPUB · LaTeX</small></button>
        <section aria-labelledby="phone-share"><h3 id="phone-share">Copy / share</h3>
          {command('Copy Markdown')}
          {command('Copy HTML')}
          {command('Copy rich text', 'Copy formatted text')}
          {command('Copy share link', 'Share link')}
          {command('Share with password…', 'Share with password…', 'Soft expiry. Send the password separately.')}
          {button(site, 'Publish vault…', 'Creates a local ZIP only')}
        </section>
      </>}
    </div>
  </dialog>;
}
