import type { Ref } from 'preact';
import { Icon } from './icons';

interface Props {
  name?: string;
  sample?: boolean;
  saved?: boolean;
  editAction?: boolean;
  dark?: boolean;
  fileOpen?: boolean;
  fileButton?: Ref<HTMLButtonElement>;
  warmFile?: () => void;
  onFile?: () => void;
  onDocuments?: (button: HTMLButtonElement) => void;
  onMode?: () => void;
  onFind?: (button: HTMLButtonElement) => void;
  onTheme?: () => void;
  onZen?: () => void;
  onPresent?: ((button: HTMLButtonElement) => void) | undefined;
}

export function PhoneHeader(p: Props) {
  const name = p.name ?? 'untitled.md';
  return <div class="pv-compact" data-phone-static={p.onFile ? undefined : '1'}>
    <button type="button" class="pv-documents-go pv-compact-title" data-phone-action="documents"
      aria-label={`Documents, ${name}, ${p.saved ? 'saved' : 'not saved'}`} aria-haspopup="dialog" onClick={(ev) => p.onDocuments?.(ev.currentTarget)}>
      <svg class="pv-compact-mark" width="24" height="24" aria-hidden="true" fill="currentColor">
        <use href="#phone-brand-mark" />
      </svg>
      <i class="pv-save-dot" data-unsaved={p.saved ? undefined : ''} aria-hidden="true" />
    </button>
    {p.sample ? <span class="pv-compact-sample">Sample</span> : p.onPresent &&
      <button type="button" class="pv-phone-present" aria-label="Present" onClick={(ev) => p.onPresent?.(ev.currentTarget)}>
        <Icon n="play" s={16} /><span>Present</span>
      </button>}
    <span role="group" aria-label="View mode">
      <button type="button" class="pv-mobile-mode" data-phone-action="mode" aria-label={p.editAction ? 'Edit' : 'Read'} onClick={p.onMode}>
        <Icon n={p.editAction ? 'pen' : 'book'} s={20} />
      </button>
    </span>
    <button type="button" data-phone-action="find" aria-label="Find" onClick={(ev) => p.onFind?.(ev.currentTarget)}>
      <Icon n="phoneFind" s={20} />
    </button>
    <button type="button" class="pv-phone-theme" data-phone-action="theme" disabled={!p.onTheme} aria-label={p.dark ? 'Switch to light theme' : 'Switch to dark theme'} onClick={p.onTheme}>
      <Icon n="moon" s={20} cls="ic-moon" /><Icon n="sun" s={20} cls="ic-sun" />
    </button>
    <button type="button" data-phone-action="zen" aria-label="Zen mode" onClick={p.onZen}><Icon n="zen" s={20} /></button>
    <button type="button" class="pv-phone-file-go" data-phone-action="file" ref={p.fileButton ?? null} aria-label="File and view" aria-haspopup="dialog"
      aria-expanded={!!p.fileOpen} onPointerDown={p.warmFile} onFocus={p.warmFile} onClick={p.onFile}><Icon n="grid" s={20} /></button>
  </div>;
}
