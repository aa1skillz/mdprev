import { Icon, type IconName } from './icons';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { observeScrollChrome } from './mobile-read-chrome';
import { useZenChrome } from './useZenChrome';
import { readPct } from '../../lib/studio/reading';
import type { ComponentChildren, RefObject } from 'preact';
import type { ZCopy, ZCopyKind, ZPrefs } from './zen-prefs';

const MOD = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+'; // nhãn phím mở lệnh zen
const num = (n: number) => n.toLocaleString('en-US');
const COPY_NAME: Record<ZCopyKind, string> = { md: 'Markdown', rich: 'rich text', plain: 'plain text', sel: 'selection' };
const COPY_HINT: Record<ZCopy, string> = { md: 'Source with # and ** marks', rich: 'Formatted, for Ghost, Docs, email', plain: 'Text only, no marks' };

interface Opt<T> { v: T; t: string }
/** Hàng cài đặt: nhãn bên trái, nhóm nút chọn bên phải (thay cho nút xoay vòng). */
function Seg<T extends string | number>({ label, value, opts, onPick, off, hint }: { label: string; value: T; opts: Opt<T>[]; onPick: (v: T) => void; off?: boolean; hint?: string | undefined }) {
  return (
    <div class={'zc-r2' + (off ? ' off' : '')}>
      <span class="zc-lab"><span class="zc-lt">{label}{hint && <kbd>{hint}</kbd>}</span></span>
      <span class="zc-seg" role="group" aria-label={label}>
        {opts.map((o) => <button key={String(o.v)} type="button" aria-pressed={o.v === value} disabled={off} onClick={() => onPick(o.v)}>{o.t}</button>)}
      </span>
    </div>
  );
}

/** Cuộn NỘI BỘ hộp `box` (không cuộn trang, không scrollIntoView) cho phần tử `.cur` vào tầm nhìn, kiểu block:'nearest' chừa ~1 mục. Gán scrollTop tức thì nên không cần nhánh giảm chuyển động. */
const follow = (box: Element | null | undefined, sel: string) => {
  const el = box?.querySelector(sel), b = box?.getBoundingClientRect();
  if (!box || !el || !b?.height) return; // hộp ẩn (rail dưới 1280px): không đo được
  const r = el.getBoundingClientRect(), pad = Math.min(36, b.height / 4);
  if (r.top < b.top + pad) box.scrollTop += r.top - b.top - pad; else if (r.bottom > b.bottom - pad) box.scrollTop += r.bottom - b.bottom + pad;
};

interface ToolBtn { id: string; label: string; title: string; cls?: string | undefined; icon?: IconName | undefined }
export interface ZHead { id: string; text: string; level: number; line?: number }

interface Props {
  name: string;
  onHome: boolean;
  words: number; chars: number;
  selection: { words: number; chars: number } | null;
  saved: { ok: boolean; t: string };
  prefs: ZPrefs; read: boolean; menu: boolean; copyTimer: RefObject<number>;
  goals: readonly number[];
  copied: ZCopyKind | '';
  showInitialChromeNote: boolean;
  /** vị trí thanh công cụ nổi trong viewport (null: ẩn). */
  sel: { left: number; top: number; bottom: number } | null;
  main: ToolBtn[]; more: ToolBtn[]; heads: ZHead[]; activeId: string;
  onSave: () => void;
  readingMinutes: (words: number, progress: number | null) => number;
  onTool: (id: string) => void; onMenu: (open: boolean) => void;
  compositionTarget: () => HTMLTextAreaElement | null;
  onRead: (read: boolean) => void; onPrefs: (update: (p: ZPrefs) => ZPrefs) => void; onExit: () => void;
  renderSectionNav: (openOutline: (opener: HTMLElement) => void, onStep: () => void, label?: string) => ComponentChildren;
  onTheme: () => void; onJump: (id: string) => void; onCopy: (kind: ZCopyKind) => void;
  /** Trình chiếu: từ đầu hoặc từ slide đang viết. */
  onPresent: (here: boolean) => void;
  /** Kéo thả trong outline: chuyển mục ở dòng `from` tới trước mục ở dòng `before` (0 = cuối tài liệu). */
  onMove?: (from: number, before: number) => void;
}

