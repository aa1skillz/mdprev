import type { ComponentType } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { filterHeadings, visibleOutlineItems, type Head } from '../../lib/studio/outline';

import type { InspectorPanelProps, InspectorTab } from './InspectorPanel';

type MoveSection = (from: number, before: number) => void;
type NudgeSection = (line: number, dir: 1 | -1, focusMovedHeading: (line: number) => void) => void;

export function useOutline(heads: Head[], active: string, panel: ComponentType<InspectorPanelProps> | null, open: boolean, tab: InspectorTab) {
  const [railQ, setRailQ] = useState('');
  const [railSel, setRailSel] = useState(0);
  const [olFold, setOlFold] = useState<Set<number>>(() => new Set());
  const [dragLine, setDragLine] = useState(0);
  const [dropLine, setDropLine] = useState(-1); // dòng đích, 0 = cuối tài liệu
  const railBox = useRef<HTMLElement>(null);
  const railInput = useRef<HTMLInputElement>(null);
  const focusOutline = useRef(false);
  const railFocus = useRef(0); // dòng nhận lại focus sau khi đổi thứ tự bằng phím
  const railItems = useMemo(() => filterHeadings(heads, railQ), [heads, railQ]);

  const focusFilter = () => {
    if (!railInput.current) return;
    focusOutline.current = false;
    railInput.current.focus();
  };
  const openFilter = (openTab: () => void) => {
    focusOutline.current = true;
    openTab();
    focusFilter();
  };
  useEffect(() => { if (focusOutline.current && tab === 'outline') focusFilter(); }, [panel, open, tab]);
  useEffect(() => { setRailSel(0); }, [railQ]);
  useEffect(() => { railBox.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' }); }, [active, open, railQ]);

  const restoreMovedFocus = () => {
    const ln = railFocus.current; if (!ln) return;
    const b = railBox.current?.querySelector<HTMLElement>(`[data-line="${ln}"]`);
    if (b) { railFocus.current = 0; b.focus(); }
  };
  const rememberMovedHeading = (line: number) => { railFocus.current = line; };
  const clearDrag = () => { setDragLine(0); setDropLine(-1); };
  const render = (
    editing: boolean, pickHead: (head: Head) => void, focusEditor: () => void, move: MoveSection, nudge: NudgeSection,
  ) => {
    const dropSection = (before: number) => {
      clearDrag();
      if (dragLine && dragLine !== before) move(dragLine, before);
    };
    // thu gọn nhánh (chỉ khi chưa lọc): chữ trong nút giữ nguyên, mũi tên là ::after theo data-fold; bấm vào mép phải nút hoặc ←/→ để thu/mở
    const shown = visibleOutlineItems(railItems, !railQ, olFold);
    const toggleFold = (line: number) => setOlFold((f) => { const n = new Set(f); if (n.has(line)) n.delete(line); else n.add(line); return n; });
    return (
      <nav class="pv-outline" aria-label="Outline" ref={railBox}>
        <input class="pv-railq" ref={railInput} value={railQ} placeholder="Jump to heading" aria-label="Filter headings" spellcheck={false}
          onInput={(ev) => setRailQ((ev.target as HTMLInputElement).value)}
          onKeyDown={(ev) => {
            if (ev.isComposing) return;
            if (ev.key === 'ArrowDown') { ev.preventDefault(); setRailSel((i) => Math.min(railItems.length - 1, i + 1)); }
            else if (ev.key === 'ArrowUp') { ev.preventDefault(); setRailSel((i) => Math.max(0, i - 1)); }
            else if (ev.key === 'Enter') { ev.preventDefault(); const h = railItems[railSel]; if (h) pickHead(h); }
            else if (ev.key === 'Escape') { ev.preventDefault(); setRailQ(''); focusEditor(); }
          }} />
        {railItems.length ? shown.map(({ h, i, expanded }) => (
          <button key={h.id} type="button" data-fold={expanded === undefined ? undefined : expanded ? 'open' : 'closed'} aria-expanded={expanded} class={'pv-ol' + (railQ && i === railSel ? ' sel' : '') + (dropLine === h.line && dragLine && dragLine !== h.line ? ' drop' : '') + (dragLine === h.line ? ' drag' : '')}
            style={`padding-left:${16 + (Math.min(h.level, 3) - 1) * 14}px`} aria-current={active === h.id ? 'true' : undefined} data-line={h.line}
            title={railQ ? undefined : 'Drag to move the section, or Alt+↑/↓'}
            draggable={!railQ && editing} onDragStart={(ev) => { setDragLine(h.line); ev.dataTransfer?.setData('text/plain', String(h.line)); if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move'; }}
            onDragOver={(ev) => { if (!dragLine) return; ev.preventDefault(); setDropLine(h.line); }}
            onDrop={(ev) => { ev.preventDefault(); dropSection(h.line); }} onDragEnd={clearDrag}
            onKeyDown={(ev) => {
              if (ev.altKey && !railQ && editing && (ev.key === 'ArrowUp' || ev.key === 'ArrowDown')) { ev.preventDefault(); nudge(h.line, ev.key === 'ArrowUp' ? -1 : 1, rememberMovedHeading); }
              else if (!ev.altKey && ((ev.key === 'ArrowLeft' && expanded === true) || (ev.key === 'ArrowRight' && expanded === false))) { ev.preventDefault(); toggleFold(h.line); }
            }}
            onClick={(ev) => { if (expanded !== undefined && ev.offsetX > (ev.currentTarget as HTMLElement).clientWidth - 28) { toggleFold(h.line); return; } pickHead(h); }}>
            {h.level > 1 && <span class="pv-dim">└ </span>}{h.text}
          </button>
        )) : <p class="pv-olempty">{heads.length ? 'No match' : 'No headings'}</p>}
        {dragLine > 0 && <div class={'pv-oldrop' + (dropLine === 0 ? ' drop' : '')} onDragOver={(ev) => { ev.preventDefault(); setDropLine(0); }} onDrop={(ev) => { ev.preventDefault(); dropSection(0); }}>Move to the end</div>}
      </nav>
    );
  };

  return { clearFilter: () => setRailQ(''), openFilter, restoreMovedFocus, render };
}
