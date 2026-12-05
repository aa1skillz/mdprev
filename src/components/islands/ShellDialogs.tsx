import { useLayoutEffect, useRef } from 'preact/hooks';
import { Icon } from './icons';

type Help = [string, string];
const HELP: Help[] = [
  ['⌘/Ctrl /', 'command palette, anywhere (a bare / works outside text)'], ['?', 'keyboard shortcuts'], ['d', 'light / dark'], ['esc', 'close dialog'],
];
/** Phím của editor, chia nhóm để dễ tìm. */
const STUDIO_GROUPS: [string, Help[]][] = [
  ['Write', [
    ['⌘/Ctrl B I K', 'bold, italic, link'], ['⌘/Ctrl F', 'find and replace'], ['⌘/Ctrl S', 'save'], ['⌘/Ctrl Z', 'undo'],
    ['/', 'insert a block (at the start of a line)'], ['alt ↑ ↓', 'move line, or section in the outline'], ['⇧ alt ↑ ↓', 'duplicate line'], ['⌘/Ctrl ⇧ K', 'delete line'],
    ['⌘/Ctrl L', 'select line'], ['⌘/Ctrl D', 'select word, then next match'], ['tab', 'indent list item, next table cell'], ['enter', 'continue a list or quote, new table row'],
    ['⌘/Ctrl K, >table', 'table: rows, columns, align, sort'], ['⌘/Ctrl click', 'follow link (#heading, URL, .md)'],
  ]],
  ['Navigate', [['⌘/Ctrl ⇧ O · o', 'jump to heading'], ['⌘/Ctrl \\', 'file panel (skill copy)'], ['⌘/Ctrl ⇧ \\', 'inspector'], ['h · n', 'highlight, note the text selected in read']]],
  ['Tabs', [
    ['alt N', 'new tab'], ['alt W', 'close tab'], ['alt ⇧ T', 'reopen closed tab'], ['alt 1–9', 'go to tab 1–9'], ['alt PgUp · PgDn', 'previous, next tab'],
  ]],
  ['Zen and present', [
    ['esc, then f', 'zen mode'], ['alt+v · v', 'zen: switch between write and read'],
    ['+ · -', 'larger, smaller text (read, zen read; = also works)'],
    ['esc, then s', 'present from the start (g grid, n notes, b blank, p presenter)'], ['alt+p', 'present from the current slide'],
  ]],
];
/** Chuỗi phím thành các ô <kbd>; dấu phẩy, "then" và dấu chấm giữa giữ là chữ thường. */
const keys = (k: string) => k.split(' ').map((t, i) => (t === ',' || t === 'then' || t === '·' || t.endsWith(',') ? <span key={i} class="hp-sep">{t}</span> : <kbd key={i}>{t}</kbd>));

export function KeyboardHelp({ studio, onClose }: { studio: boolean; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => { close.current?.focus({ preventScroll: true }); }, []);
  const row = (k: string, d: string) => <div class="hp-row" key={k + d}><span class="hp-k">{keys(k)}</span><span class="hp-d">{d}</span></div>;
  return (
    <div data-noprint class="hp-scrim" onClick={onClose}>
      <div class="hp" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Keyboard shortcuts">
        <div class="hp-head"><h2>Keyboard shortcuts</h2><button ref={close} type="button" class="hp-x" aria-label="Close" title="Close (esc)" onClick={onClose}><Icon n="x" s={16} /></button></div>
        <div class="hp-body">
          <section><h3>General</h3>{HELP.map(([k, d]) => row(k, d))}</section>
          {studio && <section><h3>Change marks</h3><div class="hp-row"><span class="hp-k"><i class="hp-bar hp-add" /></span><span class="hp-d">added since the last save</span></div><div class="hp-row"><span class="hp-k"><i class="hp-bar hp-chg" /></span><span class="hp-d">changed since the last save</span></div><div class="hp-row"><span class="hp-k"><i class="hp-bar hp-warn" /></span><span class="hp-d">a line with an issue (dashed underline); see Checks</span></div></section>}
          {studio && STUDIO_GROUPS.map(([g, items]) => <section key={g}><h3>{g}</h3>{items.map(([k, d]) => row(k, d))}</section>)}
        </div>
      </div>
    </div>
  );
}

export function ManualCopy({ text, onClose }: { text: string; onClose: () => void }) {
  const fbRef = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => { fbRef.current?.focus(); fbRef.current?.select(); }, [text]);
  return (
    <div data-noprint onClick={onClose} style="position:fixed;inset:0;z-index:80;background:var(--scrim);display:flex;align-items:center;justify-content:center;padding:20px">
      <div class="hp-copy" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Copy manually" style="width:100%;max-width:720px;background:var(--bg);border:1px solid var(--ink);padding:20px;font-family:'JetBrains Mono',monospace">
        <p style="margin:0 0 12px;font-size:12px;letter-spacing:0.06em;color:var(--sub)">THE BROWSER BLOCKED COPYING · PRESS CTRL/⌘ + C</p>
        <textarea ref={fbRef} readOnly value={text} style="width:100%;height:260px;box-sizing:border-box;background:var(--code-bg);color:var(--code-fg);border:0;padding:14px;font:inherit;font-size:13px;line-height:1.6;resize:vertical" />
        <div style="margin-top:14px"><button type="button" onClick={onClose} style="font:inherit;font-size:12px;letter-spacing:0.04em;padding:8px 14px;border:1px solid var(--ink);background:transparent;color:var(--ink);cursor:pointer">CLOSE</button></div>
      </div>
    </div>
  );
}
