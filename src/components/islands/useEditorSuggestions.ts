import type { RefObject } from 'preact';
import { useMemo, type StateUpdater } from 'preact/hooks';
import { applySlash, filterSlash, slashAt, type SlashItem } from '../../lib/studio/slash';
import { applyCompletion, completionAt, completionItems, type CompAt, type CompItem } from '../../lib/studio/complete';
import { altFromName } from '../../lib/studio/assets';
import type { Edit } from '../../lib/studio/edit';
import type { Head } from '../../lib/studio/outline';

export type SlashPopup = { kind: 'slash' | CompAt['kind']; start: number; q: string; sel: number; at?: CompAt } | null;
type PopItem = { id: string; label: string; hint: string; s?: SlashItem; c?: CompItem };

interface EditorSuggestionsOptions {
  ta: RefObject<HTMLTextAreaElement | null>;
  slash: SlashPopup;
  slashRef: RefObject<SlashPopup>;
  setSlash: (state: StateUpdater<SlashPopup>) => void;
  heads: Head[];
  src: string;
  assetList: { id: string; name: string }[];
  commit: (edit: Edit) => void;
}

export function useEditorSuggestions({ ta, slash, slashRef, setSlash, heads, src, assetList, commit }: EditorSuggestionsOptions) {
  const slashItems = useMemo<PopItem[]>(() => {
    if (!slash) return [];
    if (slash.kind === 'slash') return filterSlash(slash.q).map((s) => ({ id: s.id, label: s.label, hint: s.hint, s }));
    return slash.at ? completionItems(slash.at, { heads, text: src, assets: assetList }).map((c) => ({ id: c.id, label: c.label, hint: c.hint, c })) : [];
  }, [slash?.kind, slash?.q, slash?.start, heads, assetList, slash?.kind === 'footnote' ? src : '']);
  const pickSlash = (it: PopItem | undefined) => {
    const t = ta.current, sl = slashRef.current; if (!t || !sl || !it) { setSlash(null); return; }
    setSlash(null);
    if (it.s) commit(applySlash(t.value, sl.start, t.selectionStart, it.s));
    else if (it.c && sl.at) commit(applyCompletion(t.value, { ...sl.at, start: sl.start }, t.selectionStart, it.c, altFromName));
  };
  /** Sau mỗi lần gõ: đang ở `/chữ` đầu dòng thì mở hoặc lọc menu, không thì đóng. */
  const syncSlash = () => {
    const t = ta.current; if (!t) return;
    const p = t.selectionStart, one = p === t.selectionEnd;
    const sl = one ? slashAt(t.value, p) : null;
    const cp = one && !sl ? completionAt(t.value, p) : null;
    const next = sl ? { kind: 'slash' as const, start: sl.start, q: sl.q } : cp ? { kind: cp.kind, start: cp.start, q: cp.q, at: cp } : null;
    setSlash((o) => (next ? { ...next, sel: o && o.kind === next.kind && o.start === next.start && o.q === next.q ? o.sel : 0 } : null));
  };

  const onSuggestionKeyDown = (ev: KeyboardEvent, mod: boolean) => {
    const sl = slashRef.current;
    if (sl) { // menu `/` đang mở: phím điều hướng thuộc về menu
      const n = slashItems.length;
      if (ev.key === 'Escape') { setSlash(null); if (n) { ev.preventDefault(); ev.stopPropagation(); return true; } } // menu trống thì Esc chạy như thường
      if (n && (ev.key === 'ArrowDown' || ev.key === 'ArrowUp')) { ev.preventDefault(); setSlash({ ...sl, sel: (sl.sel + (ev.key === 'ArrowDown' ? 1 : -1) + n) % n }); return true; }
      if (n && (ev.key === 'Enter' || ev.key === 'Tab') && !mod && !ev.shiftKey) { ev.preventDefault(); pickSlash(slashItems[Math.min(sl.sel, n - 1)]); return true; }
      if (['ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'].includes(ev.key)) setSlash(null); // con trỏ rời chỗ gõ: đóng gợi ý
    }
    return false;
  };
  return { slashItems, pickSlash, syncSlash, onSuggestionKeyDown };
}
