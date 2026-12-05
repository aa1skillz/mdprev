/**
 * Find ở bản xem (Read và Zen Read), nạp lười ở lần ⌘/Ctrl+F đầu tiên (MarkdownStudio gọi `openReadFind`; ngân sách tools/js-budget.cjs rất sát nên
 * bundle chính không giữ state nào cho nó). Tìm trong CHỮ ĐANG HIỆN của `.md-doc` (không phải nguồn Markdown: ở Read không có ô soạn), tô bằng CSS Custom
 * Highlight API với tên riêng `mdprev-rfind`/`mdprev-rfind-cur` (Find của ô soạn xoá `mdprev-find` mỗi khi nó đóng hay đang ở Zen; ghi chú dùng `mdprev-note-*`),
 * nhảy bằng cuộn `.pv-out` sau khi dừng việc giữ chỗ (`stop`: trong 0,7–4 s sau khi đổi chế độ, cuộn bằng code khác bị kéo lại về neo). Không bao giờ
 * lấy focus của ô soạn; đóng thì trả focus cho `.pv-out`. Tự đóng khi rời Read (theo thuộc tính của `.pv`) và tự tính lại khi nội dung đổi.
 */
import { render } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { findAll } from '../../lib/studio/find'; // chỉ kiểu: hàm do MarkdownStudio truyền vào (import thật sẽ tách `find.ts` thành chunk dùng chung, nạp ngay lúc mở trang và ăn ngân sách JS)
import { focusFind, restoreFindFocus, StudioFind } from './StudioFind';
import { keyboardLayer } from './studio-layers';

export interface RfCtx { out: HTMLElement; root: HTMLElement; stop: () => void; find: typeof findAll; opener: HTMLElement | null; dismissed: () => void }
interface Seg { n: Text; at: number }

const isReading = (root: HTMLElement) =>
  root.hasAttribute('data-zen') ? root.hasAttribute('data-zread') : root.dataset['sview'] === 'pv';

const NO = 'script,style,svg,.katex-mathml,button'; // chữ không hiện hoặc lặp (MathML của KaTeX, SVG của Mermaid, nút)
const BLOCK = '[data-line],td,th,summary,figcaption,dt,dd';

/** Chữ hiện của bản xem thành một chuỗi (xuống dòng giữa các khối) và bản đồ vị trí → nút văn bản. */
function collect(root: Element): { text: string; segs: Seg[] } {
  const segs: Seg[] = [];
  let text = '', blk: Element | null = null;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => {
      const p = n.parentElement;
      return !p || p.closest(NO) || (p.closest('details:not([open])') && !p.closest('summary')) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
    },
  });
  for (let n = w.nextNode() as Text | null; n; n = w.nextNode() as Text | null) {
    if (!n.data) continue;
    const b = n.parentElement!.closest(BLOCK);
    if (b !== blk && text) text += '\n';
    blk = b;
    segs.push({ n, at: text.length });
    text += n.data;
  }
  return { text, segs };
}

/** Nút văn bản chứa vị trí `o` (đầu: `at <= o`; cuối: `at < o`). */
function pick(segs: Seg[], o: number, end: boolean): [Text, number] | null {
  let lo = 0, hi = segs.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (end ? segs[m]!.at < o : segs[m]!.at <= o) lo = m; else hi = m - 1; }
  const s = segs[lo]; if (!s) return null;
  const k = o - s.at;
  return k >= 0 && k <= s.n.data.length ? [s.n, k] : null;
}

