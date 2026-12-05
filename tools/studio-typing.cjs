// Chromium, Split, 5.000 dòng. Đo từ keydown thật tới khung hình sau paint.
const { chromium } = require('@playwright/test');

async function main() {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
    await page.addInitScript(() => {
      localStorage.setItem('mdprev-md', Array.from({ length: 5000 }, (_, i) => 'Line ' + (i + 1)).join('\n'));
    });
    await page.goto((process.argv[2] || 'http://127.0.0.1:4340') + '/app/');
    const ta = page.locator('textarea.ed-ta');
    await page.locator('.pv-split[data-view="split"]').waitFor();
    await ta.focus();
    await page.waitForFunction(() => document.querySelector('.md-doc')?.textContent.includes('Line 5000'));
    await ta.press('Control+Home');
    await page.evaluate(() => document.fonts.ready);
    const samples = [];
    for (let i = 0; i < 120; i++) {
      await page.evaluate(() => {
        window.measured = new Promise(resolve => {
          document.addEventListener('keydown', e => {
            requestAnimationFrame(() => requestAnimationFrame(() => resolve(performance.now() - e.timeStamp)));
          }, { once: true });
        });
      });
      await ta.press('a');
      const latency = await page.evaluate(() => window.measured);
      if (i >= 20) samples.push(latency);
    }
    if (!(await ta.inputValue()).startsWith('a'.repeat(120) + 'Line 1\n')) throw new Error('Textarea did not receive the 120 keystrokes');
    samples.sort((a, b) => a - b);
    console.log(JSON.stringify({ chromium: browser.version(), lines: 5000, samples: samples.length, p50_ms: samples[49], p95_ms: samples[94] }));
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
