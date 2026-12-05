import { enterZen } from './helpers';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { fileMenu, inspectorToggle, ready, viewTab } from './helpers';

const DOC = '# One\n\nBody\n\n---\n\n## Two\n\nText';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const editor = (page: Page) => page.locator('.ed-ta');

async function openDoc(page: Page, path = '/app/') {
  await page.addInitScript((md) => localStorage.setItem('mdprev-md', md), DOC);
  await page.goto(path);
  await ready(page);
}

async function pressInside(page: Page, surface: Locator, key: string) {
  await page.keyboard.press(key);
  expect(await surface.evaluate((el) => el.contains(document.activeElement))).toBe(true);
}

async function present(page: Page) {
  if (!(await button(page, 'Present').isVisible())) await fileMenu(page).click();
  await button(page, 'Present').click();
  return page.getByRole('dialog', { name: 'Slides', exact: true });
}

test('home: typing across the cold editor handoff preserves order and theme', async ({ page }) => {
  await page.addInitScript(() => {
    const locks = navigator.locks;
    const release = new Promise<void>((resolve) => window.addEventListener('release-test-lock', () => resolve(), { once: true }));
    const request = locks.request;
    locks.request = (name: string, ...args: unknown[]) => name === 'mdprev-editor'
      ? release.then(() => Reflect.apply(request, locks, [name, ...args]))
      : Reflect.apply(request, locks, [name, ...args]);
  });
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/MarkdownStudio.*.js', async (route) => {
    await gate;
    await route.continue();
  });
  await page.goto('/');
  await ready(page);
  const html = page.locator('html');
  const theme = await html.getAttribute('data-theme');
  try {
    await page.keyboard.type('draft');
    await expect(html).toHaveAttribute('data-studio', 'loading');
  } finally { release(); }
  try {
    await expect(editor(page)).toBeAttached();
    await expect(html).toHaveAttribute('data-studio', 'ready');
    await page.keyboard.type(' ');
    await expect.soft(editor(page)).not.toBeFocused({ timeout: 1000 });
  } finally {
    await page.evaluate(() => window.dispatchEvent(new Event('release-test-lock')));
  }
  await expect(editor(page)).toBeFocused();
  await page.keyboard.type('ready');
  await expect.soft(editor(page)).toHaveValue('draft ready', { timeout: 2000 });
  expect.soft(await editor(page).evaluate((el: HTMLTextAreaElement) => el.selectionStart)).toBe(11);
  expect(await html.getAttribute('data-theme')).toBe(theme);
});

test('home: welcome accepts the first key before the island hydrates', async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/HomeStudio.*.js', async (route) => {
    await gate;
    await route.continue();
  });
  try {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.studio-facade .welcome')).toBeVisible();
    await page.keyboard.type('H');
  } finally { release(); }
  await expect(editor(page)).toHaveValue('H');
  await expect(editor(page)).toBeFocused();
});

test('home: Zen keeps a single accessible h1', async ({ page }) => {
  await openDoc(page, '/');
  await enterZen(page);
  await expect(page.locator('.pv')).toHaveAttribute('data-zen', '1');
  await expect.soft(page.locator('h1')).toHaveCount(1, { timeout: 2000 });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Online Markdown editor and viewer');
});

