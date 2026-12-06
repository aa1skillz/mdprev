import { expect, test } from '@playwright/test';
import { openPhoneOutput, viewTab } from './helpers';

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test('phone dark mode yields dark paper and restores the saved light document theme', async ({ page }) => {
  const saved = { paper: '#f4ecd8', ink: '#2b2118', font: 'serif' };
  await page.addInitScript((theme) => {
    localStorage.setItem('mdprev-md', '# Notes\n\nA paragraph.');
    localStorage.setItem('mdprev-doc-theme', JSON.stringify(theme));
    localStorage.setItem('mdprev-theme', 'light');
  }, saved);
  await page.goto('/app/');
  await viewTab(page, 'Read').tap();
  const paper = page.locator('.pv-out');
  const light = 'rgb(244, 236, 216)';
  await expect(paper).toHaveCSS('background-color', light);
  const header = page.locator('.pv-compact:not([data-phone-static])');
  await header.getByRole('button', { name: 'Switch to dark theme' }).tap();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const dark = await page.evaluate(() => {
    const swatch = document.createElement('span');
    swatch.style.backgroundColor = 'var(--paper)';
    document.body.append(swatch);
    const color = getComputedStyle(swatch).backgroundColor;
    swatch.remove();
    return color;
  });
  expect(dark).not.toBe(light);
  await expect(paper).toHaveCSS('background-color', dark);
  await page.setViewportSize({ width: 768, height: 844 });
  await expect(paper).toHaveCSS('background-color', light);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(paper).toHaveCSS('background-color', dark);
  await header.getByRole('button', { name: 'Zen mode' }).tap();
  await expect(page.locator('.pv')).toHaveAttribute('data-zread', '1');
  await expect(paper).toHaveCSS('background-color', dark);
  await page.keyboard.press('Escape');
  await expect(page.locator('.pv')).not.toHaveAttribute('data-zen');

  await openPhoneOutput(page);
  await page.getByRole('button', { name: /^More formats/ }).tap();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'HTML (.html)' }).tap(),
  ]);
  expect((await (await download.createReadStream()).toArray()).join('')).toContain('--paper:#f4ecd8');
  await expect(page.locator('.pv-output-sheet')).toBeHidden();
  await header.getByRole('button', { name: 'Switch to light theme' }).tap();
  await expect(paper).toHaveCSS('background-color', light);
  expect(await page.evaluate(() => localStorage.getItem('mdprev-doc-theme'))).toBe(JSON.stringify(saved));
});

test('a wide phone table scrolls with clear edges', async ({ page }, info) => {
  await page.addInitScript(() => {
    localStorage.setItem('mdprev-md', '# Exam domains\n\n| Domain | Weight and priority | Approximate questions |\n| --- | --- | --- |\n| Agentic architecture and orchestration | Configuration and workflows | Interoperability & tooling |');
  });
  await page.goto('/app/');
  await viewTab(page, 'Read').tap();
  const table = page.locator('.pv-out .md-doc table');
  // A system text size increase makes all three columns exceed the viewport.
  await page.locator('html').evaluate((el) => { el.style.fontSize = '20px'; });
  await expect(table).toHaveCSS('background-image', 'none');
  await expect.poll(() => table.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeGreaterThan(0);
  expect(await table.evaluate((el) => el.scrollLeft)).toBe(0);
  const path = info.outputPath('wide-table-390.png');
  await table.screenshot({ path, scale: 'css' });
  await info.attach('390px table', { path, contentType: 'image/png' });
  await table.evaluate((el) => { el.scrollLeft = el.scrollWidth; });
  await expect.poll(() => table.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  await expect(table).toHaveCSS('background-image', 'none');
});
