import type { ComponentType } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { emit, on } from '../../lib/bus';
import { KEYS, readString } from '../../lib/storage';
import type { NotesApi, NotesCtx } from './ReadNotes';
import { layerRequests } from './studio-layers';

export function useReadNotes(load: () => Promise<typeof import('./ReadNotes')>, get: () => NotesCtx, activeId: string, view: string, zen: boolean, zr: boolean) {
  const ctx = useRef(get); ctx.current = get;
  const pending = useRef<Promise<NotesApi | undefined> | null>(null);
  const [NtL, setNtL] = useState<ComponentType | null>(null);
  const mounted = useRef(false);
  // Giữ phím h/n cuối trong lúc tải chunk, phát lại sau khi controller đã nghe bus.
  const key = useRef<{ a: unknown; t: number; finish: () => boolean } | null>(null);
  const notes = () => (pending.current ??= load().then((m) => {
    setNtL(() => m.NotesList);
    const api = m.mount(() => ctx.current());
    mounted.current = true;
    const k = key.current; key.current = null;
    if (k?.finish() && performance.now() - k.t < 3000) emit('key', k.a);
    return api;
  }).catch(() => {
    pending.current = null;
    key.current?.finish();
    key.current = null;
    return undefined;
  }));
  useEffect(() => on<{ type: string }>('key', (a) => {
    const selection = getSelection(), { read, out } = ctx.current();
    if (a.type === 'note' && pending.current && !mounted.current && read && selection && !selection.isCollapsed && out?.contains(selection.anchorNode)) {
      key.current = { a, t: performance.now(), finish: layerRequests.claim(() => { key.current = null; }) };
    }
  }), []);
  useEffect(() => {
    if (pending.current) void pending.current.then((a) => a?.sync());
    else if (readString(KEYS.mdNoted)?.includes(`"${activeId}"`)) void notes();
  }, [activeId, view, zen, zr]);
  useEffect(() => {
    const f = () => {
      const s = getSelection();
      if (s && !s.isCollapsed && ctx.current().out?.contains(s.anchorNode)) void notes();
    };
    document.addEventListener('selectionchange', f);
    return () => document.removeEventListener('selectionchange', f);
  }, []);
  return { NtL, notes };
}