test.describe('touch sheets', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('File and View options keep focus through sheet changes and restore the File trigger', async ({ page }) => {
    await openDoc(page);
    await fileMenu(page).click();
    const file = page.locator('.pv-menu-file');
    await pressInside(page, file, 'Tab');
    await pressInside(page, file, 'Shift+Tab');
    await pressInside(page, file, 'Shift+Tab');
    await file.getByRole('button', { name: 'View options' }).click();
    const view = page.locator('.pv-menu-view');
    await pressInside(page, view, 'Shift+Tab');
    await pressInside(page, view, 'Tab');
    await page.keyboard.press('Escape');
    await expect(view).toBeHidden();
    await expect(fileMenu(page)).toBeFocused();
  });

  test('Documents traps reverse Tab and closes back to its trigger', async ({ page }) => {
    await openDoc(page);
    const trigger = page.getByRole('button', { name: /, Documents$/ });
    await trigger.click();
    const sheet = page.getByRole('dialog', { name: 'Documents' });
    await expect(sheet.getByRole('button', { name: 'Back to document' })).toBeFocused();
    await pressInside(page, sheet, 'Shift+Tab');
    await pressInside(page, sheet, 'Tab');
    await expect(sheet.getByRole('button', { name: 'Back to document' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(trigger).toBeFocused();
    await page.getByRole('button', { name: 'Outline', exact: true }).click();
    const inspector = page.getByRole('dialog', { name: 'Inspector' });
    await expect(inspector).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(inspector).toBeHidden();
  });

  test('Zen Hidden allows a touch exit', async ({ page }) => {
    await openDoc(page);
    await enterZen(page, { touch: true });
    const settings = button(page, 'Zen settings');
    await settings.tap();
    await button(page, 'Hidden').tap();
    if (await settings.getAttribute('aria-expanded') === 'true') await settings.tap();
    const exit = page.locator('.zc-top.zc-ghost').getByRole('button', { name: 'Exit Zen' });
    expect(await exit.evaluate((el) => getComputedStyle(el).pointerEvents)).not.toBe('none');
    expect(await exit.evaluate((el: HTMLElement) => Math.min(el.offsetWidth, el.offsetHeight))).toBeGreaterThanOrEqual(44);
    await exit.tap();
    await expect(page.locator('.pv')).not.toHaveAttribute('data-zen', '1');
  });

  test('Inspector covers the editor without allowing a hidden edit and Outline jumps back', async ({ page }) => {
    await openDoc(page);
    const phone = (page.viewportSize()?.width ?? 900) <= 640;
    if (phone) {
      await editor(page).blur();
      await page.getByRole('button', { name: 'Outline', exact: true }).click();
    } else await inspectorToggle(page).click();
    const outline = page.getByRole(phone ? 'dialog' : 'complementary', { name: 'Inspector' }).getByRole('button', { name: /Two/ });
    await outline.focus();
    await page.keyboard.press('Tab');
    await page.keyboard.type('X');
    await expect(editor(page)).toHaveValue(DOC, { timeout: 2000 });
    await outline.click();
    await expect(editor(page)).toBeFocused();
    expect(await editor(page).evaluate((el: HTMLTextAreaElement) => el.selectionStart)).toBe(DOC.indexOf('## Two'));
  });

  test('failed browser save remains readable and can download Markdown during mobile editing', async ({ page }) => {
    await openDoc(page);
    await page.evaluate(() => {
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key: string, value: string) {
        if (key === 'mdprev-md' && value.includes('Unsaved')) throw new DOMException('full', 'QuotaExceededError');
        setItem.call(this, key, value);
      };
    });
    await editor(page).press('Control+End');
    await page.keyboard.type(' Unsaved');
    await editor(page).evaluate((t: HTMLTextAreaElement) => t.setSelectionRange(3, 6));
    const before = await editor(page).elementHandle();
    const message = page.getByRole('alert').filter({ hasText: /Not saved.*browser storage/i });
    await expect(message).toBeVisible();
    await expect(message).toHaveCount(1);
    const alert = await message.elementHandle();
    await expect(editor(page)).toBeFocused();
    const bounds = (await page.locator('.pv-save-error').boundingBox())!;
    const tools = (await page.locator('.pv-keys').boundingBox())!;
    expect.soft(bounds.x + bounds.width).toBeLessThanOrEqual(390);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(tools.y);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download copy' }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/\.md$/);
    expect(await readFile(await download.path(), 'utf8')).toBe(DOC + ' Unsaved');
    await expect(editor(page)).toBeFocused();
    expect(await editor(page).evaluate((t: HTMLTextAreaElement, node) => [t === node, t.selectionStart, t.selectionEnd], before)).toEqual([true, 3, 6]);
    await expect(message).toBeVisible();
    await page.getByRole('button', { name: 'Done editing' }).click();
    await expect(page.locator('.pv-save-error').getByRole('button', { name: 'Export Markdown' })).toBeVisible();
    expect(await message.evaluate((el, node) => el === node, alert)).toBe(true);
    await expect(page.locator('.pv-save-error')).toHaveCSS('position', 'static');
    await editor(page).fill(DOC + ' Saved');
    await expect(message).toBeHidden();
  });
});

test('Present Grid commits the slide selected by an arrow key and restores focus', async ({ page }) => {
  await openDoc(page);
  const slides = await present(page);
  const grid = slides.getByRole('button', { name: 'Grid' });
  await grid.click();
  await page.keyboard.press('ArrowRight');
  await expect(slides.locator('.sl-thumb[aria-current="true"]')).toContainText('2');
  await page.keyboard.press('Enter');
  await expect(slides.locator('.sl-count')).toHaveText('2 / 2', { timeout: 2000 });
  await expect(grid).toBeFocused();
});

test('Present shortcuts fit 320px, trap Tab and scroll when the viewport is short', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await openDoc(page);
  const slides = await present(page);
  const trigger = slides.getByRole('button', { name: 'Slide shortcuts' });
  await trigger.click();
  const help = page.getByRole('dialog', { name: 'Slide shortcuts', exact: true });
  await expect(help).toBeVisible();
  const box = (await help.boundingBox())!;
  expect.soft(box.x).toBeGreaterThanOrEqual(0);
  expect.soft(box.x + box.width).toBeLessThanOrEqual(320);
  await pressInside(page, help, 'Tab');
  await pressInside(page, help, 'Tab');
  await pressInside(page, help, 'Shift+Tab');
  await page.setViewportSize({ width: 667, height: 375 });
  await page.keyboard.press('PageDown');
  await expect.poll(() => help.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await expect(help).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(slides.locator('.sl-count')).toHaveText('1 / 2');
});
