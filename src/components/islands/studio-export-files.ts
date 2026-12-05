import type { StudioExportHelpers, StudioExportOptions } from './studio-export';

export function createExportFiles(
  { withExt, src, base, compact, docStyle, loadHtmlCss, loadExportMore, loadDocx, say, appearance, requested }: StudioExportOptions,
  { assetBlob, inlineAssets, refsIn, cleanHtml, standaloneHtml, titleOf, mermaidSvgForExport, download }: StudioExportHelpers,
) {
  async function exportHtml(html: string, snapshot: ReturnType<StudioExportOptions['appearance']> | undefined) {
    const n = withExt('html');
    try {
      const inlined = inlineAssets(html);
      const css = loadHtmlCss();
      const bodyHtml = await inlined;
      const options = { title: titleOf(src), bodyHtml, docStyle, ...(snapshot ?? appearance()) };
      const style = await css;
      if (!style) { say('EXPORT FAILED'); return; }
      download(n, 'text/html', standaloneHtml({ ...options, css: style.default }));
      requested(n);
    } catch { say('EXPORT FAILED'); }
  }
  /** EPUB, LaTeX, TextPack: bộ dựng chỉ nạp khi bấm. */
  async function exportMore(k: 'epub' | 'tex' | 'textpack', html: string) {
    say('BUILDING…');
    try {
      const m = await loadExportMore();
      const r = await m.exportMore(k, { src, html, title: titleOf(src), base, localOnly: compact, stem: withExt('x').slice(0, -2) }, { cleanHtml, inlineAssets, assetBlob, refsIn, mermaidSvg: mermaidSvgForExport });
      download(r.name, r.type, r.data); requested(r.name, r.note ? ' · ' + r.note : '');
    } catch { say('EXPORT FAILED'); }
  }
  /** Word: thư viện docx và bộ chuyển chỉ nạp khi bấm. Ảnh `asset:` lấy từ IndexedDB, ảnh web qua fetch (CORS), sơ đồ Mermaid dựng lại thành PNG. */
  async function exportDocx() {
    say('BUILDING DOCX…');
    try {
      const [{ docxBlob }, raster] = await loadDocx();
      const image = async (u: string) => {
        if (u.startsWith('asset:')) { const b = await assetBlob(u.slice(6)); return b ? raster.imageForDocx(b) : null; }
        const abs = base && !/^[a-z][a-z0-9+.-]*:/i.test(u) ? new URL(u, base).href : u;
        if (compact || !/^https?:/i.test(abs)) return null;
        const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 10000);
        try { const r = await fetch(abs, { mode: 'cors', credentials: 'omit', signal: ctl.signal }); return r.ok ? raster.imageForDocx(await r.blob()) : null; } catch { return null; } finally { clearTimeout(tm); }
      };
      const diagram = async (source: string) => { const svg = await mermaidSvgForExport(source); return svg ? raster.svgForDocx(svg) : null; };
      const blob = await docxBlob(src, { image, diagram, title: titleOf(src) });
      const n = withExt('docx');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = n; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      requested(n);
    } catch { say('COULD NOT BUILD DOCX'); }
  }

  return { exportHtml, exportMore, exportDocx };
}
