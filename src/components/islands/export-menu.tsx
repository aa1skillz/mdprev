import { Icon } from './icons';

const EXPORT_GROUPS = ['Download', 'Print to PDF', 'Copy and share'] as const;
/** Mục không khai báo nhóm rơi vào "Site". */
export type ExportItem = { group?: typeof EXPORT_GROUPS[number]; label: string; hint?: string; run: () => void };
type SetExportMenu = (menu: '' | 'export') => void;

function renderGroup(title: string, items: ExportItem[], setMenu: SetExportMenu, key?: string) {
  return items.length ? (
    <div key={key} class="pv-ex-sec">
      <div class="pv-ex-h" role="presentation">{title}</div>
      <div class="pv-ex-grid">
        {items.map((it) => (
          <button key={it.label} type="button" class="pv-ex-b" onClick={() => { setMenu(''); it.run(); }}>
            {it.label}{it.hint && <span>{it.hint}</span>}
          </button>
        ))}
      </div>
    </div>
  ) : null;
}

export function renderExportMenu(open: boolean, items: ExportItem[], setMenu: SetExportMenu, onOpen: () => void, sheet: boolean, mobile?: (opener: HTMLButtonElement) => void) {
  const label = mobile ? 'Output' : 'Export';
  return (
    <span class="pv-menuwrap pv-exportwrap">
      <button type="button" class="pv-btn pv-solid pv-hact" aria-haspopup="dialog" aria-expanded={open} aria-label={mobile ? 'Output and share' : label} title={label} onClick={(ev) => { if (mobile) mobile(ev.currentTarget); else { if (!open) onOpen(); setMenu(open ? '' : 'export'); } }}><Icon n="download" s={14} /><span class="lbl">{label}</span></button>
      {open && !mobile && (
        <div class="pv-menu pv-menu-exp" role="dialog" aria-label="Export" aria-modal={sheet || undefined}>
          {EXPORT_GROUPS.map((title) => renderGroup(title, items.filter((it) => it.group === title), setMenu, title))}
          {renderGroup('Site', items.filter((it) => !it.group), setMenu)}
        </div>
      )}
    </span>
  );
}
