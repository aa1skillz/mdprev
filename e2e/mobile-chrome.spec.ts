import { expect, test, devices, type Page } from '@playwright/test';
import { fileMenu, openPhoneKeySheet, ready, viewOptions, viewTab } from './helpers';
import { TOOLS } from '../src/components/islands/studio-tools';

/** Điện thoại: vùng chạm 44px, sheet full width, chrome nhường chỗ khi gõ. */
const phone = { ...devices['iPhone 13'] };

async function chooseKey(page: Page, name: string) {
  const sheet = await openPhoneKeySheet(page, 'Markdown');
  await sheet.getByRole('button', { name, exact: true }).click();
}

test('điện thoại: Entry và header compact có vùng chạm 44px, sheet View trọn chiều ngang', async ({ browser }) => {
  const ctx = await browser.newContext({ ...phone, viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.goto('/app/');
  await ready(page);
  const entry = page.locator('.pv .welcome');
  for (const name of [/Start writing/, /Open a file/, 'Paste', 'Try a sample']) {
    const action = entry.getByRole('button', { name });
    const box = (await action.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  }
  await entry.getByRole('button', { name: /Start writing/ }).tap();
  await page.locator('.pv-keys-done').tap();
  const header = page.locator('.appbar');
  await expect(header).toBeVisible();
  const height = (await header.boundingBox())!.height;
  expect(height).toBe(48);
  for (const n of ['Documents', 'File menu']) {
    const box = (await header.getByRole('button', { name: n }).boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  }
  const mode = viewTab(page, 'Read');
  await expect(mode.locator('svg')).toBeVisible();
  expect((await mode.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await expect(page.getByRole('button', { name: 'View options', exact: true })).toBeHidden(); // vào menu File
  await fileMenu(page).click();
  await viewOptions(page).click();
  const b = (await page.locator('.pv-menu-view').boundingBox())!;
  expect(Math.round(b.x), 'sheet View sát mép trái').toBe(0);
  expect(Math.round(b.width), 'sheet View full width').toBe(390);
  await ctx.close();
});

test('điện thoại: gõ thì header ẩn (html[data-kb]), nút Done hạ bàn phím và header hiện lại', async ({ browser }) => {
  const ctx = await browser.newContext({ ...phone, viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.goto('/app/');
  await ready(page);
  await expect(page.locator('.appbar')).toBeVisible();
  await page.locator('.pv .welcome').getByRole('button', { name: /Start writing/ }).tap();
  await page.locator('.ed-ta').focus();
  await expect(page.locator('html')).toHaveAttribute('data-kb', '');
  await expect(page.locator('.appbar')).toBeHidden();
  await expect(viewTab(page, 'Read')).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Markdown keys' })).toHaveCount(1);
  await expect(page.locator('.pv-keys-done')).toBeVisible();
  await page.locator('.pv-keys-done').click();
  await expect(page.locator('html')).not.toHaveAttribute('data-kb', '');
  await expect(page.locator('.appbar')).toBeVisible();
  await expect(viewTab(page, 'Read')).toHaveCount(1);
  await ctx.close();
});

for (const [width, height] of [[320, 568], [360, 800], [390, 844], [412, 915], [430, 932]] as const) {
  test(`hàng phím ${width}px giữ More/Read/Done, selection và native Undo`, async ({ browser }) => {
    const ctx = await browser.newContext({ ...phone, viewport: { width, height } });
    const page = await ctx.newPage();
    await page.goto('/app/');
    await ready(page);
    const editor = page.locator('.ed-ta');
    await editor.fill('one two');
    await editor.evaluate((t: HTMLTextAreaElement) => t.setSelectionRange(4, 7));
    const keys = page.getByRole('group', { name: 'Markdown keys' });
    const more = keys.getByRole('button', { name: 'More formatting', exact: true });
    const read = keys.getByRole('button', { name: 'Read', exact: true });
    const done = keys.getByRole('button', { name: 'Done editing' });
    await expect(keys).toBeVisible();
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(await overflow()).toBeLessThanOrEqual(1);
    const buttons = keys.locator('.pv-key');
    await expect(buttons).toHaveCount(7);
    expect(await keys.evaluate(el => el.scrollWidth)).toBe(await keys.evaluate(el => el.clientWidth));
    for (const button of await buttons.all()) {
      const b = (await button.boundingBox())!;
      expect(b.width).toBeGreaterThanOrEqual(44);
      expect(b.height).toBeGreaterThanOrEqual(44);
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(width);
      expect(await button.evaluate(el => {
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      })).toBe(true);
    }
    const b = (await keys.locator('.pv-key-capsule').boundingBox())!;
    await page.mouse.move(b.x + 12, b.y + 20);
    await page.mouse.down();
    const previous = keys.getByRole('button', { name: 'Previous character' });
    await expect(previous).toHaveAttribute('data-pressed', '');
    await expect(previous.locator('span')).toHaveCSS('border-radius', '8px');
    await page.mouse.move(b.x + 24, b.y + 20, { steps: 4 });
    await page.mouse.up();
    await expect(previous).not.toHaveAttribute('data-pressed');
    await expect(editor).toHaveValue('one two');
    expect(await editor.evaluate((t: HTMLTextAreaElement) => [t.selectionStart, t.selectionEnd])).toEqual([4, 7]);

    await more.tap();
    const menu = keys.getByRole('dialog', { name: 'More formatting' });
    await expect(menu).toBeVisible();
    expect(await overflow()).toBeLessThanOrEqual(1);
    await expect(editor).toBeFocused();
    await menu.getByRole('tab', { name: 'Markdown' }).tap();
    await expect(editor).toBeFocused();
    await menu.getByRole('button', { name: 'Bold', exact: true }).tap();
    await expect(editor).toHaveValue('one **two**');
    await expect(editor).toBeFocused();
    await editor.press('Control+z');
    await expect(editor).toHaveValue('one two');
    // Lần mở tiếp theo cũng phải chờ một thao tác riêng trên lệnh.
    await more.tap();
    await expect(menu.getByRole('tab', { name: 'Text' })).toHaveAttribute('aria-selected', 'true');
    await menu.getByRole('tab', { name: 'Markdown' }).tap();
    await menu.getByRole('button', { name: 'Indent', exact: true }).tap();
    await expect(editor).toHaveValue('  one two');
    await editor.press('Control+z');
    await expect(editor).toHaveValue('one two');
    await editor.press('End');
    await editor.dispatchEvent('compositionstart');
    await page.keyboard.insertText(' Tiếng Việt');
    const beforeRead = await editor.inputValue();
    expect(beforeRead).toBe('one two Tiếng Việt');
    await read.tap();
    await expect(editor).toBeVisible();
    await editor.dispatchEvent('compositionend');
    await expect(editor).toBeVisible();
    await read.tap();
    await expect(page.locator('.pv')).toHaveAttribute('data-sview', 'pv');
    await expect(editor).toHaveValue(beforeRead);
    expect(await overflow()).toBeLessThanOrEqual(1);
    await ctx.close();
  });
}

test('bàn phím cứng đi từ textarea tới More, Escape giữ selection và Enter kích đúng một lần', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/app/');
  await ready(page);
  const editor = page.locator('.ed-ta');
  await editor.fill('draft');
  await editor.evaluate((t: HTMLTextAreaElement) => t.setSelectionRange(0, 5, 'backward'));
  const keys = page.getByRole('group', { name: 'Markdown keys' });
  await expect(keys).toBeVisible();
  await editor.press('Tab');
  await expect(keys.getByRole('button', { name: 'Previous character' })).toBeFocused();
  const more = keys.getByRole('button', { name: 'More formatting' });
  for (let i = 0; i < 4; i++) await page.keyboard.press('Tab');
  await expect(more).toBeFocused();
  await page.keyboard.press('Enter');
  const group = keys.getByRole('tablist', { name: 'Command groups' });
  const text = group.getByRole('tab', { name: 'Text' });
  const markdown = group.getByRole('tab', { name: 'Markdown' });
  const extra = group.getByRole('tab', { name: 'More', exact: true });
  await expect(text).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(extra).toBeFocused();
  await expect(extra).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowRight');
  await expect(text).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(markdown).toBeFocused();
  await expect(markdown).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('End');
  await expect(extra).toBeFocused();
  await expect(group.getByRole('tab', { selected: true })).toHaveText('More');
  await page.keyboard.press('Home');
  await expect(text).toBeFocused();
  await expect(group.getByRole('tab', { selected: true })).toHaveText('Text');
  await page.keyboard.press('Escape');
  await expect(more).toBeFocused();
  await expect(editor).toHaveValue('draft');
  expect(await editor.evaluate((t: HTMLTextAreaElement) => [t.selectionStart, t.selectionEnd, t.selectionDirection])).toEqual([0, 5, 'backward']);
  await page.keyboard.press('Space');
  await expect(text).toBeFocused();
  await expect(text).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Tab');
  await expect(keys.getByRole('button', { name: 'Bold', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(editor).toHaveValue('**draft**');
  await expect(editor).toBeFocused();
});

test('844×390 coarse pointer giữ bảy phím và aria-label khi xoay ngang', async ({ browser }) => {
  const ctx = await browser.newContext({ ...phone, viewport: { width: 844, height: 390 } });
  const page = await ctx.newPage();
  await page.goto('/app/');
  await ready(page);
  const editor = page.locator('.ed-ta');
  await editor.fill('draft');
  const keys = page.getByRole('group', { name: 'Markdown keys' });
  await expect(keys).toBeVisible();
  await expect(keys.getByRole('button')).toHaveCount(7);
  await keys.getByRole('button', { name: 'More formatting', exact: true }).tap();
  await expect(keys.getByRole('dialog', { name: 'More formatting' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(keys.getByRole('button', { name: 'More formatting', exact: true })).toBeFocused();
  await ctx.close();
});

test('Link → Read hoàn tất autoscheme, Undo phục hồi URL vừa gõ', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/app/');
  await ready(page);
  const editor = page.locator('.ed-ta');
  await editor.fill('Example');
  await editor.selectText();
  const keys = page.locator('.pv-keys');
  await chooseKey(page, 'Link');
  await page.keyboard.type('example.com');
  await keys.getByRole('button', { name: 'Read', exact: true }).click();
  await expect(page.locator('.pv')).toHaveAttribute('data-sview', 'pv');
  await expect(editor).toHaveValue('[Example](https://example.com)');
  await expect(page.locator('.pv-out a', { hasText: 'Example' })).toHaveAttribute('href', 'https://example.com');
  await viewTab(page, 'Edit').click();
  await editor.focus();
  await editor.press('Control+z');
  await expect(editor).toHaveValue('[Example](example.com)');
});

test('gõ → More → Escape → Undo hoàn tác nguyên nhóm qua blur', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('mdprev-md', 'base'));
  await page.goto('/app/');
  await ready(page);
  const editor = page.locator('.ed-ta');
  await editor.focus();
  await editor.press('End');
  // keyboard.type dùng insertText riêng cho ký tự Unicode, tự tách native undo group.
  // Unicode được kiểm bằng composition ở ca trên; đây là một nhóm phím native.
  await page.keyboard.type('typing group', { delay: 15 });
  const more = page.locator('.pv-keys').getByRole('button', { name: 'More formatting', exact: true });
  await more.click();
  await expect(page.locator('.pv-menu-keys')).toBeVisible();
  await expect(editor).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(more).toBeFocused();
  await editor.focus();
  await editor.press('Control+z');
  await expect(editor).toHaveValue('base');
});

test('More: mỗi tab đủ hàng 4 cột và mọi công cụ Markdown có tên', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/app/');
  await ready(page);
  const editor = page.locator('.ed-ta');
  await editor.fill('one two');
  await editor.evaluate((t: HTMLTextAreaElement) => t.setSelectionRange(0, 3));
  const menu = await openPhoneKeySheet(page);
  const tabs = menu.getByRole('tablist').getByRole('tab');
  await expect(tabs).toHaveText(['Text', 'Markdown', 'More']);
  await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
  const labels: string[] = [];
  for (const [name, count] of [['Text', 12], ['Markdown', 12], ['More', 16]] as const) {
    const tab = menu.getByRole('tab', { name, exact: true });
    await tab.click();
    const grid = menu.getByRole('tabpanel', { name }).locator('.pv-key-grid');
    await expect(grid.getByRole('button')).toHaveCount(count);
    expect(await grid.evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(4);
    for (const button of await grid.getByRole('button').all()) {
      const { width, height } = (await button.boundingBox())!;
      expect(width).toBeGreaterThanOrEqual(44);
      expect(height).toBe(50);
      const label = await button.getAttribute('aria-label');
      expect(label).toMatch(/[a-z][a-z0-9]/i);
      labels.push(label!);
    }
  }
  const shortLabels: Record<string, string> = {
    code: 'Code', h1: 'H1', h2: 'H2', h3: 'H3', hr: 'Rule', s: 'Strike', toc: 'Contents', ul: 'List',
  };
  for (const { id, title } of Object.values(TOOLS)) {
    const label = shortLabels[id] ?? title.split(' (')[0]!;
    expect(labels.filter(item => item === label), id).toHaveLength(1);
  }
  for (const button of await page.locator('.pv-key').all()) {
    expect(await button.getAttribute('aria-label')).toMatch(/[a-z]{2}/i);
  }
  await expect(editor).toBeFocused();
  await page.keyboard.press('End');
  await page.keyboard.press('Control+Shift+ArrowLeft');
  expect(await editor.evaluate((t: HTMLTextAreaElement) => [t.selectionStart, t.selectionEnd])).toEqual([4, 7]);
  await menu.getByRole('button', { name: 'Uppercase', exact: true }).click();
  await expect(editor).toHaveValue('one TWO');
});

test('B, I và inline code giữ text được chọn và có đúng một lần Undo/Redo', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('mdprev-md', 'one '));
  await page.goto('/app/');
  await ready(page);
  const editor = page.locator('.ed-ta');
  await editor.press('End');
  await page.keyboard.type('two');
  for (const [button, mark] of [['Bold', '**'], ['Italic', '*'], ['Code', '`']] as const) {
    await editor.evaluate((t: HTMLTextAreaElement) => t.setSelectionRange(4, 7));
    await expect(page.locator('.pv-selbar')).toBeHidden();
    await chooseKey(page, button);
    const formatted = `one ${mark}two${mark}`;
    await expect(editor).toHaveValue(formatted);
    expect(await editor.evaluate((t: HTMLTextAreaElement) => t.value.slice(t.selectionStart, t.selectionEnd))).toBe('two');
    await editor.press('Control+z');
    await expect(editor).toHaveValue('one two');
    await editor.press('Control+Shift+z');
    await expect(editor).toHaveValue(formatted);
    await editor.press('Control+z');
  }
  await editor.press('Control+z');
  await expect(editor).toHaveValue('one ');
});

test('Link chọn placeholder và cho Tab giữa label, URL và cuối link', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('mdprev-md', 'A draft'));
  await page.goto('/app/');
  await ready(page);
  const editor = page.locator('.ed-ta');
  await editor.focus();
  await editor.evaluate((t: HTMLTextAreaElement) => t.setSelectionRange(2, 7));
  await chooseKey(page, 'Link');
  const selected = () => editor.evaluate((t: HTMLTextAreaElement) => t.value.slice(t.selectionStart, t.selectionEnd));
  const inserted = 'A [draft](https://)';
  await expect(editor).toHaveValue(inserted);
  expect(await selected()).toBe('https://');
  await editor.press('Shift+Tab');
  expect(await selected()).toBe('draft');
  await editor.press('Tab');
  expect(await selected()).toBe('https://');
  await editor.press('Tab');
  expect(await selected()).toBe('');
  expect(await editor.evaluate((t: HTMLTextAreaElement) => t.selectionStart)).toBe(inserted.length);
  await editor.press('Control+z');
  await expect(editor).toHaveValue('A draft');
  await editor.press('Control+Shift+z');
  await expect(editor).toHaveValue(inserted);
});