/** Ba vùng chrome của zen, cùng ẩn/hiện theo `show`: rail outline bên trái, nút Copy + ⋯ ở góc trên phải, pill thống kê ở giữa dưới; cộng thanh công cụ nổi trên vùng bôi đen. */
export default function ZenCards({ name, onHome, words, chars, selection, saved, prefs, read, menu, copyTimer, goals, copied, showInitialChromeNote, sel, main, more, heads, activeId, readingMinutes, onSave, onTool, onMenu, onRead, compositionTarget, onPrefs, onExit, onTheme, onJump, onCopy, onPresent, onMove, renderSectionNav }: Props) {
  const Heading = onHome ? 'h2' : 'h1';
  const { show, dark } = useZenChrome(copyTimer, onMenu);
  const [extra, setExtra] = useState(false);
  const [hint, setHint] = useState(() => !prefs.hinted);
  const updatePrefs = (patch: Partial<ZPrefs>) => onPrefs((p) => ({ ...p, ...patch }));
  useLayoutEffect(() => {
    if (!hint) return;
    updatePrefs({ hinted: true });
    const timer = setTimeout(() => setHint(false), 6000);
    return () => clearTimeout(timer);
  }, []);
  const [note, setNote] = useState('');
  const noteT = useRef(0);
  const [outline, setOutline] = useState(false);
  const [rail, setRail] = useState(false); // rail mở bằng chạm (iOS không có hover)
  const [cmenu, setCmenu] = useState(false);
  const phoneChrome = useRef<HTMLDivElement>(null);
  const outlineOpener = useRef<HTMLElement | null>(null);
  const outlineClose = useRef<HTMLButtonElement>(null);
  const previewScroller = useRef<HTMLElement | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  // Bấm ‹/› là điều hướng chủ động. Giữ dock hiện tại vị trí vừa nhảy tới.
  const sectionTop = useRef<number | undefined>(undefined);
  const rememberSectionJump = useCallback(() => { sectionTop.current = previewScroller.current?.scrollTop; }, []);
  const openPhoneOutline = (opener: HTMLElement) => {
    outlineOpener.current = opener;
    setOutline(true);
    onMenu(true);
    setCmenu(false);
  };
  const deferred = useRef<(() => void) | null>(null);
  const runWhenComposed = (action: () => void) => {
    const target = compositionTarget();
    if (!target) { action(); return; }
    if (!deferred.current) target.addEventListener('compositionend', () => {
      const run = deferred.current;
      deferred.current = null;
      requestAnimationFrame(() => { if (phoneChrome.current?.isConnected) run?.(); });
    }, { once: true });
    deferred.current = action;
  };
  const previewScrollerline = outline && !!outlineOpener.current;
  useLayoutEffect(() => {
    if (menu && previewScrollerline && read) outlineClose.current?.focus({ preventScroll: true });
  }, [menu, previewScrollerline, read]);
  const phoneRecall = useRef<HTMLButtonElement>(null);
  const [folded, setFolded] = useState(false);
  const [phoneHint, setPhoneHint] = useState(() => {
    try { return sessionStorage.getItem('mdprev-zen-phone-tip') !== '1'; } catch { return true; }
  });
  const dismissPhoneHint = () => {
    setPhoneHint(false);
    try { sessionStorage.setItem('mdprev-zen-phone-tip', '1'); } catch { /* storage is optional */ }
  };
  const reveal = () => {
    setFolded(false);
    if (document.activeElement === phoneRecall.current) requestAnimationFrame(() => {
      phoneChrome.current?.querySelector<HTMLButtonElement>('.zc-phone-face')?.focus({ preventScroll: true });
    });
  };
  useLayoutEffect(() => {
    const phone = matchMedia('(max-width: 640px)');
    const wrapper = phoneChrome.current?.closest<HTMLElement>('.pv');
    if (!wrapper) return;
    const viewport = visualViewport;
    const top = () => {
      if (!phone.matches) return;
      const bottom = viewport ? viewport.offsetTop + viewport.height : innerHeight;
      wrapper.style.setProperty('--zc-inset', `${Math.max(0, innerHeight - bottom)}px`);
      wrapper.style.setProperty('--zc-vh', `${viewport?.height ?? innerHeight}px`);
    };
    top();
    phone.addEventListener('change', top);
    viewport?.addEventListener('resize', top);
    viewport?.addEventListener('scroll', top);
    const out = previewScroller.current = wrapper.querySelector<HTMLElement>('.pv-out');
    const wake = () => { if (phone.matches) reveal(); };
    if (read) out?.addEventListener('click', wake);
    const stop = read && out ? observeScrollChrome(out, (hide) => {
      if (!phone.matches) return;
      if (hide) { setFolded(true); setPhoneHint(false); }
      else reveal();
    }, () => {
      const jumped = sectionTop.current === out.scrollTop;
      sectionTop.current = undefined;
      return jumped || (!!phoneChrome.current?.querySelector(':focus-visible') && document.activeElement !== phoneRecall.current);
    }) : undefined;
    return () => {
      stop?.();
      out?.removeEventListener('click', wake);
      sectionTop.current = undefined;
      phone.removeEventListener('change', top);
      viewport?.removeEventListener('resize', top);
      viewport?.removeEventListener('scroll', top);
      wrapper.style.removeProperty('--zc-inset');
      wrapper.style.removeProperty('--zc-vh');
      setFolded(false);
    };
  }, [read]);
  // Đo cả lúc nội dung đổi chiều cao (font, ảnh, wrap) mà người đọc chưa cuộn.
  useLayoutEffect(() => {
    const out = previewScroller.current;
    const page = out?.querySelector('.pv-page');
    if (!read || !out || !page) { setProgress(null); return; }
    const measure = () => setProgress(readPct(out.scrollTop, out.scrollHeight, out.clientHeight));
    const resize = new ResizeObserver(measure);
    resize.observe(out);
    resize.observe(page);
    let frame = 0;
    const scroll = () => {
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; measure(); });
    };
    out.addEventListener('scroll', scroll, { passive: true });
    measure();
    return () => {
      resize.disconnect();
      out.removeEventListener('scroll', scroll);
      cancelAnimationFrame(frame);
    };
  }, [read]);
  const pct = prefs.goal > 0 ? Math.min(100, Math.round((words / prefs.goal) * 100)) : 0;
  const st = selection ?? { words, chars };
  const keep = (e: Event) => e.preventDefault(); // bấm nút không được lấy focus khỏi ô soạn (mất vùng bôi đen)
  const below = sel ? sel.top < 64 : false;
  const warn = !saved.ok && !selection;
  const pinned = menu || cmenu || rail; // đang mở menu thì chrome luôn hiện, bất kể chế độ
  const on = pinned || (prefs.chrome === 'always' ? true : prefs.chrome === 'hidden' ? false : show || !!selection || hint);
  const onCorner = on || warn; // mọi chế độ (kể cả lúc đang gõ hay Hidden) đều không giấu cảnh báo mất dữ liệu
  const ghost = prefs.chrome === 'hidden' && !pinned ? ' zc-ghost' : '';
  const reading = read && progress !== null;
  const showGoal = prefs.goal > 0 && !reading; // Word goal chỉ có nghĩa ở mặt Write
  const reached = showGoal && !selection && words >= prefs.goal;
  const restRead = reading && !selection; // Zen Read nghỉ: chỉ "N% · X min left"; từ, ký tự, giờ lưu hiện khi rê/focus (bản pv-sr cho trình đọc màn hình)
  const phoneProgress = progress === null ? '' : `${progress}%`;
  const mins = readingMinutes(st.words, restRead ? progress : null);
  const caption = selection ? 'selected text' : saved.ok ? (saved.t ? `Saved ${saved.t}` : '') : 'Not saved · storage is blocked, use Export';

  const primary: ZCopyKind = selection ? 'sel' : prefs.copy;
  const pick = (k: ZCopy) => { updatePrefs({ copy: k }); setCmenu(false); onCopy(k); };

  // đổi chế độ chrome (từ menu, Alt+H hay Palette): báo một dòng, vì ở Hidden chính menu đã ẩn
  const firstChrome = useRef(true);
  useEffect(() => {
    // lần dựng đầu: chỉ báo khi zen mở ở chế độ Hidden (màn hình trống, người dùng cần biết vì sao và cách thoát)
    if (firstChrome.current) { firstChrome.current = false; if (!showInitialChromeNote) return; }
    setNote(`Controls ${prefs.chrome} · Alt+H to change`);
    clearTimeout(noteT.current); noteT.current = window.setTimeout(() => setNote(''), 2400);
    return () => clearTimeout(noteT.current);
  }, [prefs.chrome]);
  // Esc đóng menu định dạng chép (hoặc rail đang mở) trước; bắt ở pha capture để Zen không thoát luôn
  useEffect(() => {
    if (!cmenu && !rail) return;
    const k = (e: KeyboardEvent) => { if (e.key !== 'Escape') return; e.stopImmediatePropagation(); e.preventDefault(); setCmenu(false); setRail(false); };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [cmenu, rail]);
  // bấm ra ngoài thì đóng menu định dạng chép và rail đang mở
  useEffect(() => {
    if (!cmenu && !rail) return;
    const h = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null;
      if (cmenu && !t?.closest?.('.zc-split, .zc-cmenu')) setCmenu(false);
      if (rail && !t?.closest?.('.zc-rail')) setRail(false);
    };
    document.addEventListener('pointerdown', h);
    return () => document.removeEventListener('pointerdown', h);
  }, [cmenu, rail]);

  // mục đang đọc luôn nằm trong tầm nhìn của danh sách và của dải vạch (tài liệu dài: cả hai đều bị cắt). Đang rê hoặc focus trong rail thì không đụng: người dùng đang tự cuộn
  const nav = useRef<HTMLElement>(null);
  const keepCur = (force = false) => { const n = nav.current; if (!n || (!force && n.matches(':hover, :focus-within'))) return; follow(n.querySelector('.zc-ol'), '.cur'); follow(n.querySelector('.zc-ticks'), '.cur'); };
  useEffect(() => { keepCur(); }, [activeId, heads.length, prefs.pin, rail]);

  // kéo thả mục trong outline: trong lúc kéo, rail giữ mở (đang kéo thì :hover và pointermove không đáng tin)
  const [drag, setDrag] = useState(0);
  const [over, setOver] = useState(-1);
  const canDrag = !!onMove && !read;
  const endDrag = () => { setDrag(0); setOver(-1); setRail(false); };
  const dropAt = (before: number) => { const from = drag; endDrag(); if (from && from !== before) onMove?.(from, before); };
  const mainHeads = heads.filter((h) => h.level <= 3);
  const phoneHeads = read ? heads : mainHeads;
  const outlineList = (cls: string, dnd = false, items = mainHeads) => (
    <span class={cls} role="group" aria-label="Outline" onMouseDown={(ev) => { if (compositionTarget()) keep(ev); }}>
      {items.map((h) => (
        <button key={h.id} type="button" title={dnd && canDrag ? `${h.text} (drag to move the section)` : h.text}
          class={[h.id === activeId ? 'cur' : '', drag && over === h.line && drag !== h.line ? 'drop' : '', drag === h.line ? 'drag' : ''].filter(Boolean).join(' ')}
          aria-current={h.id === activeId ? 'true' : undefined} style={`padding-left:${10 + (Math.min(h.level, 3) - 1) * 14}px`}
          draggable={dnd && canDrag && !!h.line}
          onDragStart={(ev) => { if (!h.line) return; setDrag(h.line); setRail(true); ev.dataTransfer?.setData('text/plain', String(h.line)); if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move'; }}
          onDragOver={(ev) => { if (!drag || !h.line) return; ev.preventDefault(); setOver(h.line); }}
          onDrop={(ev) => { ev.preventDefault(); if (h.line) dropAt(h.line); }} onDragEnd={endDrag}
          onClick={(ev) => {
            const button = ev.currentTarget;
            runWhenComposed(() => { button.blur(); onJump(h.id); onMenu(false); setOutline(false); setRail(false); });
          }}>{h.text}</button>
      ))}
      {dnd && canDrag && <span class={'zc-oldrop' + (drag ? '' : ' idle') + (over === 0 ? ' drop' : '')} aria-hidden="true" onDragOver={(ev) => { ev.preventDefault(); setOver(0); }} onDrop={(ev) => { ev.preventDefault(); dropAt(0); }}>Move to the end</span>}
    </span>
  );

  return (
    <>
      <Heading class="pv-sr">Zen: {name}</Heading>
      {read ? (progress !== null && <i class="zc-bar zc-prog" aria-hidden="true" style={`width:${progress}%`} />) : (prefs.goal > 0 && <i class="zc-bar" aria-hidden="true" style={`width:${pct}%`} />)}
      {note && <p class="zc-note" role="status">{note}</p>}

      {sel && !read && (
        <div class={'zc zc-sel' + (below ? ' below' : '')} role="toolbar" aria-label="Format selection" onMouseDown={keep}
          style={`left:clamp(min(190px, 50vw), ${Math.round(sel.left)}px, calc(100vw - min(190px, 50vw)));top:${Math.round(below ? sel.bottom + 10 : sel.top - 10)}px`}>
          <span class="zc-row">
            {main.map((t) => <button key={t.id} type="button" class={'zc-t ' + (t.cls ?? '')} title={t.title} aria-label={`${t.label} ${t.title}`} onClick={() => onTool(t.id)}>{t.icon ? <Icon n={t.icon} s={15} /> : t.label}</button>)}
            <button type="button" class="zc-t" title="More formatting" aria-label="… More formatting" aria-expanded={extra} onClick={() => setExtra(!extra)}>…</button>
          </span>
          {extra && <span class="zc-row zc-extra">{more.map((t) => <button key={t.id} type="button" class={'zc-t ' + (t.cls ?? '')} title={t.title} aria-label={`${t.label} ${t.title}`} onClick={() => onTool(t.id)}>{t.icon ? <Icon n={t.icon} s={15} /> : t.label}</button>)}</span>}
        </div>
      )}

      {mainHeads.length > 0 && (
        <nav ref={nav} onPointerEnter={() => keepCur(true)} class={'zc-keep zc-rail' + (on || prefs.pin ? ' on' : '') + (rail ? ' open' : '') + (prefs.pin ? ' pinned' : ghost)} aria-label="Outline">
          <button type="button" class="zc-ticks" aria-expanded={rail} aria-label="Outline" title="Outline" onClick={() => setRail(!rail)}>
            {mainHeads.map((h) => <i key={h.id} class={'zc-tick l' + Math.min(h.level, 3) + (h.id === activeId ? ' cur' : '')} />)}
          </button>
          <div class="zc zc-rail-list">
            <div class="zc-ol-h">
              <span>Outline</span>
              <button type="button" class="zc-pin" aria-pressed={prefs.pin} aria-label={prefs.pin ? 'Unpin outline' : 'Pin outline'} title={prefs.pin ? 'Unpin: show only on hover' : 'Pin: keep the outline open'} onClick={(ev) => { (ev.currentTarget as HTMLElement).blur(); onPrefs((p) => ({ ...p, pin: !p.pin })); }}><Icon n="pin" s={16} /></button>
            </div>
            {outlineList('zc-ol', true)}
          </div>
        </nav>
      )}

      <div ref={phoneChrome} class={'zc-keep zc-top' + (on ? ' on' : '') + ghost}
        data-folded={read && folded && !pinned && prefs.chrome !== 'always' || undefined} data-typing={!read && !show && !pinned && prefs.chrome !== 'always' || undefined}>
        <button type="button" ref={phoneRecall} class="zc zc-phone-recall" aria-label="Show Zen controls" title="Show Zen controls"
          onFocus={(ev) => { if (ev.currentTarget.matches(':focus-visible')) reveal(); }}
          onClick={reveal} />
        {read && phoneHint && !menu && <div class="zc zc-phone-hint">
          <span>Tap the page or scroll up to show controls.</span>
          <button type="button" aria-label="Dismiss tip" title="Dismiss tip" onClick={dismissPhoneHint}><Icon n="x" s={20} /></button>
        </div>}
        <span class="zc-flash" role="status" aria-live="polite">{copied ? `Copied ${COPY_NAME[copied]}` : ''}</span>
        <span class="zc zc-split" onMouseDown={keep}>
          {read && renderSectionNav(openPhoneOutline, rememberSectionJump, phoneProgress)}
          <span class="zc-phone-value">{read ? phoneProgress : prefs.goal ? `${num(words)}/${num(prefs.goal)}` : null}</span>
          {phoneHeads.length > 0 && <button type="button" class="zc-phone-outline" aria-label="Open outline" title="Open outline"
            onClick={(ev) => openPhoneOutline(ev.currentTarget)}><Icon n="outline" s={20} /></button>}
          <button type="button" class="zc-phone-face" aria-label={read ? 'Write in Zen' : 'Read in Zen'} title={read ? 'Write in Zen' : 'Read in Zen'}
            onClick={() => runWhenComposed(() => onRead(!read))}>{read ? 'Write' : <Icon n="book" s={20} />}</button>
          {read && <button type="button" class="zc-phone-read" aria-pressed="true" onClick={() => onRead(true)}>Read</button>}
          <button type="button" class={'zc-copy' + (copied ? ' ok' : '')} aria-label={primary === 'sel' ? 'Copy selection' : `Copy ${COPY_NAME[primary]}`}
            title={primary === 'sel' ? 'Copy the selected Markdown source (Alt+C)' : `Copy the whole document as ${COPY_NAME[primary]} (Alt+C)`} onClick={() => onCopy(primary)}>
            <Icon n={copied ? 'check' : 'copy'} s={15} />
            <span class="zc-copy-t">{primary === 'sel' ? 'Copy selection' : 'Copy'}</span>
          </button>
          <button type="button" class="zc-caret" aria-haspopup="menu" aria-expanded={cmenu} aria-label="Copy format" title="Choose copy format" onClick={() => { setCmenu(!cmenu); onMenu(false); }}><Icon n="chev" s={14} /></button>
          <i class="zc-sep" aria-hidden="true" />
          <button type="button" class="zc-more" aria-haspopup="true" aria-expanded={menu} aria-label="Zen settings" title="Zen settings" onClick={() => { outlineOpener.current = null; onMenu(!menu); setCmenu(false); setOutline(false); }}><Icon n="more" s={18} /></button>
          <button type="button" class="zc-x" aria-label="Exit Zen" title="Exit Zen (Esc)" onClick={() => runWhenComposed(onExit)}><Icon n="exitZen" s={20} /></button>
        </span>

        {cmenu && (
          <div class="zc zc-cmenu" role="menu" aria-label="Copy format">
            {(['md', 'rich', 'plain'] as const).map((k) => (
              <button key={k} type="button" class="zc-mi" role="menuitemradio" aria-checked={prefs.copy === k} onClick={() => pick(k)}>
                <span class="zc-ck">{prefs.copy === k && <Icon n="check" s={14} />}</span>
                <span class="zc-mt"><b>{k === 'md' ? 'Markdown' : k === 'rich' ? 'Rich text' : 'Plain text'}</b><i>{COPY_HINT[k]}</i></span>
              </button>
            ))}
            <button type="button" class="zc-mi zc-save" role="menuitem" onClick={() => { setCmenu(false); onSave(); }} title="Download the document as a .md file">
              <span class="zc-ck" />
              <span class="zc-mt"><b>Save as .md</b><i>Download the Markdown file</i></span>
            </button>
            <span class="zc-menu-foot"><kbd>Alt C</kbd> copies in the checked format</span>
          </div>
        )}

        {menu && (
          <div class="zc zc-menu" data-outline={outline || undefined} role={read && previewScrollerline ? 'dialog' : 'group'} aria-label={read && previewScrollerline ? 'Outline' : 'Zen settings'}>
            {outline && phoneHeads.length > 0 && <div class="zc-phone-outline-list">
              <div class="zc-phone-outline-head"><span>Outline</span>
                <button type="button" ref={outlineClose} aria-label="Close outline" title="Close outline" onClick={() => {
                  onMenu(false); setOutline(false);
                  requestAnimationFrame(() => outlineOpener.current?.focus({ preventScroll: true }));
                }}><Icon n="x" s={20} /></button>
              </div>{outlineList('zc-ol zc-ol-menu', false, phoneHeads)}
            </div>}
            <div class="zc-phone-copy">
              <button type="button" onClick={() => { onMenu(false); onCopy(primary); }}>Copy {COPY_NAME[primary]}</button>
              <button type="button" onClick={() => { onMenu(false); setCmenu(true); }}>Copy format…</button>
            </div>
            <div class="zc-sec">Text</div>
            <Seg label="Size" value={prefs.size} opts={[{ v: 's', t: 'S' }, { v: 'm', t: 'M' }, { v: 'l', t: 'L' }]} onPick={(v) => updatePrefs({ size: v })} />
            <Seg label="Width" value={prefs.col} opts={[{ v: 'narrow', t: 'Narrow' }, { v: 'normal', t: 'Normal' }, { v: 'wide', t: 'Wide' }]} onPick={(v) => updatePrefs({ col: v })} />
            <div class="zc-sec">View</div>
            <Seg label="Theme" value={dark ? 'dark' : 'light'} opts={[{ v: 'light', t: 'Light' }, { v: 'dark', t: 'Dark' }]} onPick={(v) => { if ((v === 'dark') !== dark) onTheme(); }} hint="d" />
            <Seg label="Controls" value={prefs.chrome} opts={[{ v: 'auto', t: 'Auto' }, { v: 'always', t: 'Always' }, { v: 'hidden', t: 'Hidden' }]} onPick={(v) => updatePrefs({ chrome: v })} hint="Alt H" />
            <div class="zc-sec">Writing</div>
            {read ? (
              <div class="zc-wnote">
                <p>Font, focus, fade, typewriter and word goal apply while you write.</p>
                <button type="button" class="zc-sw" onClick={() => onRead(false)}>Switch to Write<kbd>Alt V</kbd></button>
              </div>
            ) : (
              <>
              <Seg label="Font" value={prefs.face} opts={[{ v: 'sans', t: 'Sans' }, { v: 'mono', t: 'Mono' }, { v: 'openmono', t: 'OpenMono' }]} onPick={(v) => updatePrefs({ face: v })} />
              <Seg label="Focus" value={prefs.focus} opts={[{ v: 'paragraph', t: 'Paragraph' }, { v: 'sentence', t: 'Sentence' }]} onPick={(v) => updatePrefs({ focus: v })} />
              <Seg label="Fade" value={prefs.dim} opts={[{ v: 'off', t: 'Off' }, { v: 'soft', t: 'Soft' }, { v: 'strong', t: 'Strong' }]} onPick={(v) => updatePrefs({ dim: v })} />
              <Seg label="Typewriter" value={prefs.tw} opts={[{ v: 'center', t: 'Center' }, { v: 'third', t: 'Third' }, { v: 'free', t: 'Free' }]} onPick={(v) => updatePrefs({ tw: v })} />
              <Seg label="Word goal" value={prefs.goal} opts={goals.map((g) => ({ v: g, t: g ? String(g) : 'Off' }))} onPick={(v) => updatePrefs({ goal: v })} />
              </>
            )}
            {mainHeads.length > 0 && (
              <span class="zc-narrow-only">
                <button type="button" class="zc-adv" aria-expanded={outline} onClick={() => setOutline(!outline)} title="Jump to a heading">Outline<b>{outline ? '−' : '+'}</b></button>
                {outline && outlineList('zc-ol zc-ol-menu')}
              </span>
            )}
            <div class="zc-sec">Slides</div>
            <div class="zc-r2">
              <span class="zc-lab"><span class="zc-lt">Present<kbd>Alt P</kbd></span></span>
              <span class="zc-seg" role="group" aria-label="Present">
                <button type="button" onClick={() => { onMenu(false); onPresent(false); }} title="Present from the first slide">Start</button>
                <button type="button" onClick={() => { onMenu(false); onPresent(true); }} title="Present from the slide you are writing (Alt+P)">Here</button>
              </span>
            </div>
            <div class="zc-foot">
              <button type="button" class="zc-exit" onClick={() => runWhenComposed(onExit)} title="Leave zen (Esc)">Exit Zen<kbd>Esc</kbd></button>
            </div>
          </div>
        )}
      </div>

      {hint && <p class="zc-hint" role="note">Alt+V write or read · Alt+C copy · Alt+H controls · Alt+P present · {MOD}/ commands · Esc leaves zen</p>}
      <div class={'zc-keep zc-corner' + (onCorner ? ' on' : '') + ghost}>
        <div class="zc zc-stats">
          <span class="zc-stat" role="status" aria-label={selection ? 'Selection statistics' : 'Document statistics'}>
            {caption && <span class={'zc-cap' + (warn ? ' warn' : selection ? ' always' : ' idle')}>{caption}</span>}
            <span class="zc-vals">
              {restRead && <span class="pv-sr">{caption ? `${caption}, ` : ''}{num(st.words)} words, {num(st.chars)} characters</span>}
              <span class={restRead ? 'idle' : undefined}>
                {!warn && !selection && saved.ok && <i class="zc-dot" aria-hidden="true" />}
                <b>{showGoal && !selection ? `${num(words)}/${num(prefs.goal)}` : num(st.words)}</b>
                {' words'}
                {showGoal && <>
                  <span aria-hidden="true">{reached ? ' ✓' : ''}</span>
                  <span class="pv-sr">{reached ? ' Goal reached' : ''}</span>
                </>}
              </span>
              <span class={'x' + (selection ? '' : ' idle')}><b>{num(st.chars)}</b> characters</span>
              {restRead ? <span><b>{progress}%</b><span class="x zc-left"> · <b>{mins}</b> min left</span></span> : <span class="x"><b>{mins}</b> min</span>}
            </span>
          </span>
          <i class="zc-sep" aria-hidden="true" />
          <span class="zc-mode" role="group" aria-label="Zen face">
            <button type="button" aria-pressed={!read} onClick={() => onRead(false)} title="Write (Alt+V)">Write</button>
            <button type="button" aria-pressed={read} onClick={() => onRead(true)} title="Read the rendered preview (Alt+V)">Read</button>
          </span>
        </div>
      </div>
    </>
  );
}
