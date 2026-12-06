import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { RefObject } from 'preact';
import type { NavMode } from '../../lib/prefs';
import type { Head } from '../../lib/studio/outline';
import type { Row } from '../../lib/studio/reading';
import { nextSection, previousSection, sectionAt } from '../../lib/studio/section-nav';
import { layerRequests, restoreSectionFocus, watchReadingLayers } from './studio-layers';
import { Icon } from './icons';

interface Props {
  out: RefObject<HTMLElement | null>;
  doc: RefObject<HTMLElement | null>;
  mode: NavMode;
  heads: readonly Head[];
  name: string;
  onActive: (id: string) => void;
  jump: (el: HTMLElement) => void;
  onStep?: (() => void) | undefined;
  openOutline: (opener: HTMLElement) => void;
  /** Chữ giữa thay cho tên section (dock Zen Read: tiến độ). Bấm vẫn mở Outline. */
  label?: string | undefined;
}

interface Section extends Row {
  head: Head;
  element: HTMLElement;
}

export default function SectionNav({ out, doc, mode, heads, name, onActive, jump, openOutline, onStep, label }: Props) {
  const [current, setCurrent] = useState<Head>();
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);
  const [scrollingDown, setScrollingDown] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [obscured, setObscured] = useState(false);
  const [focusRequest, setFocusRequest] = useState<number>();
  const outline = useRef<HTMLButtonElement>(null);
  const step = useRef<((direction: -1 | 1) => void) | undefined>(undefined);

  const hasSections = !!current || canNext;
  useLayoutEffect(() => {
    const article = doc.current, scroller = out.current;
    if (!article || !scroller) return;
    const button = outline.current;
    const restore = () => setFocusRequest(layerRequests.current());
    button?.addEventListener(restoreSectionFocus, restore);
    const unwatch = watchReadingLayers(article, setBlocked);
    return () => {
      button?.removeEventListener(restoreSectionFocus, restore);
      unwatch();
    };
  }, [doc, out, hasSections]);
  useLayoutEffect(() => {
    if (focusRequest === undefined || blocked || obscured) return;
    if (focusRequest === layerRequests.current()) outline.current?.focus({ preventScroll: true });
    if (document.activeElement !== outline.current) setFocusRequest(undefined);
  }, [blocked, obscured, focusRequest]);

  useLayoutEffect(() => {
    const article = doc.current, scroller = out.current;
    if (!article || !scroller) return;
    const events = new AbortController();
    const { signal } = events;
    const viewport = window.visualViewport;
    let rows: Section[] = [];
    let byLine = new Map<number, number>();
    let frame = 0, idle = 0, lastTop = scroller.scrollTop, end = 0;
    let dirty = true;
    let jumped: { line: number; top: number } | undefined;
    let active: string | undefined;
    let down = false;
    let keyboard = false, selecting = false;

    // Headings are source anchors. Resolve them again after a preview reflow or morph.
    const measure = () => {
      if (!dirty) return;
      const base = scroller.getBoundingClientRect().top - scroller.scrollTop;
      const elements = new Map([...article.querySelectorAll<HTMLElement>(':is(h1,h2,h3,h4,h5,h6,[data-h1])[id]')]
        .map((el) => [el.id, el] as const));
      rows = [];
      byLine = new Map();
      for (const head of heads) {
        const element = elements.get(head.id);
        if (!element || !element.getClientRects().length || !(head.line > (rows.at(-1)?.line ?? 0))) continue;
        const rect = element.getBoundingClientRect();
        const margin = parseFloat(getComputedStyle(element).scrollMarginTop) || 0;
        const top = Math.max(rows.at(-1)?.top ?? 0, rect.top - base - margin);
        byLine.set(head.line, rows.length);
        rows.push({ head, element, line: head.line, top, h: rect.height });
      }
      end = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      dirty = false;
    };

    const position = (top: number) => {
      if (jumped && Math.abs(top - jumped.top) > 2) jumped = undefined;
      return (jumped && byLine.get(jumped.line)) ?? sectionAt(rows, byLine, top, end);
    };
    const show = () => {
      down = false;
      setScrollingDown(false);
    };
    const update = () => {
      frame = 0;
      measure();
      const top = scroller.scrollTop;
      const index = position(top);
      const head = rows[index]?.head;
      if ((head?.id ?? '') !== active) {
        active = head?.id ?? '';
        onActive(active);
      }
      setCurrent(head);
      setCanPrev(previousSection(rows, index, top, end) >= 0);
      setCanNext(nextSection(rows, index) >= 0);
      if (mode === 'auto' && top !== lastTop && !jumped) {
        clearTimeout(idle);
        if (top < lastTop) show();
        else if (!down) { down = true; setScrollingDown(true); }
        idle = window.setTimeout(show, 600);
      }
      lastTop = top;
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    const invalidate = () => { dirty = true; schedule(); };
    const visible = () => {
      const input = document.activeElement?.matches('input:not([readonly]), textarea:not([readonly]), [contenteditable="true"]');
      keyboard = !!viewport && (keyboard || !!input) && Math.abs(viewport.scale - 1) < 0.02 &&
        window.innerHeight - (viewport.offsetTop + viewport.height) > 100;
      setObscured(selecting || keyboard);
    };

    const selectionChanged = () => {
      const selection = document.getSelection();
      selecting = !!selection && !selection.isCollapsed && selection.containsNode(article, true);
      visible();
    };

    const resize = new ResizeObserver(invalidate);
    resize.observe(article);
    resize.observe(scroller);
    const changes = new MutationObserver(invalidate);
    changes.observe(article, { subtree: true, childList: true, attributes: true, attributeFilter: ['open', 'data-line'] });
    changes.observe(scroller, { attributes: true, attributeFilter: ['data-dt'] });
    article.addEventListener('load', invalidate, { capture: true, signal });
    document.fonts?.addEventListener('loadingdone', invalidate, { signal });
    scroller.addEventListener('scroll', schedule, { passive: true, signal });
    viewport?.addEventListener('resize', visible, { signal });
    viewport?.addEventListener('scroll', visible, { signal });
    document.addEventListener('selectionchange', selectionChanged, { signal });
    document.addEventListener('focusin', visible, { signal });
    document.addEventListener('focusout', visible, { signal });

    step.current = (direction) => {
      measure();
      const top = scroller.scrollTop;
      const index = position(top);
      const target = rows[direction < 0 ? previousSection(rows, index, top, end) : nextSection(rows, index)];
      if (!target) return;
      jump(target.element);
      onStep?.();
      // Several headings can share a clamped scroll position near the end.
      jumped = { line: target.line, top: scroller.scrollTop };
      clearTimeout(idle);
      show();
      schedule();
    };
    selectionChanged();
    show();
    schedule();
    return () => {
      step.current = undefined;
      events.abort();
      resize.disconnect();
      changes.disconnect();
      cancelAnimationFrame(frame);
      clearTimeout(idle);
    };
  }, [out, doc, heads, mode, onActive, jump, onStep]);

  const title = current?.text || name;
  if (!hasSections) return null;
  return (
    <nav class="pv-section-nav" aria-label="Section navigation" hidden={blocked || obscured}
      data-scrolling={mode === 'auto' && scrollingDown && focusRequest === undefined ? '' : undefined}>
      <button type="button" aria-label="Previous section" aria-disabled={!canPrev} onClick={() => step.current?.(-1)}>
        <Icon n="chevl" />
      </button>
      <button type="button" class="pv-section-current" ref={outline} aria-label={`Open Outline: ${title}`} title={title} aria-haspopup="dialog"
        onBlur={() => setFocusRequest(undefined)} onClick={(ev) => openOutline(ev.currentTarget)}>
        {label === undefined ? <><Icon n="toc" /><span>{title}</span></> : <span>{label || title}</span>}
      </button>
      <button type="button" aria-label="Next section" aria-disabled={!canNext} onClick={() => step.current?.(1)}>
        <Icon n="chevr" />
      </button>
    </nav>
  );
}
