import { expect, test, type Page } from '@playwright/test';
import { enterZen, fileMenu, phoneInspectorClose, viewTab } from './helpers';

const draft = '# Reader\n\n' + 'A line in the field notebook.\n\n'.repeat(120);

async function openFromFile(page: Page, name: string) {
  await fileMenu(page).tap();
  await page.getByRole('dialog', { name: 'File', exact: true }).getByRole('button', { name, exact: true }).tap();
}

const scrollY = (page: Page) => page.evaluate(() => window.scrollY);
const about = (page: Page) => page.locator('#about');

async function expectHomePosition(page: Page, before: number) {
  await expect.poll(() => scrollY(page)).toBe(before);
  await expect(about(page)).toBeVisible();
  await expect(about(page)).not.toBeInViewport();
}

for (const [width, height] of [[390, 844], [360, 740]] as const) test.describe(`home ${width}×${height}`, () => {
  test.use({ viewport: { width, height }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });

  test.beforeEach(async ({ page }) => {
    await page.addInitScript((md) => localStorage.setItem('mdprev-md', md), draft);
    await page.goto('/');
    await expect(fileMenu(page)).toBeVisible();
  });

  for (const reading of [false, true]) test(`${reading ? 'Read' : 'Edit'} → Zen → exit keeps About below the viewport`, async ({ page }) => {
    if (reading) await viewTab(page, 'Read').tap();
    const before = await scrollY(page);
    await enterZen(page, { touch: true });
    const exit = page.getByRole('button', { name: 'Exit Zen', exact: true });
    await expect(exit).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(exit).toBeHidden();
    if (!reading) await expect(page.locator('.pv-keys')).toBeVisible();
    await expectHomePosition(page, before);
  });

  test('Present → Esc keeps the home document stationary', async ({ page, browserName }) => {
    const before = await scrollY(page);
    await openFromFile(page, 'Present');
    const slides = page.locator('.sl');
    await expect(slides).toBeFocused();
    await expect(page.locator('dialog.sl-modal:modal')).toHaveCount(1);
    await expect(page.locator('html')).toHaveCSS('overflow-y', 'hidden');
    if (browserName === 'chromium') {
      // Mobile WebKit does not implement Playwright mouse.wheel.
      await page.mouse.move(width / 2, height - 8);
      await page.mouse.wheel(0, 160);
      await page.waitForTimeout(250);
    }
    await page.keyboard.press('Escape');
    await expect(slides).toBeHidden();
    await expectHomePosition(page, before);
  });

  test('Zen Read preserves an existing document offset', async ({ page }) => {
    await viewTab(page, 'Read').tap();
    const before = await page.evaluate(() => {
      window.scrollTo({ top: 16, behavior: 'instant' });
      return window.scrollY;
    });
    expect(before).toBe(16);
    await enterZen(page, { touch: true });
    await expect(page.getByRole('button', { name: 'Exit Zen', exact: true })).toBeVisible();
    await expect(about(page)).toBeHidden();
    await expect(page.locator('html')).toHaveCSS('overflow-y', 'hidden');
    expect(await scrollY(page)).toBe(before);
    const frame = (await page.locator('.pv[data-zen]').boundingBox())!;
    expect(frame.y).toBe(0);
    expect(frame.height).toBe(height);
    expect((await page.locator('.home-tool').boundingBox())!.height).toBeGreaterThanOrEqual(height);
    await page.keyboard.press('Escape');
    await expect(about(page)).toBeVisible();
    await expect(page.locator('html')).toHaveCSS('overflow-y', 'visible');
    expect(await scrollY(page)).toBe(before);
  });

  test('Inspector contains scrolling and restores the home view', async ({ page }) => {
    await viewTab(page, 'Read').tap();
    const before = await scrollY(page);
    const opener = page.getByRole('button', { name: 'Outline', exact: true });
    await opener.tap();
    const sheet = page.getByRole('dialog', { name: 'Inspector' });
    await expect(sheet).toBeVisible();
    const close = phoneInspectorClose(page);
    await expect(close).toBeFocused();
    await page.waitForTimeout(500); // Cho tooltip nạp lười và qua ngưỡng hiện của chrome.
    await expect(sheet.getByRole('tooltip', { name: 'Close Inspector' })).toBeHidden();
    expect((await close.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    expect((await sheet.locator('.pv-ol').first().boundingBox())?.height).toBe(44);
    await page.keyboard.press('PageDown');
    await page.waitForTimeout(250);
    expect(await scrollY(page)).toBe(before);
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(opener).toBeFocused();
    await expectHomePosition(page, before);
  });

  test('Inspector backdrop dismisses the sheet and History has 44px actions', async ({ page }) => {
    await page.locator('.ed-ta').fill(draft + '\nA change');
    await page.getByRole('button', { name: 'Done editing' }).tap();
    const opener = page.getByRole('button', { name: 'Outline', exact: true });
    await opener.tap();
    const sheet = page.getByRole('dialog', { name: 'Inspector' });
    await sheet.getByRole('tab', { name: 'History', exact: true }).tap();
    const history = sheet.getByRole('region', { name: 'Changes and history' });
    for (const name of [/^changes$/i, /^history$/i, /^revert all$/i]) {
      const button = history.getByRole('button', { name });
      await expect(button).toBeVisible();
      const r = (await button.boundingBox())!;
      expect(r.height).toBeGreaterThanOrEqual(44);
      expect(r.width).toBeGreaterThanOrEqual(44);
    }
    await page.touchscreen.tap(10, 10);
    await expect(sheet).toBeHidden();
    await expect(opener).toBeFocused();
    await expect(page.locator('html')).toHaveCSS('overflow-y', 'visible');
  });

  for (const reading of [false, true]) test(`Find in ${reading ? 'Read' : 'Edit'} keeps About below the viewport`, async ({ page, browserName }) => {
    if (reading) await viewTab(page, 'Read').tap();
    const before = await scrollY(page);
    await openFromFile(page, 'Find');
    const input = page.getByRole('textbox', { name: 'Find', exact: true });
    await expect(input).toBeFocused();
    await expect(page.locator('html')).toHaveCSS('overflow-y', 'visible');
    await expect(page.locator('.pv-fcount')).toHaveText('0/0');
    await input.fill('field');
    await expect(page.locator('.pv-fcount')).toHaveText('1/120');
    const box = page.getByRole('search', { name: 'Find and replace' });
    if (reading) {
      const preview = (await page.locator('.pv-out').boundingBox())!;
      expect(preview.y).toBeGreaterThanOrEqual((await box.boundingBox())!.height + (await box.boundingBox())!.y);
    }
    for (const name of [/Match case/, /Regular expression/, /Previous match/, /Next match/, /Close find/]) {
      const rect = (await box.getByRole('button', { name }).boundingBox())!;
      expect(rect.height).toBeGreaterThanOrEqual(44);
      expect(rect.width).toBeGreaterThanOrEqual(44);
    }
    if (browserName === 'chromium') {
      const { x, y, width: w, height: h } = (await input.boundingBox())!;
      await page.mouse.move(x + w / 2, y + h / 2);
      await page.mouse.wheel(0, 160);
    }
    await page.waitForTimeout(250);
    expect(await scrollY(page)).toBe(before);
    await page.keyboard.press('Escape');
    await expect(input).toBeHidden();
    await expect(fileMenu(page)).toBeFocused();
    await expect(page.locator('html')).toHaveCSS('overflow-y', 'visible');
    await expectHomePosition(page, before);
  });

  test('the Edit shortcut returns to the same textarea with the keys visible', async ({ page }) => {
    const before = await scrollY(page);
    const editor = page.locator('.ed-ta');
    const node = await editor.elementHandle();
    await editor.tap();
    await page.keyboard.press('Control+f');
    const input = page.getByRole('textbox', { name: 'Find', exact: true });
    await expect(input).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(input).toBeHidden();
    await expect(editor).toBeFocused();
    expect(await node!.evaluate((el) => el.isConnected)).toBe(true);
    await expect(page.locator('.pv-keys')).toBeVisible();
    await expectHomePosition(page, before);
  });

  test('Escape on the textarea closes Find before Zen Write', async ({ page }) => {
    await enterZen(page, { touch: true });
    const editor = page.locator('.ed-ta');
    await expect(editor).toBeFocused();
    await page.keyboard.press('Control+f');
    const input = page.getByRole('textbox', { name: 'Find', exact: true });
    await expect(input).toBeFocused();
    await editor.tap();
    await expect(editor).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(input).toHaveCount(0);
    await expect(page.locator('.pv')).toHaveAttribute('data-zen', '1');
    await page.keyboard.press('Escape');
    await expect(page.locator('.pv')).not.toHaveAttribute('data-zen', '1');
  });

  test('Edit Find leaves the first match visible with a storage warning', async ({ page }) => {
    const editor = page.locator('.ed-ta');
    const node = await editor.elementHandle();
    await page.evaluate(() => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'mdprev-md') throw new DOMException('Fixture quota', 'QuotaExceededError');
        set.call(this, key, value);
      };
    });
    await editor.fill(draft + '\nUnsaved');
    await expect(page.getByRole('alert').filter({ hasText: 'Not saved' })).toBeVisible();
    await page.getByRole('button', { name: 'Done editing' }).tap();
    await openFromFile(page, 'Find');
    await page.getByRole('textbox', { name: 'Find', exact: true }).fill('Reader');
    await expect(page.locator('.pv-fcount')).toHaveText('1/1');
    await page.getByRole('button', { name: /Next match/ }).tap();
    await expect.poll(() => editor.evaluate((t: HTMLTextAreaElement) => t.scrollTop)).toBe(0);
    const box = (await page.getByRole('search').boundingBox())!;
    expect((await editor.boundingBox())!.y).toBeGreaterThanOrEqual(box.y + box.height);
    expect(await node!.evaluate((el) => el === document.querySelector('.ed-ta'))).toBe(true);
  });

  test('Read Find releases the document before About and stays closed after Back', async ({ page }) => {
    await viewTab(page, 'Read').tap();
    await openFromFile(page, 'Find');
    const input = page.getByRole('textbox', { name: 'Find', exact: true });
    await expect(input).toBeFocused();
    await fileMenu(page).tap();
    await page.getByRole('link', { name: /About.*mdprev/ }).tap();
    await expect(page).toHaveURL(/#about$/);
    await expect(input).toHaveCount(0);
    await expect(page.locator('.pv-out')).not.toBeFocused();
    await expect(page.locator('html')).toHaveCSS('overflow-y', 'visible');
    const atAbout = await scrollY(page);
    expect(atAbout).toBeGreaterThanOrEqual(height);
    await page.touchscreen.tap(120, 250);
    await page.keyboard.press('PageDown');
    await expect.poll(() => scrollY(page)).toBeGreaterThan(atAbout);
    await page.waitForTimeout(400); // cho cuộn native kết thúc trước khi Back khôi phục offset
    await page.goBack();
    await expect(page).not.toHaveURL(/#about$/);
    await expect.poll(() => scrollY(page)).toBe(0);
    await expect(input).toHaveCount(0);
    await viewTab(page, 'Edit').tap();
    await expect(page.locator('.ed-ta')).toBeEditable();
  });

});

test.describe('home 844×390', () => {
  test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });

  test('landscape keyboard keeps About below the Markdown keys', async ({ page }) => {
    await page.addInitScript((md) => localStorage.setItem('mdprev-md', md), draft);
    await page.goto('/');
    await page.locator('.ed-ta').tap();
    const keys = page.getByRole('group', { name: 'Markdown keys' });
    await expect(keys).toBeVisible();
    await page.evaluate(() => {
      const vv = window.visualViewport!;
      Object.defineProperties(vv, {
        offsetTop: { value: 24, configurable: true },
        height: { value: 200, configurable: true },
      });
      vv.dispatchEvent(new Event('resize'));
    });
    await expect.poll(async () => {
      const r = (await keys.boundingBox())!;
      return r.y + r.height;
    }).toBe(224);
    expect((await about(page).boundingBox())!.y).toBeGreaterThanOrEqual(224);
    await expect(page.locator('html')).toHaveCSS('overflow-y', 'visible');
    await page.keyboard.press('Escape');
    await expect(keys).toBeHidden();
    await expect(page.locator('html')).toHaveCSS('overflow-y', 'visible');
  });
});

