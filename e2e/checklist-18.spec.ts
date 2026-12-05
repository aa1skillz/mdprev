import { expect, test, type Page } from '@playwright/test';
import { enterZen, fileMenu, viewTab } from './helpers';

const draft = '# First slide\n\nA draft to keep.\n\n---\n\n## Second slide\n\nLast paragraph.\n';
const editor = (page: Page) => page.locator('.ed-ta');
const slides = (page: Page) => page.getByRole('dialog', { name: 'Slides' });
const goal = (page: Page) => page.getByRole('group', { name: 'Word goal', exact: true }).getByRole('button', { name: '300', exact: true });
const settings = (page: Page) => page.getByRole('button', { name: 'Zen settings' });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => localStorage.setItem('mdprev-welcomed', '1'));
});

async function open(page: Page, md = draft) {
  await page.goto('/app/');
  await viewTab(page, 'Edit').click();
  if (md) await editor(page).fill(md);
  await expect(page.locator('.pv-modetag')).toHaveText('READY');
}

test('paste dài được tính đủ và mở file dài không cộng vào Writing log', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Dùng quyền clipboard của Chromium');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page, '');
  const log = () => page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('mdprev-writing-log') ?? '{}')));
  const text = 'word '.repeat(443);
  await page.evaluate((value) => navigator.clipboard.writeText(value), text);
  await editor(page).press('Control+v');
  await expect(editor(page)).toHaveValue(text);
  await expect.poll(log).toEqual([443]);
  const imported = 'imported word '.repeat(2000);
  await page.locator('input[type=file]').setInputFiles({ name: 'draft.md', mimeType: 'text/markdown', buffer: Buffer.from(imported) });
  await expect(editor(page)).toHaveValue(imported);
  await expect(page.locator('.pv-words')).toContainText('4,000 words');
  await expect.poll(log).toEqual([443]);
  await editor(page).press('Control+End');
  await page.keyboard.insertText(' extra');
  await expect.poll(log).toEqual([444]);
});

