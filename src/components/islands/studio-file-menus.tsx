import type { VNode } from 'preact';
import { Icon } from './icons';

export function renderFiles(
  inWorkspace: boolean,
  wsOpen: boolean,
  toggleFiles: () => void,
  newDoc: () => void,
  toggleOpen: () => void,
  openMenu: VNode | null,
) {
  return (
    <>
      {inWorkspace && <button type="button" class="appbar-btn appbar-ic pv-files-btn" aria-label="Files" aria-pressed={wsOpen} title="Files of this copy (⌘\)" onClick={toggleFiles}><Icon n="panelL" /></button>}
      <button type="button" class="appbar-btn appbar-act" aria-label="New document" title={inWorkspace ? 'New file in this copy' : 'New document'} onClick={newDoc}><Icon n="fplus" /><span class="lbl">New</span></button>
      <span class="pv-menuwrap pv-openwrap">
        <button type="button" class="appbar-btn appbar-act" aria-haspopup="dialog" aria-expanded={!!openMenu} aria-label="Open menu" title="Open a file, a link or a skill" onClick={toggleOpen}><Icon n="folder" /><span class="lbl">Open</span><Icon n="chev" s={14} /></button>
        {openMenu}
      </span>
    </>
  );
}
