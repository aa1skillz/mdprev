import type { RefObject } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { KEYS, readString, removeKey, writeString } from '../../lib/storage';
import { prepareAssets, withAssetUrls } from '../../lib/studio/assets';
import { blockExternalImages } from '../../lib/studio/guard';
import { ensureKatexCss } from '../../lib/studio/katex-css';
import { hasMermaid, openMermaidGate, resetMermaidGates, upgradeMermaid, wantAllMermaid } from '../../lib/studio/mermaid';
import type { FrontMatter } from '../../lib/studio/pipeline';
import { renderInWorker, type Rendered } from '../../lib/studio/render-client';
import { rewriteHtml } from '../../lib/studio/source';
import type { VaultCtx } from '../../lib/vault/preview';
import { enablePreviewCheckboxes, restorePreviewDetails, watchPreviewDetails } from './preview-dom';
import { morphChildren } from './HlChunk';

interface PreviewRenderOptions {
  src: string;
  documentVersion: RefObject<number>;
  base: string | null;
  baseRef: RefObject<string | null>;
  vault: VaultCtx | undefined;
  out: RefObject<HTMLDivElement | null>;
  doc: RefObject<HTMLElement | null>;
  canWrite: RefObject<boolean>;
  needsDom: boolean;
  readDark: () => boolean;
  paperKey: string;
  onHome: boolean;
  saveDraft: () => void;
  onHtml: () => void;
  onRemove: () => void;
}

