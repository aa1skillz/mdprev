import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { ready, viewTab } from './helpers';

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });

const code = [
  'response = client.messages.create(',
  '    model="reader",',
  '    messages=conversation_history_with_a_long_identifier_for_wrapping,',
  '    max_tokens=4096,',
  ')',
].join('\n');
const notes = 'A reader can follow the result of each step before moving on to the next. '.repeat(3);
const markdown = [
  '# The agent loop',
  'The canonical loop begins with a request to the model.',
  '```python\n' + code + '\n```',
  ...Array<string>(12).fill(notes),
  '## Handling the response',
  ...Array<string>(12).fill(notes),
  '## Finishing the run',
  ...Array<string>(4).fill(notes),
].join('\n\n');

async function openZenRead(page: Page, navMode: 'auto' | 'always' | 'hidden' = 'auto', source = markdown) {
  await page.addInitScript(({ navMode, source }) => {
    localStorage.setItem('mdprev-md', source);
    localStorage.setItem('mdprev-md-nav-mode', navMode);
    sessionStorage.setItem('mdprev-zen-phone-tip', '1');
  }, { navMode, source });
  await page.goto('/app/');
  await ready(page);
  await viewTab(page, 'Read').tap();
  await page.getByRole('button', { name: 'Zen mode', exact: true }).tap();
  await expect(page.locator('.pv')).toHaveAttribute('data-zread', '1');
  await expect(page.getByRole('button', { name: 'Write in Zen', exact: true })).toBeVisible();
}

async function capture(page: Page, name: string) {
  const dir = process.env['E2E_ZEN_READ_PHONE_SCREENSHOTS'];
  if (dir) await page.screenshot({ path: join(dir, name + '.png'), scale: 'css' });
}

