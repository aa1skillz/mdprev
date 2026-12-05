import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from './icons';
import { GROUPS, GROUP_NAMES } from './studio-tools';

export function useFormattingToolbar(view: string) {
  // thanh định dạng: nhóm nào không vừa bề rộng ô soạn thì chuyển vào nút ⋯ (tên truy cập giữ nguyên trong menu)
  const toolsRef = useRef<HTMLDivElement>(null);
  const toolW = useRef<number[]>([]);
  const [toolCut, setToolCut] = useState(GROUPS.length);
  const [toolMore, setToolMore] = useState<{ left: number; top: number } | null>(null);
  useEffect(() => {
    const el = toolsRef.current; if (!el) return;
    const grps = () => [...el.querySelectorAll<HTMLElement>(':scope > .pv-grp:not(.pv-right):not(.pv-more):not(.pv-fixed)')];
    const fit = () => {
      if (el.offsetParent === null) return; // ẩn (Read, Zen): chưa đo được
      const g = grps();
      if (g.length === GROUPS.length) toolW.current = g.map((x) => x.offsetWidth + parseFloat(getComputedStyle(x).marginRight)); // cả lề phải 22px giữa các nhóm: thiếu nó thì đo hụt và nút cuối (Link/Table) bị cắt ở ~800px
      const w = toolW.current; if (w.length !== GROUPS.length) return;
      const cs = getComputedStyle(el);
      const avail = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - (el.querySelector<HTMLElement>(':scope > .pv-right')?.offsetWidth ?? 0) - ((f) => (f ? f.offsetWidth + parseFloat(getComputedStyle(f).marginRight) : 0))(el.querySelector<HTMLElement>(':scope > .pv-fixed'));
      if (w.reduce((a, b) => a + b, 0) <= avail) { setToolCut(GROUPS.length); return; }
      let sum = 0, k = 0;
      while (k < w.length && sum + w[k]! <= avail - 44) { sum += w[k]!; k++; }
      setToolCut(Math.max(1, k));
    };
    fit();
    const ro = new ResizeObserver(fit); ro.observe(el);
    document.fonts?.ready.then(fit).catch(() => undefined);
    return () => ro.disconnect();
  }, [view]);
  useEffect(() => {
    if (!toolMore) return;
    const down = (ev: PointerEvent) => { if (!(ev.target as HTMLElement).closest('.pv-more')) setToolMore(null); };
    const esc = (ev: globalThis.KeyboardEvent) => { if (ev.code === 'Escape') { setToolMore(null); } };
    document.addEventListener('pointerdown', down); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', esc); };
  }, [toolMore]);

  return function renderFormattingToolbar(
    editing: boolean,
    canUndo: boolean,
    canRedo: boolean,
    stepHistory: (redo: boolean) => void,
    applyTool: (id: string) => void,
    findOpen: boolean,
    toggleFind: (opener: HTMLButtonElement) => void,
  ) {
    return (
      <div class="pv-tools" data-focus-hide role="toolbar" aria-label="Formatting" ref={toolsRef}>
        <span class="pv-grp pv-fixed" role="group" aria-label="History">
          <button type="button" class="pv-tool" title="Undo (Ctrl/⌘+Z)" aria-label="undo Undo (Ctrl/⌘+Z)" disabled={!editing || !canUndo} onClick={() => stepHistory(false)}><Icon n="undo" /></button>
          <button type="button" class="pv-tool" title="Redo (Ctrl/⌘+⇧+Z)" aria-label="redo Redo (Ctrl/⌘+⇧+Z)" disabled={!editing || !canRedo} onClick={() => stepHistory(true)}><Icon n="redo" /></button>
        </span>
        {GROUPS.map((g, gi) => gi >= toolCut ? null : (
          <span class="pv-grp" key={gi} role="group" aria-label={GROUP_NAMES[gi]}>
            {g.map((t) => (
              <button key={t.id} type="button" class={'pv-tool ' + (t.cls ?? '')} title={t.title} aria-label={`${t.label} ${t.title}`} disabled={!editing} onClick={() => applyTool(t.id)}>{t.icon ? <Icon n={t.icon} /> : t.label}</button>
            ))}
          </span>
        ))}
        {toolCut < GROUPS.length && (
          <span class="pv-grp pv-more">
            <button type="button" class="pv-tool" aria-haspopup="menu" aria-expanded={toolMore !== null} aria-label="More formatting tools" title="More formatting tools" disabled={!editing}
              onClick={(ev) => { const r = (ev.currentTarget as HTMLElement).getBoundingClientRect(); setToolMore(toolMore ? null : { left: Math.min(r.left, window.innerWidth - 220), top: r.bottom + 4 }); }}><Icon n="more" /></button>
            {toolMore && (
              <div class="pv-menu pv-more-menu" role="menu" style={matchMedia('(max-width: 899px)').matches ? undefined : `position:fixed;left:${toolMore.left}px;top:${toolMore.top}px;right:auto;min-width:200px`}>
                {GROUPS.slice(toolCut).flat().map((t) => (
                  <button key={t.id} type="button" role="menuitem" aria-label={`${t.label} ${t.title}`} onClick={() => { setToolMore(null); applyTool(t.id); }}>{t.title}<span>{t.icon ? <Icon n={t.icon} /> : t.label}</span></button>
                ))}
              </div>
            )}
          </span>
        )}
        <span class="pv-grp pv-right">
          <button type="button" class="pv-tool" title="Find and replace (Ctrl/⌘+F)" aria-label="find Find and replace (Ctrl/⌘+F)" aria-pressed={findOpen} disabled={!editing} onClick={(ev) => toggleFind(ev.currentTarget)}><Icon n="find" /></button>
        </span>
      </div>
    );
  };
}
