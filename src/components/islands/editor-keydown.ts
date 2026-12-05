import type { RefObject } from 'preact';
import { autoPair, backPair } from '../../lib/studio/autopair';
import { collapseMarker, indentLines, moveCell, smartEnter, tableEnter, wrapKey, type Edit } from '../../lib/studio/edit';
import { deleteLines, duplicateLines, moveLines, selectLines, selectNext } from '../../lib/studio/lineops';
import { BY_KEY } from './studio-tools';

interface EditorKeyDownOptions {
  onUndoKeyDown: (ev: KeyboardEvent) => void;
  onSuggestionKeyDown: (ev: KeyboardEvent, mod: boolean) => boolean;
  commit: (edit: Edit) => void;
  applyTool: (id: string) => void;
  revealSel: () => void;
  present: (here: boolean) => void;
  plainNext: RefObject<boolean>;
  pairOn: boolean;
  tabToKeys: boolean;
  tabLink: (backwards: boolean) => boolean;
}

export function createEditorKeyDown({
  onUndoKeyDown, onSuggestionKeyDown, commit, applyTool, revealSel, present, plainNext, pairOn, tabToKeys, tabLink,
}: EditorKeyDownOptions) {
  return (ev: KeyboardEvent) => {
    onUndoKeyDown(ev);
    if (ev.defaultPrevented || ev.isComposing || ev.keyCode === 229) return; // đang gõ tiếng Việt (IME)
    const t = ev.target as HTMLTextAreaElement;
    const mod = ev.metaKey || ev.ctrlKey;
    if (onSuggestionKeyDown(ev, mod)) return;
    if (ev.key === 'Escape') { t.blur(); return; }
    const s0 = t.selectionStart, e0 = t.selectionEnd;
    // thao tác dòng kiểu IDE
    if (ev.altKey && !mod && (ev.key === 'ArrowUp' || ev.key === 'ArrowDown')) {
      ev.preventDefault();
      const dir = ev.key === 'ArrowUp' ? -1 : 1;
      const r = ev.shiftKey ? duplicateLines(t.value, s0, e0, dir) : moveLines(t.value, s0, e0, dir);
      if (r) commit(r);
      return;
    }
    if (ev.altKey && !mod && !ev.shiftKey && ev.code === 'KeyP') { ev.preventDefault(); present(true); return; }
    if (mod && !ev.altKey) {
      const k = ev.key.toLowerCase();
      if (ev.shiftKey && k === 'k') { ev.preventDefault(); commit(deleteLines(t.value, s0, e0)); return; }
      if (!ev.shiftKey && k === 'l') { ev.preventDefault(); commit(selectLines(t.value, s0, e0)); return; }
      if (!ev.shiftKey && k === 'd') { ev.preventDefault(); const r = selectNext(t.value, s0, e0); if (r) { commit(r); revealSel(); } return; }
    }
    if (mod && ev.shiftKey && ev.key.toLowerCase() === 'v') { plainNext.current = true; setTimeout(() => { plainNext.current = false; }, 600); return; } // dán chữ thường: không chuyển HTML
    if (mod && !ev.shiftKey && !ev.altKey) {
      const id = BY_KEY[ev.key.toLowerCase()];
      if (id) { ev.preventDefault(); applyTool(id); return; }
    }
    if (mod || ev.altKey) return;
    const s = t.selectionStart, e = t.selectionEnd;
    if (ev.key === 'Enter' && !ev.shiftKey) {
      const r = tableEnter(t.value, s, e) ?? smartEnter(t.value, s, e);
      if (r) { ev.preventDefault(); commit(r); }
      return;
    }
    if (ev.key === 'Tab') {
      if (tabToKeys && tabLink(ev.shiftKey)) { ev.preventDefault(); return; }
      const dir = ev.shiftKey ? -1 : 1;
      const m = moveCell(t.value, s, dir);
      if (m) { ev.preventDefault(); commit(m); return; }
      const ind = indentLines(t.value, s, e, dir);
      if (ind) { ev.preventDefault(); commit(ind); return; }
      if (!tabToKeys && !ev.shiftKey) { ev.preventDefault(); commit({ text: t.value.slice(0, s) + '  ' + t.value.slice(e), start: s + 2, end: s + 2 }); }
      return;
    }
    if (ev.key === ' ') { const c = collapseMarker(t.value, s, e); if (c) { ev.preventDefault(); commit(c); return; } }
    if (ev.key === 'Backspace' && pairOn) { const r = backPair(t.value, s, e); if (r) { ev.preventDefault(); commit(r); } return; }
    if (ev.key.length === 1) {
      const r = wrapKey(t.value, s, e, ev.key) ?? (pairOn ? autoPair(t.value, s, e, ev.key) : null);
      if (r) { ev.preventDefault(); commit(r); }
    }
  };
}
