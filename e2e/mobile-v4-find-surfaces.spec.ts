import { expect, test, type Page } from '@playwright/test';
import { strToU8, zipSync } from 'fflate';
import { inspectorToggle, viewTab } from './helpers';

const editor = (page: Page) => page.locator('.ed-ta');
const find = (page: Page) => page.getByRole('textbox', { name: 'Find', exact: true });

async function search(page: Page) {
  await expect(editor(page)).toBeEditable();
  await editor(page).press('Control+f');
  await expect(find(page)).toBeFocused();
  await find(page).fill('needle');
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(() => localStorage.setItem('mdprev-md', '# Draft needle'));
  await page.goto('/app/');
});

test('Edit ↔ Split giữ Editor Find, sang Read mới đóng', async ({ page }) => {
  await viewTab(page, 'Edit').click();
  await search(page);
  await viewTab(page, 'Split').click();
  await expect(find(page)).toHaveValue('needle');
  await viewTab(page, 'Edit').click();
  await expect(find(page)).toHaveValue('needle');
  await viewTab(page, 'Read').click();
  await expect(find(page)).toBeHidden();
});

test('mở và đóng Inspector cố định giữ Editor Find', async ({ page }) => {
  await search(page);
  await inspectorToggle(page).click();
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  await expect(inspector).toBeVisible();
  await expect(find(page)).toHaveValue('needle');
  await inspectorToggle(page).click();
  await expect(inspector).toBeHidden();
  await expect(find(page)).toHaveValue('needle');
});

test('Ctrl+Backslash bật tắt Files cố định giữ Editor Find', async ({ page }) => {
  await page.getByRole('button', { name: 'Open menu' }).click();
  const [picker] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Open zip as vault…' }).click(),
  ]);
  await picker.setFiles({ name: 'notes.zip', mimeType: 'application/zip', buffer: Buffer.from(zipSync({ 'note.md': strToU8('# Vault needle') })) });
  await expect(editor(page)).toHaveValue('# Vault needle');
  await expect(page.locator('.wp')).toBeVisible();
  await search(page);
  await find(page).press('Control+Backslash');
  await expect(page.locator('.wp')).toBeHidden();
  await expect(find(page)).toHaveValue('needle');
  await find(page).press('Control+Backslash');
  await expect(page.locator('.wp')).toBeVisible();
  await expect(find(page)).toHaveValue('needle');
});
