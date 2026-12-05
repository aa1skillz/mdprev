import { assetBlob, hasAssets, inlineAssets, refsIn } from '../../lib/studio/assets';
import { cleanHtml, resolveVars, standaloneHtml, titleOf } from '../../lib/studio/export';
import { mermaidSvgForExport } from '../../lib/studio/mermaid';
import { download } from './studio-clipboard';
import type { ExportItem } from './export-menu';

interface DownloadOptions {
  fileName: string;
  withExt: (ext: string) => string;
  src: string;
  base: string | null;
  compact: boolean;
  docStyle: string;
  dtx: { css: string } | null;
  fullHtml: () => Promise<string>;
  loadHtmlCss: () => Promise<{ default: string } | null>;
  loadExportMore: () => Promise<typeof import('../../lib/studio/export-more')>;
  loadDocx: () => Promise<[typeof import('../../lib/studio/docx'), typeof import('../../lib/studio/raster')]>;
  say: (message: string) => void;
}

// The lazy builders use studio's helpers without splitting them into a shared initial chunk.
const helpers = { assetBlob, inlineAssets, refsIn, cleanHtml, standaloneHtml, titleOf, mermaidSvgForExport, download };

export function createStudioDownloadItems(options: DownloadOptions): ExportItem[] {
  const { fileName, src, compact, dtx, fullHtml, say } = options;
  const requested = (name: string, note = '') => say((compact ? 'Download requested · ' : 'DOWNLOADED ') + name + note);
  const appearance = () => ({
    vars: resolveVars((v) => getComputedStyle(document.documentElement).getPropertyValue(v)),
    extra: (dtx?.css ?? '') + (document.getElementById('pv-user-css')?.textContent ?? ''),
  });
  const files = () => import('./studio-export-files').then((m) => m.createExportFiles({ ...options, appearance, requested }, helpers));
  const failed = () => say('EXPORT FAILED');
  const render = (action: (f: Awaited<ReturnType<typeof files>>, html: string) => Promise<void>) => {
    void Promise.all([files(), fullHtml()]).then(([f, html]) => action(f, html)).catch(failed);
  };

  return [
    { group: 'Download', label: 'Download Markdown (.md)', hint: 'source text', run: () => { download(fileName, 'text/markdown', src); requested(fileName, hasAssets(src) ? ' · pasted images stay in this browser, use HTML to keep them' : ''); } },
    { group: 'Download', label: 'HTML (.html)', hint: 'one standalone page', run: () => { const snapshot = compact ? appearance() : undefined; render((f, html) => f.exportHtml(html, snapshot)); } },
    { group: 'Download', label: 'Word (.docx)', hint: 'tables, footnotes, images', run: () => { void files().then((f) => f.exportDocx()).catch(failed); } },
    { group: 'Download', label: 'EPUB (.epub)', hint: 'e-book', run: () => { render((f, html) => f.exportMore('epub', html)); } },
    { group: 'Download', label: 'LaTeX (.tex)', hint: 'common syntax', run: () => { void files().then((f) => f.exportMore('tex', '')).catch(failed); } },
    { group: 'Download', label: 'TextPack (.textpack)', hint: 'Markdown + images', run: () => { void files().then((f) => f.exportMore('textpack', '')).catch(failed); } },
  ];
}
export type StudioExportOptions = DownloadOptions & {
  appearance: () => { vars: ReturnType<typeof resolveVars>; extra: string };
  requested: (name: string, note?: string) => void;
};
export type StudioExportHelpers = typeof helpers;
