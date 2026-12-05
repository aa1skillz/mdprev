import { expect, test } from '@playwright/test';
import { fileMenu, inspectorToggle, ready, viewTab } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mdprev-md', '# Draft'));
});

test('Ctrl/⌘+S lưu tài liệu khi Palette đang mở', async ({ page }) => {
  await page.goto('/app/');
  await ready(page);
  await page.getByRole('button', { name: 'Search or run a command' }).click();
  const palette = page.locator('.pal');
  await expect(palette).toBeVisible();
  for (const modifier of ['ctrlKey', 'metaKey'] as const) {
    const prevented = await palette.locator('input').evaluate((input, key) =>
      !input.dispatchEvent(new KeyboardEvent('keydown', { key: 's', bubbles: true, cancelable: true, [key]: true })), modifier);
    expect(prevented).toBe(true);
  }
  await expect(page.locator('.pv-flash')).toContainText(/saved in this browser/i);
  await expect(palette).toBeVisible();
});

test('Ctrl+S lưu tài liệu khi Lightbox giữ keydown ở capture', async ({ page }) => {
  await page.goto('/app/');
  await page.locator('.ed-ta').fill('# Draft\n\n![Logo](/favicon.svg)');
  await viewTab(page, 'Read').click();
  await page.getByRole('img', { name: 'Logo', exact: true }).click();
  const lightbox = page.getByRole('dialog', { name: 'Image viewer' });
  await expect(lightbox).toBeFocused();
  await page.keyboard.press('Control+s');
  await expect(page.locator('.pv-flash')).toContainText(/saved in this browser/i);
  await expect(lightbox).toBeVisible();
});

test('Ctrl+S lưu khi File sheet đang mở trên tablet', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 800 });
  await page.goto('/app/');
  await fileMenu(page).click();
  await page.keyboard.press('Control+s');
  await expect(page.locator('.pv-flash')).toContainText(/saved in this browser/i);
});

for (const key of ['Control+f', 'Control+Shift+Backslash', 'o']) {
  test(`${key} đóng Inspector phủ trên tablet`, async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 800 });
    await page.goto('/app/');
    await inspectorToggle(page).click();
    const cover = page.locator('.pv-insp[data-cover]');
    await expect(cover.getByRole('tab', { selected: true })).toBeFocused();
    await page.keyboard.press(key);
    await expect(cover).toHaveCount(0);
    if (key === 'Control+f') await expect(page.getByRole('textbox', { name: 'Find', exact: true })).toBeFocused();
    else await expect(inspectorToggle(page)).toBeFocused();
  });
}