test('Zen Read wraps highlighted code and keeps the settings button in the dock', async ({ page }) => {
  await openZenRead(page);
  const preview = page.locator('.pv-out');
  const block = preview.locator('.cb').first();
  const pre = block.locator('pre');
  const header = block.locator('.cb-h');
  await expect(header).toContainText('PYTHON');
  await expect(pre).toHaveClass(/astro-code/);
  await expect(pre).toHaveCSS('background-image', 'none');
  await expect(pre).toHaveCSS('white-space', 'pre-wrap');
  const sizes = await pre.evaluate((el) => ({
    clientWidth: el.clientWidth, scrollWidth: el.scrollWidth, paddingTop: parseFloat(getComputedStyle(el).paddingTop),
  }));
  expect(sizes.scrollWidth).toBe(sizes.clientWidth);
  expect(sizes.paddingTop).toBeLessThanOrEqual(6);
  const headerHeight = (await header.boundingBox())!.height;
  expect(headerHeight).toBeGreaterThanOrEqual(28);
  expect(headerHeight).toBeLessThanOrEqual(32);

  const dock = page.locator('.zc-top .zc-split');
  const settings = page.getByRole('button', { name: 'Zen settings', exact: true });
  await expect(settings).toHaveCount(1);
  await expect(dock.getByRole('button', { name: 'Zen settings', exact: true })).toBeVisible();
  await expect(dock.locator('.pv-section-current')).toHaveText(/^\d+%$/);
  await expect(dock.getByRole('button', { name: 'Read', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const dockBox = (await dock.boundingBox())!;
  const settingsBox = (await settings.boundingBox())!;
  expect(settingsBox.y).toBeGreaterThan(dockBox.y);
  expect(settingsBox.y + settingsBox.height).toBeLessThan(dockBox.y + dockBox.height);
  expect(settingsBox.y).toBeGreaterThan(844 - 80);
  expect(Math.min(settingsBox.width, settingsBox.height)).toBeGreaterThanOrEqual(44);
  await capture(page, '01-zen-code');

  const copy = block.getByRole('button', { name: 'Copy code' });
  await copy.tap();
  await expect(copy).toHaveAttribute('data-done');
});

test('navigator jumps, lives inside the dock and yields to Find and Outline at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await openZenRead(page);
  const nav = page.getByRole('navigation', { name: 'Section navigation' });
  const current = nav.locator('.pv-section-current');
  const next = nav.getByRole('button', { name: 'Next section' });
  const dock = page.locator('.zc-top .zc-split');
  await expect(current).toHaveText(/^\d+%$/);
  const exit = dock.getByRole('button', { name: 'Exit Zen', exact: true });
  const exitBox = (await exit.boundingBox())!;
  const dockBounds = (await dock.boundingBox())!;
  expect(exitBox.width).toBe(36);
  expect(dockBounds.x).toBeGreaterThanOrEqual(0);
  expect(dockBounds.x + dockBounds.width).toBeLessThanOrEqual(320);
  expect(exitBox.y).toBeGreaterThanOrEqual(dockBounds.y);
  expect(exitBox.y + exitBox.height).toBeLessThanOrEqual(dockBounds.y + dockBounds.height);
  expect(exitBox.x).toBeGreaterThanOrEqual(dockBounds.x);
  expect(exitBox.x + exitBox.width).toBeLessThanOrEqual((await nav.boundingBox())!.x);
  await expect(current).toHaveAttribute('aria-label', 'Open Outline: The agent loop');
  await next.tap();
  await expect(current).toHaveAttribute('aria-label', 'Open Outline: Handling the response');
  const heading = page.locator('#handling-the-response');
  const preview = page.locator('.pv-out');
  await expect.poll(async () => (await heading.boundingBox())!.y - (await preview.boundingBox())!.y).toBeCloseTo(24, 0);
  const navBox = (await nav.boundingBox())!;
  const dockBox = (await dock.boundingBox())!;
  // một pill duy nhất: ‹ tiến độ › nằm trong dock, không còn thanh riêng xếp chồng
  expect(navBox.y).toBeGreaterThanOrEqual(dockBox.y);
  expect(navBox.y + navBox.height).toBeLessThanOrEqual(dockBox.y + dockBox.height + 1);
  expect(navBox.x).toBeGreaterThanOrEqual(dockBox.x);
  expect(navBox.x + navBox.width).toBeLessThanOrEqual(dockBox.x + dockBox.width);
  await capture(page, '02-dock-visible');

  await current.tap();
  const outline = page.getByRole('dialog', { name: 'Outline', exact: true });
  await expect(outline).toBeVisible();
  await expect(nav).toBeVisible(); // dock đứng yên, Outline mở phía trên
  await page.keyboard.press('Escape');
  await expect(outline).toBeHidden();
  await expect(nav).toBeVisible();
  await page.keyboard.press('Control+f');
  await expect(page.getByRole('textbox', { name: 'Find', exact: true })).toBeVisible();
  await expect(nav).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(nav).toBeVisible();
  await page.evaluate(() => document.documentElement.setAttribute('data-kb', ''));
  await expect(nav).toBeHidden();
  await page.evaluate(() => document.documentElement.removeAttribute('data-kb'));
  await expect(nav).toBeVisible();
  await exit.tap();
  await expect(page.locator('.pv')).not.toHaveAttribute('data-zen');
});

test('downward scroll clears the dock and navigator until reverse scroll or a tap', async ({ page, browserName }) => {
  await openZenRead(page, 'always');
  const dock = page.locator('.zc-top .zc-split');
  const nav = page.getByRole('navigation', { name: 'Section navigation' });
  const out = page.locator('.pv-out');
  const viewport = await out.boundingBox();
  const scroll = async (delta: number) => {
    if (browserName !== 'webkit') { await page.mouse.wheel(0, delta); return; }
    // Playwright mobile WebKit has no mouse wheel or swipe API. Give the scroller
    // the same touch intent, then change its native scroll position.
    await out.dispatchEvent('touchmove');
    await out.evaluate((el, dy) => { el.scrollTop += dy; }, delta);
  };
  await page.mouse.move(45, 420);
  await expect(nav).toBeVisible();
  await scroll(620);
  await expect(dock).toBeHidden();
  await expect(nav).toBeHidden();
  expect(await out.boundingBox()).toEqual(viewport);
  expect(await page.evaluate(() => document.elementFromPoint(195, 805)?.closest('.pv-out') !== null)).toBe(true);
  await capture(page, '03-dock-hidden');

  await scroll(-60);
  await expect(dock).toBeVisible();
  await expect(nav).toBeVisible();
  await scroll(120);
  await expect(dock).toBeHidden();
  await out.tap({ position: { x: 32, y: 200 } });
  await expect(dock).toBeVisible();
  await expect(nav).toBeVisible();
});

test('navigator respects Hidden and its Outline fallback fits at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await openZenRead(page, 'hidden');
  const nav = page.locator('.pv-section-nav');
  await expect(nav).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Open outline', exact: true })).toBeVisible();
  const dock = page.locator('.zc-top .zc-split');
  const progress = dock.locator('.zc-phone-value');
  await expect(progress).toBeVisible();
  await expect(progress).toHaveText(/^\d+%$/);
  const dockBox = (await dock.boundingBox())!;
  expect(dockBox.x).toBeGreaterThanOrEqual(8);
  expect(dockBox.x + dockBox.width).toBeLessThanOrEqual(312);
});

test('navigator stays out of headingless documents', async ({ page }) => {
  await openZenRead(page, 'always', 'A document without headings.');
  const nav = page.locator('.pv-section-nav');
  await expect(page.locator('.md-doc')).toHaveText('A document without headings.');
  await expect(nav).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Open outline', exact: true })).toHaveCount(0);
});
