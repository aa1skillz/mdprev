import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { viewTab, openView, phoneFileAction, phoneSectionOutline, fileMenu, openPhoneOutput } from './helpers';
const text = '# Reader\n\n' + Array.from({ length: 24 }, (_, i) => '## Section ' + i + '\n\n' + 'Prose across a narrow column. '.repeat(80)).join('\n\n');
async function open(page: Page, width = 390) {
  await page.setViewportSize({ width, height: 844 });
  await page.addInitScript((md) => {
    localStorage.setItem('mdprev-md', md);
    localStorage.setItem('mdprev-welcomed', '1');
  }, text);
  await page.goto('/app/');
  await expect(page.locator('.ed-ta')).toBeVisible();
  await viewTab(page, 'Read').click();
  await expect(page.locator('.pv-out h1')).toHaveText('Reader');
  await page.locator('.pv-out').focus();
}
async function scroll(page: Page, top: number) {
  await page.locator('.pv-out').evaluate((o, y) => { o.scrollTop = y; }, top);
  await page.waitForTimeout(200);
}
test('header 320px, Inspector năm tab, Documents, Output và keyboard giữ node', async ({ page }) => {
  await open(page, 320);
  const header = page.locator('.pv-compact');
  await expect(page.locator('.pv-bar')).toHaveCount(0);
  expect((await header.boundingBox())!.height).toBe(48);
  for (const label of ['Documents', 'Edit', 'Find', 'File and view']) {
    const b = await header.getByRole('button', { name: label === 'Documents' ? /^Documents,/ : label, exact: true }).boundingBox();
    expect(b!.width).toBeGreaterThanOrEqual(44); expect(b!.height).toBeGreaterThanOrEqual(44);
  }
  await expect(viewTab(page, 'Read')).toHaveCount(0);
  await expect(viewTab(page, 'Edit')).toBeVisible();
  await openView(page);
  const themes = page.getByRole('group', { name: 'App theme' });
  const dark = themes.getByRole('button', { name: 'Dark', exact: true });
  const light = themes.getByRole('button', { name: 'Light', exact: true });
  await expect(light).toHaveAttribute('aria-pressed', 'true');
  await dark.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(dark).toHaveAttribute('aria-pressed', 'true');
  await light.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.keyboard.press('Escape');
  await phoneSectionOutline(page).click();
  for (const label of ['Outline', 'Properties', 'Checks', 'History', 'Notes']) {
    const tab = page.getByRole('tab', { name: label });
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
  }
  await page.getByRole('tab', { name: 'Outline' }).click();
  await page.locator('.pv-outline-documents').click();
  await expect(page.getByRole('dialog', { name: 'Documents', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await openPhoneOutput(page);
  const output = page.getByRole('dialog', { name: 'Output', exact: true });
  await expect(output).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    output.getByRole('button', { name: /^Markdown .*exact source/ }).click(),
  ]);
  expect(readFileSync((await download.path())!, 'utf8')).toBe(text);
  await viewTab(page, 'Edit').click();
  const node = await page.locator('.ed-ta').elementHandle();
  await page.locator('.ed-ta').focus();
  await expect(page.locator('html')).toHaveAttribute('data-kb', '');
  await expect(header).toBeHidden();
  expect(await node!.evaluate((n) => n === document.querySelector('.ed-ta'))).toBe(true);
});
test('auto-hide: xuống/lên, mép, focus, đầu/cuối, sheet không đổi anchor', async ({ page }) => {
  await open(page);
  const root = page.locator('.pv');
  const geometry = () => page.locator('.pv-out').evaluate((o) => [o.getBoundingClientRect().top, o.clientHeight, o.scrollTop]);
  const header = page.locator('.pv-compact');
  const firstHeading = page.locator('.pv-out h1');
  expect((await firstHeading.boundingBox())!.y).toBeGreaterThanOrEqual((await header.boundingBox())!.y + 48);
  const initial = await geometry();
  await scroll(page, 1000);
  await expect(root).toHaveAttribute('data-read-hidden', '');
  await expect.poll(async () => (await header.boundingBox())!.y + 48).toBeCloseTo(0, 0);
  const outBox = (await page.locator('.pv-out').boundingBox())!;
  expect(outBox.y + outBox.height).toBeCloseTo(844, 0);
  const before = await geometry();
  expect(before.slice(0, 2)).toEqual(initial.slice(0, 2));
  await page.mouse.click(2, 2);
  await expect(root).not.toHaveAttribute('data-read-hidden');
  expect(await geometry()).toEqual(before);
  await scroll(page, 1200);
  await expect(root).toHaveAttribute('data-read-hidden', '');
  await page.mouse.click(2, 843);
  await expect(root).not.toHaveAttribute('data-read-hidden');
  await scroll(page, 1300);
  await expect(root).toHaveAttribute('data-read-hidden', '');
  await scroll(page, 1260);
  await expect(root).not.toHaveAttribute('data-read-hidden');
  await scroll(page, 1500);
  await expect(root).toHaveAttribute('data-read-hidden', '');
  await fileMenu(page).focus();
  await expect(root).not.toHaveAttribute('data-read-hidden');
  await fileMenu(page).click();
  await scroll(page, 1800);
  await expect(root).not.toHaveAttribute('data-read-hidden');
  await page.keyboard.press('Escape');
  await page.locator('.pv-out').focus();
  await scroll(page, 0);
  await expect(root).not.toHaveAttribute('data-read-hidden');
  await scroll(page, 1000000);
  await expect(root).not.toHaveAttribute('data-read-hidden');
});
test('reduced-motion và biên 640/641, 899/900', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, 640);
  await expect(page.locator('.pv-compact')).toHaveCSS('transition-duration', '0s');
  await scroll(page, 800);
  await expect(page.locator('.pv')).toHaveAttribute('data-read-hidden', '');
  for (const width of [641, 899, 900]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(page.locator('.pv-compact')).toHaveCount(0);
    await expect(page.locator('.pv')).not.toHaveAttribute('data-read-hidden');
    await expect(page.locator('.pv-bar')).not.toHaveCSS('position', 'fixed');
  }
});
test('stress source nguyên vẹn qua Read, Inspector và Edit', async ({ page }) => {
  const md = readFileSync('docs/mobile-v2/handoff/fixtures/stress.md', 'utf8');
  await open(page);
  await viewTab(page, 'Edit').click();
  await page.locator('.ed-ta').fill(md);
  await page.getByRole('group', { name: 'Markdown keys' }).getByRole('button', { name: 'Read', exact: true }).click();
  await phoneSectionOutline(page).click();
  await page.getByRole('button', { name: 'Close Inspector' }).click();
  await viewTab(page, 'Edit').click();
  await expect(page.locator('.ed-ta')).toHaveValue(md);
});

