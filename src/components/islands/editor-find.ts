import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { runInWorker } from '../../lib/regex/regex-client';
import { findAll, locate, type Match } from '../../lib/studio/find';

interface EditorSearch {
  open: boolean;
  q: string;
  regex: boolean;
  cs: boolean;
  idx: number;
}

export function useEditorFind(src: string, { open, q, regex, cs, idx }: EditorSearch, runRegex: typeof runInWorker) {
  // Tìm chữ thường chạy ngay; regex chạy trong worker có hạn chót (một mẫu như (a+)+$ không được làm đứng tab cùng tài liệu đang mở)
  const lit = useMemo(() => (open && !regex ? findAll(src, q, { regex: false, caseSensitive: cs }) : null), [open, regex, q, cs, src]);
  const [rf, setRf] = useState<{ src: string; q: string; cs: boolean; matches: Match[]; error?: string; timedOut?: boolean } | null>(null);
  const rfSeq = useRef(0);
  useEffect(() => {
    if (!open || !regex || !q) return;
    const my = ++rfSeq.current;
    const id = setTimeout(() => {
      void runRegex(q, 'gm' + (cs ? '' : 'i'), src, '').then((o) => {
        if (my !== rfSeq.current) return;
        const base = { src, q, cs };
        if (o.timedOut) setRf({ ...base, matches: [], timedOut: true });
        else setRf({ ...base, matches: o.res.matches.filter((m) => m.end > m.index).map((m) => ({ index: m.index, length: m.end - m.index, groups: m.groups.map((g) => g ?? '') })), ...(o.res.error ? { error: o.res.error } : {}) });
      });
    }, 150);
    return () => clearTimeout(id);
  }, [open, regex, q, cs, src]);
  const rfFresh = rf !== null && rf.src === src && rf.q === q && rf.cs === cs;
  const found: { matches: Match[]; error?: string | undefined; timedOut?: boolean | undefined; pending?: boolean } = !open ? { matches: [] }
    : regex ? (!q ? { matches: [] } : rfFresh ? { matches: rf.matches, error: rf.error, timedOut: rf.timedOut } : { matches: [], pending: true })
      : lit ?? { matches: [] };
  const fIdx = found.matches.length ? Math.min(idx, found.matches.length - 1) : 0;
  return { found, fIdx };
}

function textPoint(lines: NodeListOf<Element>, starts: number[], offset: number): [Node, number] {
  const { line, col } = locate(starts, offset);
  const el = lines[line]!;
  let remaining = col;
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const length = (node as Text).data.length;
    if (remaining <= length) return [node, remaining];
    remaining -= length;
  }
  return [el, el.childNodes.length];
}

/** Tạo một Range bám các nút văn bản hiện có trong lớp tô cú pháp. */
export function findHighlightRange(lines: NodeListOf<Element>, starts: number[], match: Match): Range {
  const [startNode, startOffset] = textPoint(lines, starts, match.index);
  const [endNode, endOffset] = textPoint(lines, starts, match.index + match.length);
  const range = new Range();
  range.setStart(startNode, startOffset);
  range.setEnd(endNode, endOffset);
  return range;
}
