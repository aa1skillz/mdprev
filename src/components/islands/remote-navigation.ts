import type { RefObject } from 'preact';
import { decodeFragment } from '../../lib/studio/fragment';
import { fileNameFromUrl } from '../../lib/studio/source';

interface RemoteNavigationOptions {
  baseRef: RefObject<string | null>;
  doc: RefObject<HTMLElement | null>;
  pendingHash: RefObject<string>;
  loadingUrl: RefObject<boolean>;
  nav: RefObject<{ stack: string[]; i: number }>;
  dirty: boolean;
  jump: (el: HTMLElement) => void;
  say: (message: string) => void;
  load: (text: string, message: string, opts: { name: string; base: string; reason: 'remote'; snapshot: false; inPlace?: true }) => void;
  setNavTick: (update: (tick: number) => number) => void;
}

export function createRemoteNavigation({ baseRef, doc, pendingHash, loadingUrl, nav, dirty, jump, say, load, setNavTick }: RemoteNavigationOptions) {
  /** Mở tài liệu Markdown từ URL raw (có thể kèm #anchor). `push` ghi vào ngăn xếp back/forward. */
  const openRemote = async (target: string, opts: { push: boolean; idx?: number; inPlace?: boolean }) => {
    if (loadingUrl.current) return;
    const at = target.indexOf('#');
    const rawUrl = at < 0 ? target : target.slice(0, at);
    const hash = at < 0 ? '' : decodeFragment(target.slice(at + 1));
    if (rawUrl === baseRef.current && hash) { pendingHash.current = ''; const el = doc.current?.querySelector<HTMLElement>('#' + CSS.escape(hash)); if (el) jump(el); return; }
    if (opts.inPlace && dirty && !confirm('Replace the current document? Unsaved changes go to Restore previous.')) return;
    loadingUrl.current = true;
    say('LOADING…');
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 15000);
      const res = await fetch(rawUrl, { signal: ctl.signal, credentials: 'omit' }).finally(() => clearTimeout(timer));
      if (!res.ok) throw new Error(String(res.status));
      const text = await res.text();
      if (text.length > 2_000_000) throw new Error('too large');
      if (opts.push) {
        const n = nav.current;
        if (n.stack.length === 0 && baseRef.current) { n.stack = [baseRef.current]; n.i = 0; }
        n.stack = n.stack.slice(0, n.i + 1).concat(target); n.i = n.stack.length - 1;
      }
      if (opts.idx !== undefined) nav.current.i = opts.idx;
      pendingHash.current = hash;
      load(text, 'OPENED ' + fileNameFromUrl(rawUrl), { name: fileNameFromUrl(rawUrl), base: rawUrl, reason: 'remote', snapshot: false, ...(opts.inPlace ? { inPlace: true } : {}) });
      setNavTick((t) => t + 1);
    } catch {
      say('COULD NOT LOAD ' + fileNameFromUrl(rawUrl));
    } finally { loadingUrl.current = false; }
  };
  const goHistory = (d: -1 | 1) => {
    const n = nav.current, j = n.i + d;
    if (j < 0 || j >= n.stack.length) return;
    void openRemote(n.stack[j]!, { push: false, idx: j, inPlace: true });
  };
  return { openRemote, goHistory };
}