test('Zen Read: Writing gọn lại thành một dòng + Switch to Write; goal lưu qua reload', async ({ page }) => {
  await open(page, 'word '.repeat(300));
  await viewTab(page, 'Read').click();
  await viewTab(page, 'Zen').click();
  await settings(page).click();
  const menu = page.getByRole('group', { name: 'Zen settings' });
  await expect(menu.getByText(/apply while you write/)).toBeVisible();
  await expect(goal(page)).toHaveCount(0);
  await menu.getByRole('button', { name: /Switch to Write/ }).click();
  await expect(menu.getByText(/apply while you write/)).toHaveCount(0);
  await expect(goal(page)).toBeEnabled({ timeout: 2500 });
  await goal(page).click();
  await expect(goal(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.zc-stats')).toHaveText(/300\/300 words ✓ Goal reached/);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('mdprev-md-zen') ?? '{}').goal)).toBe(300);
  await page.reload();
  await viewTab(page, 'Zen').click();
  await settings(page).click();
  await page.getByRole('group', { name: 'Zen settings' }).getByRole('button', { name: /Switch to Write/ }).click();
  await expect(goal(page)).toHaveAttribute('aria-pressed', 'true');
});

test('Zen Read bỏ qua s và Esc rồi s mở Present từ đầu', async ({ page }) => {
  await open(page);
  await viewTab(page, 'Read').click();
  await viewTab(page, 'Zen').click();
  await expect(page.locator('.pv-out')).toBeFocused();
  await page.keyboard.press('s');
  await expect(slides(page)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('.pv[data-zen]')).toHaveCount(0);
  await page.keyboard.press('s');
  await expect(slides(page).locator('.sl-count')).toHaveText('1 / 2');
});

test('Alt+P mở slide hiện tại từ editor và preview, Shift+S vẫn gõ được', async ({ page }) => {
  await open(page);
  await editor(page).press('Control+End');
  await page.keyboard.press('Shift+S');
  await expect(editor(page)).toHaveValue(draft + 'S');
  await page.keyboard.press('Alt+p');
  await expect(slides(page).locator('.sl-count')).toHaveText('2 / 2');
  await page.keyboard.press('Escape');
  await expect(slides(page)).toHaveCount(0);
  await viewTab(page, 'Read').click();
  await page.locator('.pv-out').focus();
  await page.keyboard.press('Shift+S');
  await expect(slides(page)).toHaveCount(0);
  await page.keyboard.press('Alt+p');
  await expect(slides(page).locator('.sl-count')).toHaveText('2 / 2');
});

test('Ctrl+Z khôi phục nội dung vừa Clear khi thông báo Undo còn hiện', async ({ page }) => {
  await open(page);
  await fileMenu(page).click();
  await page.getByRole('button', { name: 'Clear document' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Clear document' }).click();
  await expect(editor(page)).toHaveValue('');
  await editor(page).press('Control+z');
  await expect(editor(page)).toHaveValue(draft);
});

test('Esc đóng Zen settings và trả focus về editor', async ({ page }) => {
  await open(page);
  await viewTab(page, 'Zen').click();
  await settings(page).click();
  await goal(page).focus();
  await expect(goal(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('.zc-menu')).toHaveCount(0);
  await expect(editor(page)).toBeFocused();
  await page.keyboard.insertText('X');
  expect((await editor(page).inputValue()).length).toBe(draft.length + 1);
});

test('Zen Read hiện phút còn lại ở viewport desktop 1440px', async ({ page }) => {
  await open(page, Array.from({ length: 60 }, (_, i) => `## Heading ${i}\n\n${'a few words for reading '.repeat(10)}`).join('\n\n'));
  await viewTab(page, 'Read').click();
  await viewTab(page, 'Zen').click();
  await expect(page.locator('.zc-stats').getByText(/min left/)).toBeVisible();
});

test.describe('Zen ở màn hình hẹp', () => {
  test.use({ isMobile: true, hasTouch: true });

  test('pill Zen Write giữ gọn khi đã đạt Word goal ở 320px', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 730 });
    await page.addInitScript(() => {
      localStorage.setItem('mdprev-md', Array.from({ length: 140 }, () => 'a short paragraph').join('\n\n'));
      localStorage.setItem('mdprev-md-zen', JSON.stringify({ goal: 300, chrome: 'always', hinted: true }));
    });
    await page.goto('/app/');
    await enterZen(page, { touch: true });
    const stats = page.locator('.zc-split');
    await expect(stats).toBeVisible();
    await expect(stats).toContainText('420/300');
    await expect.poll(() => stats.evaluate((el) => ({
      viewport: document.documentElement.scrollWidth,
      fits: el.scrollWidth <= el.clientWidth,
    }))).toEqual({ viewport: 320, fits: true });
  });
});

test('khôi phục tài liệu lớn (Clear → Ctrl+Z, nút Undo, Restore previous) không cộng vào Writing log', async ({ page }) => {
  const big = 'word '.repeat(400);
  await open(page, big);
  const log = () => page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('mdprev-writing-log') ?? '{}')));
  await expect.poll(log).toEqual([400]);
  const clear = async () => {
    await fileMenu(page).click();
    await page.getByRole('button', { name: 'Clear document' }).click();
    await page.getByRole('alertdialog', { name: 'Clear this document' }).getByRole('button', { name: 'Clear document' }).click();
    await expect(editor(page)).toHaveValue('');
  };
  await clear();
  await editor(page).click();
  await page.keyboard.press('Control+z');
  await expect(editor(page)).toHaveValue(big);
  await page.waitForTimeout(500);
  expect(await log()).toEqual([400]);
  await clear();
  await page.getByRole('status').filter({ hasText: 'Cleared the document' }).getByRole('button', { name: /Undo/ }).click();
  await expect(editor(page)).toHaveValue(big);
  await page.waitForTimeout(500);
  expect(await log()).toEqual([400]);
  await clear();
  await page.waitForTimeout(8500); // hết toast Undo
  await page.getByRole('button', { name: 'Open menu' }).click();
  await page.getByRole('button', { name: /Restore previous/ }).first().click();
  await expect(editor(page)).toHaveValue(big);
  await page.waitForTimeout(500);
  expect(await log()).toEqual([400]);
});