test.describe('touch tablet 1024×480', () => {
  test.use({ viewport: { width: 1024, height: 480 }, isMobile: true, hasTouch: true });

  test('editing keeps document overflow and editor height unchanged', async ({ page }) => {
    await page.addInitScript((md) => localStorage.setItem('mdprev-md', md), draft);
    await page.goto('/');
    const editor = page.locator('.ed-ta');
    const before = (await page.locator('.home-tool').boundingBox())!.height;
    await editor.tap();
    await expect(editor).toBeFocused();
    await expect(page.locator('html')).toHaveCSS('overflow-y', 'visible');
    await expect(page.locator('body')).toHaveCSS('overflow-y', 'visible');
    expect((await page.locator('.home-tool').boundingBox())!.height).toBe(before);
  });
});

for (const width of [641, 899, 900]) test(`toolbar Find restores its opener at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 740 });
  await page.addInitScript((md) => localStorage.setItem('mdprev-md', md), draft);
  await page.goto('/app/');
  const opener = page.getByRole('button', { name: /^find Find and replace/ });
  await opener.click();
  await expect(page.getByRole('textbox', { name: 'Find', exact: true })).toBeFocused();
  await page.getByRole('button', { name: /Close find/ }).click();
  await expect(opener).toBeFocused();
});