export function usePreviewRender({ src, documentVersion, base, baseRef, vault, out, doc, canWrite, needsDom, readDark, paperKey, onHome, saveDraft, onHtml, onRemove }: PreviewRenderOptions) {
  const [html, setRenderedHtml] = useState('');
  const output = useRef('');
  const setHtml = (value: string) => { output.current = value; setRenderedHtml(value); };
  const [{ heads, deck }, setOutline] = useState<Pick<Rendered, 'heads' | 'deck'>>({ heads: [], deck: false });
  const [pvStale, setPvStale] = useState(false); // vừa đổi tài liệu, bản xem còn là của tài liệu cũ: ẩn nó và báo "Loading preview…" cho tới khi bản mới dựng xong
  const [fm, setFm] = useState<FrontMatter | null>(null);
  const [settled, setSettled] = useState(0);
  const seq = useRef(0);
  const rawHtml = useRef('');


  const [extBlocked, setExtBlockedState] = useState(() => readString(KEYS.mdExtBlock) === '1');
  const blockRef = useRef(extBlocked);
  blockRef.current = extBlocked;
  const setExtBlocked = (v: boolean) => { blockRef.current = v; setExtBlockedState(v); if (!canWrite.current) return; if (v) writeString(KEYS.mdExtBlock, '1'); else removeKey(KEYS.mdExtBlock); };
  /** HTML của worker → HTML hiển thị: link/ảnh tương đối theo nguồn, ảnh `asset:` thành blob URL, ảnh ngoài bị chặn nếu cần. */
  const finish = (h: string) => { const x = withAssetUrls(rewriteHtml(h, baseRef.current)); return blockRef.current ? blockExternalImages(x).html : x; };

  // ---- Mermaid: dựng khi khối cuộn tới gần (IntersectionObserver), hoặc đủ hết khi có chỗ cần HTML đầy đủ ----
  const mmDone = useRef<Promise<void>>(Promise.resolve());
  const runMermaid = (raw: string, my: number) => {
    const dark = readDark();
    mmDone.current = upgradeMermaid(raw, dark, { stale: () => my !== seq.current || dark !== readDark(), onUpdate: (h) => setHtml(finish(h)) });
  };
  // Debounce và consumer có nhu cầu ngay dùng chung một job cho mỗi revision.
  const completed = useRef(0);
  const completedSig = useRef(-1);
  const sig = documentVersion.current;
  const revision = useMemo(() => {
    const my = ++seq.current;
    let pending: Promise<void> | undefined;
    const render = async () => {
      const r = await renderInWorker(src, vault);
      if (my !== seq.current || sig !== documentVersion.current) return;
      await prepareAssets(r.html);
      if (my !== seq.current || sig !== documentVersion.current) return;
      rawHtml.current = r.html;
      setHtml(finish(r.html)); setFm(r.fm); setOutline(r);
      completed.current = my; completedSig.current = sig;
      setSettled(my); setPvStale(false);
      resetMermaidGates();
      runMermaid(r.html, my);
    };
    return { my, run: () => pending ??= render().catch((err) => {
      pending = undefined; // consumer kế tiếp có thể thử lại cùng revision sau lỗi Worker
      throw err;
    }) };
  }, [src, base, vault?.key, sig]);
  const current = completed.current === revision.my;
  const deferred = useRef(!needsDom);
  if (!needsDom) deferred.current = true;
  const awaiting = deferred.current && !current;
  const domHtml = needsDom && !awaiting ? html : undefined;

  const fullHtml = async (exact = false): Promise<string> => {
    try {
      await revision.run();
      if (seq.current === revision.my && hasMermaid(output.current)) {
        wantAllMermaid();
        let p: Promise<void>;
        do { p = mmDone.current; await p; } while (p !== mmDone.current && seq.current === revision.my);
      }
    } catch (err) {
      // Chỉ giữ bản dựng của cùng tài liệu khi Worker lỗi; vẫn cho phép retry.
      if (exact || completedSig.current !== sig || sig !== documentVersion.current) throw err;
    }
    // Gõ khi đang chờ Mermaid có thể đổi seq: chấp nhận bản gần nhất của cùng tài liệu.
    if ((exact && seq.current !== revision.my) || completedSig.current !== sig || sig !== documentVersion.current) throw new Error('Preview is not ready');
    return output.current;
  };

  useEffect(() => { if (domHtml !== undefined) onHtml(); }, [domHtml]);
  // Giữ trạng thái <details> khi HTML của bản xem được dựng lại.
  const openDetails = useRef(new Set<string>());
  useEffect(() => watchPreviewDetails(doc, openDetails), []);
  const committed = useRef<string | undefined>(undefined);
  const commitDom = (html: string) => {
    if (committed.current === html) return;
    const article = doc.current; if (!article) return;
    const tpl = document.createElement('template');
    tpl.innerHTML = onHome ? html.replace(/<h1(?=[\s>])([^>]*)>/g, '<div role="heading" aria-level="2" data-h1$1>').replace(/<\/h1>/g, '</div>') : html;
    // Blink đóng nhóm undo khi gỡ node trong document. Giữ lại các node cùng kiểu và cập nhật chữ tại chỗ.
    if (article.firstChild) morphChildren(article, tpl.content, onRemove, true);
    else article.append(tpl.content);
    restorePreviewDetails(doc, openDetails.current);
    committed.current = html;
  };
  useLayoutEffect(() => {
    if (domHtml === undefined) return;
    deferred.current = false;
    commitDom(domHtml);
  }, [domHtml]);
  useEffect(() => {
    const print = () => { if (completed.current === seq.current) commitDom(output.current); };
    window.addEventListener('beforeprint', print);
    return () => window.removeEventListener('beforeprint', print);
  }, []);
  useEffect(() => { if (domHtml !== undefined) return enablePreviewCheckboxes(doc.current); }, [domHtml]);
  // ---- render bản xem sau khi ngừng gõ; bỏ kết quả cũ nếu đã có lần gõ mới hơn ----
  const debounce = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    saveDraft();
    const id = debounce.current = setTimeout(() => {
      void revision.run().catch(() => {
        if (revision.my === seq.current) { setSettled(revision.my); setPvStale(false); }
      });
    }, 160);
    return () => clearTimeout(id);
  }, [revision]);

  // Mở Read/Split cần revision mới ngay; dùng chung job với debounce/export.
  useEffect(() => {
    if (!needsDom || current) return;
    clearTimeout(debounce.current);
    void revision.run().catch(() => {
      if (revision.my === seq.current) { setSettled(revision.my); setPvStale(false); }
    });
  }, [needsDom]);

  // Dựng lại sơ đồ từ HTML gốc khi đổi nền đọc hoặc theme giao diện.
  const refreshMermaid = () => {
    if (completed.current !== seq.current || !hasMermaid(rawHtml.current)) return;
    const my = seq.current;
    setHtml(finish(rawHtml.current));
    runMermaid(rawHtml.current, my);
  };
  useEffect(refreshMermaid, [paperKey]);
  useEffect(() => {
    const mo = new MutationObserver(refreshMermaid);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => mo.disconnect();
  }, []);
  useEffect(() => { // khối Mermaid trong bản xem: mở cổng khi cách màn hình dưới ~1 trang
    const d = doc.current, root = out.current;
    if (!d || !domHtml || !hasMermaid(domHtml)) return;
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { const l = (e.target as HTMLElement).dataset['line']; if (l) openMermaidGate(l); io.unobserve(e.target); } }), { root, rootMargin: '100% 0px' });
    d.querySelectorAll('.cb[data-mermaid]').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [domHtml]);

  useEffect(() => { if (html.includes('class="katex')) void ensureKatexCss(); }, [html]);

  const allowImages = () => { setExtBlocked(false); setHtml(finish(rawHtml.current)); runMermaid(rawHtml.current, seq.current); };
  const blockedN = useMemo(() => (extBlocked ? (html.match(/class="md-img-blocked"/g)?.length ?? 0) : 0), [html, extBlocked]);
  const staleDoc = pvStale || completedSig.current !== sig;
  return { html: staleDoc ? '' : html, domHtml, heads, deck: !staleDoc && deck, outlineHeads: staleDoc ? [] : heads, fm: staleDoc ? null : fm, busy: settled !== revision.my, pvStale: needsDom && (pvStale || awaiting), setPvStale, openDetails, fullHtml, commitDom, setExtBlocked, allowImages, blockedN };
}