function RF({ c, init, onClose }: { c: RfCtx; init: string; onClose: (restoreFocus?: boolean) => void }) {
  const [f, set] = useState({ q: init, cs: false, regex: false, idx: 0 });
  const [rev, setRev] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const data = useMemo(() => collect(c.out.querySelector('.md-doc') ?? c.out), [rev]);
  const res = useMemo(() => c.find(data.text, f.q, { regex: f.regex, caseSensitive: f.cs }), [data, f.q, f.regex, f.cs]);
  const ranges = useMemo(() => res.matches.slice(0, 3000).map((m) => {
    const a = pick(data.segs, m.index, false), z = pick(data.segs, m.index + m.length, true);
    if (!a || !z) return null;
    const r = new Range(); r.setStart(a[0], a[1]); r.setEnd(z[0], z[1]);
    return r;
  }), [res, data]);
  const n = res.matches.length, k = n ? Math.min(f.idx, n - 1) : 0;
  const step = useRef((_: number) => {});

  const reveal = (r: Range | null | undefined) => {
    const R = r?.getBoundingClientRect(); if (!R || !R.height) return;
    const o = c.out, b = o.getBoundingClientRect();
    const fb = c.out.parentElement?.querySelector('.pv-find')?.getBoundingClientRect();
    const top = b.top + Math.max(0, fb ? fb.bottom - b.top : 0) + 24; // dưới hộp Find (nổi trên đầu bản xem)
    if (R.top >= top && R.bottom <= b.bottom - 40) return;
    c.stop();
    o.scrollTop += R.top - b.top - Math.max(top - b.top, o.clientHeight * 0.35);
  };
  step.current = (d: number) => { if (n) set((s) => ({ ...s, idx: (Math.min(s.idx, n - 1) + d + n) % n })); }; // tương đối theo state mới nhất: phím bấm nhanh không dùng k cũ

  // nhảy khi đổi kết quả hiện tại hoặc đổi điều kiện tìm (không nhảy khi nội dung đổi và tính lại)
  useEffect(() => { reveal(ranges[k]); }, [f.q, f.cs, f.regex, f.idx]);
  // tô
  useEffect(() => {
    const reg = (CSS as unknown as { highlights?: Map<string, unknown> }).highlights;
    const H = (window as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
    if (!reg || !H) return;
    const all = ranges.filter((r, i): r is Range => !!r && i !== k), cur = ranges[k];
    try { reg.set('mdprev-rfind', new H(...all)); if (cur) reg.set('mdprev-rfind-cur', new H(cur)); else reg.delete('mdprev-rfind-cur'); } catch { /* trình duyệt không hỗ trợ: chỉ còn đếm */ }
    return () => { reg.delete('mdprev-rfind'); reg.delete('mdprev-rfind-cur'); };
  }, [ranges, k]);
  // Rời Read thì đóng; nội dung trong cùng tài liệu đổi (Mermaid, ảnh, details) thì tính lại.
  useLayoutEffect(() => {
    const away = () => { if (!isReading(c.root)) onClose(false); };
    const mo = new MutationObserver(away); mo.observe(c.root, { attributes: true, attributeFilter: ['data-sview', 'data-zen', 'data-zread'] });
    if (!isReading(c.root)) {
      mo.disconnect();
      queueMicrotask(away);
      return;
    }
    let t = 0;
    const mc = new MutationObserver(() => { clearTimeout(t); t = window.setTimeout(() => setRev((v) => v + 1), 250); });
    mc.observe(c.out, { childList: true, subtree: true, characterData: true, attributeFilter: ['open'] });
    const key = (ev: KeyboardEvent) => { if (ev.key === 'F3' && input.current?.isConnected && !keyboardLayer() && !ev.ctrlKey && !ev.metaKey && !ev.altKey) { ev.preventDefault(); step.current(ev.shiftKey ? -1 : 1); } };
    window.addEventListener('keydown', key);
    return () => { mo.disconnect(); mc.disconnect(); clearTimeout(t); window.removeEventListener('keydown', key); };
  }, []);
  return (
    <StudioFind ro q={f.q} r="" regex={f.regex} cs={f.cs} count={n} idx={k} error={res.error} inputRef={input}
      onQ={(q) => set((s) => ({ ...s, q, idx: 0 }))} onR={() => {}} onRegex={() => set((s) => ({ ...s, regex: !s.regex, idx: 0 }))} onCase={() => set((s) => ({ ...s, cs: !s.cs, idx: 0 }))}
      onNext={() => step.current(1)} onPrev={() => step.current(-1)} onReplace={() => {}} onClose={onClose} />
  );
}

/** Mở (hoặc đưa focus về) hộp Find của bản xem; một hộp tại một thời điểm. */
export function openReadFind(c: RfCtx) {
  const vb = c.out.parentElement;
  if (!vb || !isReading(c.root) || !c.root.contains(vb) || !c.out.offsetHeight ||
      c.out.closest('[inert]') || document.querySelector(':modal')) return;
  const sel = getSelection(), s = sel && !sel.isCollapsed && c.out.contains(sel.anchorNode) ? sel.toString().trim() : '';
  const host = document.createElement('div');
  host.className = 'pv-rf'; host.style.display = 'contents';
  vb.append(host);
  let open = true;
  const close = (restoreFocus = true) => {
    if (!open) return;
    open = false;
    render(null, host); host.remove();
    c.dismissed();
    if (restoreFocus) restoreFindFocus(c.opener, c.out);
  };
  render(<RF c={c} init={s && !s.includes('\n') ? s : ''} onClose={close} />, host);
  if (open) focusFind(host.querySelector('.pv-fin'));
  if (open) return {
    close,
    focus: () => focusFind(host.querySelector('.pv-fin')),
    suspend: (hidden: boolean) => {
      if (hidden) host.remove();
      else if (!host.isConnected) vb.append(host);
    },
  };
  return undefined;
}
