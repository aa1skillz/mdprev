import type { RefObject } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import type { LineEl } from '../../lib/studio/sync';
import { PAD } from './useEditorOverlays';

interface ScrollSyncOptions {
  ta: RefObject<HTMLTextAreaElement | null>;
  out: RefObject<HTMLDivElement | null>;
  view: 'src' | 'split' | 'pv';
  syncOn: boolean;
  index: RefObject<LineEl[]>;
  skipUntil: RefObject<number>;
  lineAtY: (y: number) => number;
  yOfLine: (line: number) => number;
}

const relTop = (el: HTMLElement, o: HTMLElement) => el.getBoundingClientRect().top - o.getBoundingClientRect().top + o.scrollTop;

export function useScrollSync({ ta, out, view, syncOn, index, skipUntil, lineAtY, yOfLine }: ScrollSyncOptions) {
  const drive = useRef({ by: '' as '' | 'ed' | 'pv', t: 0 });

  /** Editor cuộn thì kéo bản xem theo: tìm khối ở dòng đầu đang thấy, nội suy tới khối kế tiếp. */
  const editorToPreview = () => {
    const t = ta.current, o = out.current; if (!t || !o || view !== 'split' || !syncOn) return;
    const now = performance.now();
    if (now < skipUntil.current || (drive.current.by === 'pv' && now - drive.current.t < 150)) return;
    const idx = index.current; if (!idx.length) return;
    const top = lineAtY(t.scrollTop);
    let a = -1;
    for (let i = 0; i < idx.length; i++) { if (idx[i]!.line <= top) a = i; else break; }
    drive.current = { by: 'ed', t: now };
    if (a < 0) { o.scrollTop = 0; return; }
    const A = idx[a]!;
    const B = idx.slice(a + 1).find((x) => x.line > A.line);
    const ta0 = relTop(A.el, o);
    const tb = B ? relTop(B.el, o) : ta0 + A.el.offsetHeight;
    const frac = B ? Math.min(1, Math.max(0, (top - A.line) / (B.line - A.line))) : 0;
    o.scrollTop = ta0 + frac * (tb - ta0) - 16;
  };
  /** Bản xem cuộn tay thì kéo editor theo (chiều ngược lại), có chốt để hai bên không kéo nhau vòng tròn. */
  const previewToEditor = () => {
    const t = ta.current, o = out.current; if (!t || !o || view !== 'split' || !syncOn) return;
    const now = performance.now();
    if (now < skipUntil.current || (drive.current.by === 'ed' && now - drive.current.t < 150)) return;
    const idx = index.current; if (!idx.length) return;
    const probe = o.scrollTop + 16;
    let lo = 0, hi = idx.length - 1, a = -1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (relTop(idx[mid]!.el, o) <= probe) { a = mid; lo = mid + 1; } else hi = mid - 1; }
    drive.current = { by: 'pv', t: now };
    if (a < 0) { t.scrollTop = 0; return; }
    const A = idx[a]!;
    const B = idx.slice(a + 1).find((x) => x.line > A.line);
    const ta0 = relTop(A.el, o);
    const tb = B ? relTop(B.el, o) : ta0 + A.el.offsetHeight;
    const frac = B && tb > ta0 ? Math.min(1, Math.max(0, (probe - ta0) / (tb - ta0))) : 0;
    const line = A.line + (B ? frac * (B.line - A.line) : 0);
    t.scrollTop = Math.max(0, yOfLine(line) - PAD);
  };
  useEffect(() => { if (syncOn && view === 'split') editorToPreview(); }, [syncOn]);
  return { editorToPreview, previewToEditor };
}