test('Outline trong File đóng về File, mở/đóng Inspector giữ neo <4px', async ({ page }) => {
  await open(page);
  await scroll(page, 1400);
  await fileMenu(page).focus();
  const before = await page.locator('.pv-out').evaluate(o => o.scrollTop);
  await phoneFileAction(page, 'Outline');
  await expect(page.getByRole('tab', { name: 'Outline', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', { name: 'Close Inspector' }).click();
  await expect(fileMenu(page)).toBeFocused();
  expect(Math.abs(await page.locator('.pv-out').evaluate(o => o.scrollTop) - before)).toBeLessThan(4);
});

test('Split khi thu từ desktop về phone hiện một nút chuyển từ Edit sang Read', async ({ page }) => {
  await open(page, 1000);
  await viewTab(page, 'Split').click();
  await page.setViewportSize({ width: 640, height: 844 });
  await expect(viewTab(page, 'Edit')).toHaveCount(0);
  await expect(viewTab(page, 'Read')).toBeVisible();
  await expect(page.locator('.ed-ta')).toBeVisible();
});

test('lỗi lưu giữ chrome Read hiện khi cuộn', async ({ page }) => {
  await open(page);
  await viewTab(page, 'Edit').click();
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'mdprev-md' && value.includes('Unsaved')) throw new DOMException('full', 'QuotaExceededError');
      set.call(this, key, value);
    };
  });
  await page.locator('.ed-ta').fill(text + '\nUnsaved');
  await expect(page.locator('.pv-save-error')).toContainText('Not saved');
  await page.getByRole('group', { name: 'Markdown keys' }).getByRole('button', { name: 'Read', exact: true }).click();
  await page.locator('.pv-out').focus();
  await scroll(page, 1400);
  await expect(page.locator('.pv')).not.toHaveAttribute('data-read-hidden');
  await expect(page.locator('.pv-documents-go')).toHaveAccessibleName(/, not saved$/);
});


