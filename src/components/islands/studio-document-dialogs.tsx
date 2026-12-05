// Gọi trực tiếp để giữ từng dialog ở vị trí sibling hiện có.
export function renderDocumentGuard(newAsk: 'new' | 'clear', onCancel: () => void, onConfirm: () => void) {
  return (
    <div class="pv-guard pv-urldlg" role="alertdialog" aria-label={newAsk === 'clear' ? 'Clear this document' : 'Start a new document'} data-focus-hide
      onKeyDown={(ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); onCancel(); } }}>
      <div class="pv-dlgh"><span class="pv-urllab">{newAsk === 'clear' ? 'Clear this document?' : 'Start a new document?'}</span><span class="pv-dlgsub">{newAsk === 'clear' ? 'All text is removed. Undo in the notice that follows brings it back.' : 'The current text stays open in its own tab.'}</span></div>
      <span class="pv-guard-act"><button type="button" ref={(el) => el?.focus()} onClick={onCancel}>Keep editing</button><button type="button" class="pv-guard-go" onClick={onConfirm}>{newAsk === 'clear' ? 'Clear document' : 'New document'}</button></span>
    </div>
  );
}

export function renderOpenUrlDialog(
  urlDlg: string, urlErr: string, onCancel: () => void, submitUrl: () => void, onInput: (value: string) => void,
) {
  return (
    <div class="pv-guard pv-urldlg" role="dialog" aria-label="Open from URL" data-focus-hide
      onKeyDown={(ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); onCancel(); } else if (ev.key === 'Enter' && !ev.isComposing && (ev.target as HTMLElement).tagName === 'INPUT') { ev.preventDefault(); submitUrl(); } }}>
      <div class="pv-dlgh"><label class="pv-urllab" for="pv-url-in">Open a Markdown file from a link</label><span class="pv-dlgsub">A GitHub file link or any address of a .md file.</span></div>
      <div class="pv-field">
        <input id="pv-url-in" class="pv-urlin" type="url" inputMode="url" autoFocus spellcheck={false} placeholder="github.com/owner/repo/blob/main/README.md" value={urlDlg}
          aria-invalid={urlErr ? 'true' : undefined} aria-describedby={urlErr ? 'pv-url-err' : undefined} onInput={(ev) => onInput((ev.target as HTMLInputElement).value)} />
        {urlErr && <span id="pv-url-err" class="pv-urlerr" role="alert">{urlErr}</span>}
      </div>
      <span class="pv-guard-act"><button type="button" onClick={onCancel}>Cancel</button><button type="button" class="pv-guard-go" onClick={submitUrl}>Open</button></span>
    </div>
  );
}

export function renderOpenSharedDialog(onCancel: () => void, onOpen: () => void) {
  return (
    <div class="pv-guard pv-urldlg" role="alertdialog" aria-label="Open shared document" data-focus-hide>
      <div class="pv-dlgh"><span class="pv-urllab">Open the shared document?</span><span class="pv-dlgsub">It opens in a new tab; your current text stays open. Images from other sites stay blocked until you allow them.</span></div>
      <span class="pv-guard-act"><button type="button" onClick={onCancel}>CANCEL</button><button type="button" class="pv-guard-go" onClick={onOpen} autoFocus>OPEN</button></span>
    </div>
  );
}

export function renderBlockedImagesNotice(blockedN: number, allowImages: () => void) {
  return (
    <div class="pv-ro pv-imgnote" role="status" data-focus-hide>
      <span>{blockedN} image{blockedN > 1 ? 's' : ''} from other sites blocked. Loading them shares your IP address.</span>
      <button type="button" onClick={allowImages}>LOAD IMAGES</button>
    </div>
  );
}

export function renderReplaceUndoNotice(undoBar: string, undoReplace: () => void, onDismiss: () => void) {
  return (
    <div class="pv-toast" role="status" data-focus-hide><span>{undoBar}.</span><button type="button" onClick={undoReplace}>Undo</button><button type="button" class="pv-toast-x" aria-label="Dismiss" onClick={onDismiss}>×</button></div>
  );
}
