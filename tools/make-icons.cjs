// Sinh favicon PNG/ICO, apple-touch và PWA PNG. Chạy python3 tools/make-brand.py trước.
const { chromium } = require('@playwright/test');
const fs = require('node:fs');
const mark = require('../src/components/brand-mark.json');

const favicon = fs.readFileSync('public/favicon.svg', 'utf8');
const markPaths = mark.paths.map(({ d, transform }) => `<path d="${d}" transform="${transform}"/>`).join('');
const appIcon = (radius, inset, scale) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${mark.viewBox}">
  <rect width="32" height="32" rx="${radius}" fill="#5e3f7c"/>
  <g fill="#fcfcfc" fill-rule="evenodd" transform="translate(${inset} ${inset}) scale(${scale})">${markPaths}</g>
</svg>`;
const rounded = appIcon(5, 2.72, 0.83);
const maskable = appIcon(0, 4.48, 0.72);
const jobs = [
  ['public/favicon-32.png', 32, favicon],
  ['public/favicon-48.png', 48, favicon], // Google chỉ lấy favicon có cạnh là bội của 48px
  ['public/app/icons/icon-192.png', 192, rounded],
  ['public/app/icons/icon-512.png', 512, rounded],
  ['public/app/icons/maskable-512.png', 512, maskable],
  ['public/app/icons/apple-180.png', 180, appIcon(0, 2.72, 0.83)], // iOS tự bo góc
];
(async () => {
  const browser = await chromium.launch();
  try {
    for (const [out, size, svg] of jobs) {
      const page = await browser.newPage({ viewport: { width: size, height: size }, colorScheme: 'light' });
      const uri = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
      await page.setContent(`<body style="margin:0"><img style="display:block" src="${uri}" width="${size}" height="${size}"></body>`);
      await page.locator('img').evaluate((img) => img.decode());
      await page.screenshot({ path: out, omitBackground: true });
      await page.close();
      console.log(out);
    }
  } finally {
    await browser.close();
  }
  // Một ảnh PNG 48px bọc trong ICO cho trình thu thập tìm /favicon.ico trực tiếp.
  const png = fs.readFileSync('public/favicon-48.png');
  const header = Buffer.alloc(22);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  header[6] = 48;
  header[7] = 48;
  header.writeUInt16LE(1, 10);
  header.writeUInt16LE(32, 12);
  header.writeUInt32LE(png.length, 14);
  header.writeUInt32LE(header.length, 18);
  fs.writeFileSync('public/favicon.ico', Buffer.concat([header, png]));
  console.log('public/favicon.ico');
})();