test('cursor issue in overflow opens Checks at the same source line', async ({ page }) => {
  await open(page, 320);
  await viewTab(page, 'Edit').click();
  await page.locator('.ed-ta').fill('# Cursor ');
  await page.locator('.pv-keys-done').click();
  await openView(page);
  await page.getByRole('button', { name: 'Issue on this line: Trailing whitespace', exact: true }).click();
  const checks = page.getByRole('dialog', { name: 'Inspector', exact: true });
  await expect(checks.getByRole('tab', { name: /^Checks/ })).toHaveAttribute('aria-selected', 'true');
  await expect(checks.getByRole('button', { name: 'Line 1: Trailing whitespace', exact: true })).toBeFocused();
});


test('copy failure is visible and live at 320px; overflow keeps cursor and offline info', async ({ page }) => {
  await page.addInitScript(() => {
    Worker.prototype.postMessage = function (message) {
      this.dispatchEvent(new MessageEvent('message', { data: { id: message.id, ok: false } }));
    };
  });
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => { localStorage.setItem('mdprev-md', '# Copy'); localStorage.setItem('mdprev-welcomed', '1'); });
  await page.goto('/app/');
  await expect(page.locator('.ed-ta')).toBeVisible();
  await openPhoneOutput(page);
  await page.getByRole('button', { name: /^Copy HTML/ }).click();
  const toast = page.locator('[role="status"][aria-live="polite"]').filter({ hasText: 'Copy failed' });
  await expect(toast).toBeVisible();
  const box = (await toast.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual((await page.locator('.pv-compact').boundingBox())!.height);
  expect(box.y + box.height).toBeLessThanOrEqual(640);
  await page.evaluate(() => { Object.defineProperty(navigator, 'onLine', { value: false, configurable: true }); window.dispatchEvent(new Event('offline')); });
  await expect(page.locator('.pv-phone-edit-status')).toContainText(/Ln 1, Col/);
  await openView(page);
  const menu = page.getByRole('dialog', { name: 'File', exact: true });
  await expect(menu).toContainText('Offline');
});

for (const storage of ['metadata', 'record']) {
  test(`read chrome stays visible after only ${storage} save fails`, async ({ page }) => {
    await open(page);
    await viewTab(page, 'Edit').click();
    await page.evaluate(storage => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (storage === 'metadata' && key === 'mdprev-md-tabs') throw new DOMException('full', 'QuotaExceededError');
        set.call(this, key, value);
      };
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value, key) {
        const request = put.call(this, value, key);
        if (storage === 'record' && this.transaction.db.name === 'mdprev-md-tabs' && value.text?.includes('Unsaved')) this.transaction.abort();
        return request;
      };
    }, storage);
    await page.locator('.ed-ta').fill(text + '\nUnsaved');
    await expect(page.locator('.pv-save-error')).toContainText('Not saved');
    await expect.poll(() => page.evaluate(() => localStorage.getItem('mdprev-md'))).toBe(text + '\nUnsaved');
    await page.getByRole('group', { name: 'Markdown keys' }).getByRole('button', { name: 'Read', exact: true }).click();
    await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
    await page.waitForTimeout(1600); // let the initial caret anchor settle before a real scroll
    await scroll(page, 1000);
    await scroll(page, 1400);
    expect(await page.locator('.pv-out').evaluate(o => o.scrollTop)).toBeGreaterThan(1000);
    await expect(page.locator('.pv')).not.toHaveAttribute('data-read-hidden');
    await expect(page.locator('.pv-documents-go')).toHaveAccessibleName(/, not saved$/);
  });
}

test('phone Inspector traps Tab both ways, Escape returns focus, Documents opens', async ({ page }) => {
  await open(page, 640);
  const trigger = phoneSectionOutline(page);
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Inspector', exact: true });
  await expect(dialog).toHaveAttribute('aria-modal', 'true');
  const close = dialog.getByRole('button', { name: 'Close Inspector' });
  const docs = dialog.getByRole('button', { name: 'Documents', exact: true });
  await close.focus();
  await page.keyboard.press('Shift+Tab');
  await expect(docs).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await trigger.click();
  await docs.click();
  await expect(page.getByRole('dialog', { name: 'Documents', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await trigger.click();
  await page.setViewportSize({ width: 641, height: 844 });
  await expect(page.getByRole('complementary', { name: 'Inspector', exact: true })).toBeVisible();
});
