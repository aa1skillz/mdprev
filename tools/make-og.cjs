// Sinh ảnh 1200 × 630 bằng Chromium: node tools/make-og.cjs (home và guide).
// node tools/make-og.cjs --pages  # guide và các ảnh riêng của trang
// node tools/make-og.cjs public/og-foo.png 'Tiêu đề <em>nghiêng</em>' 'Dòng phụ'
const { chromium } = require('@playwright/test');
const { resolve } = require('node:path');
const { readFileSync } = require('node:fs');
const wordmark = require('../src/components/brand-wordmark.json');

const logo = `<svg viewBox="${wordmark.viewBox}" role="img" aria-label="mdprev">
  <g fill="currentColor" fill-rule="evenodd" transform="${wordmark.transform}">
    ${wordmark.paths.map(({ d, transform }) => `<path d="${d}"${transform ? ` transform="${transform}"` : ''}/>`).join('')}
  </g>
</svg>`;
const font = (name) => 'data:font/woff2;base64,' + readFileSync(resolve(__dirname, './fonts', name)).toString('base64');
const HOME = ['public/og.png', 'Markdown editor.<br><em>Your files stay here.</em>', 'Live preview and Zen. Install to work offline.', 'mdprev.space', 'home'];
const GUIDE = ['public/og-guide.png', 'Export Markdown<br><em>in more formats.</em>', 'PDF, Word, HTML, EPUB, LaTeX, TextPack and slides.', 'Guide · Export', 'guide'];
const PAGES = [
  GUIDE,
  ['public/og-features.png', 'What paid editors charge for, <em>free here.</em>', 'Password links, vault to site, Zen, slides. In your browser.', 'Features'],
  ['public/og-vault-site.png', 'Publish a Markdown vault <em>as a static site.</em>', '[[wikilinks]], backlinks, hover previews. Opens from disk.', 'Guide'],
  ['public/og-share-password.png', 'Share a Markdown document <em>with a password.</em>', 'Encrypted on your device before the link exists.', 'Guide'],
];
const html = (headline, sub, label, variant = 'page') => `<!doctype html><html lang="en"><meta charset="utf-8"><style>
@font-face{font-family:N;src:url(${font('newsreader-latin-400-normal.woff2')}) format('woff2')}
@font-face{font-family:N;src:url(${font('newsreader-latin-400-italic.woff2')}) format('woff2');font-style:italic}
@font-face{font-family:M;src:url(${font('jetbrains-mono-latin-400-normal.woff2')}) format('woff2')}
@font-face{font-family:B;src:url(${font('be-vietnam-pro-latin-400-normal.woff2')}) format('woff2')}
*{box-sizing:border-box}
body{margin:0;width:1200px;height:630px;padding:56px 68px 52px;background:#f8f7f2;color:#231f1c;display:grid;grid-template-rows:auto 1fr auto;box-shadow:inset 0 11px #5e3f7c}
.stamp{display:flex;justify-content:space-between;align-items:center;gap:16px}
.stamp svg{width:388px;height:84px}
.stamp span{font:23px M,monospace}
h1{margin:18px 0 0;align-self:center;font:400 107px/.94 N,Georgia,serif;letter-spacing:-.046em}
em{color:#5e3f7c}
p{border-top:2px solid #5e3f7c;padding-top:18px;margin:0;font:38px/1.25 B,system-ui,sans-serif}
.guide{background:#5e3f7c;color:#fcfcfc;box-shadow:inset 0 11px #c4aae4}
.guide em{color:#e8d9f1}
.guide p{border-color:#c4aae4}
.page h1{font-size:84px}
.page p{font-size:30px}
</style><body class="${variant}"><div class="stamp">${logo}<span>${label}</span></div><h1>${headline}</h1><p>${sub}</p></body></html>`;

const [out, headline = HOME[1], sub = HOME[2]] = process.argv.slice(2);
const jobs = out === '--pages' ? PAGES : out ? [[out, headline, sub, HOME[3]]] : [HOME, GUIDE];
(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
    for (const [path, title, line, label, variant] of jobs) {
      await page.setContent(html(title, line, label, variant));
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path });
      console.log(path);
    }
  } finally {
    await browser.close();
  }
})();
