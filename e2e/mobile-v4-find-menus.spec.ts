import { expect, test } from '@playwright/test';
import { fileMenu, openPhoneKeySheet, viewOptions } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mdprev-md', '# Draft needle'));
});

test('Bold trong ⋯ giữ nguyên Find và focus ở ô soạn trên phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/app/');
  const editor = page.locator('.ed-ta');
  await expect(editor).toBeEditable();
  await editor.press('Control+f');
  const find = page.getByRole('textbox', { name: 'Find', exact: true });
  await expect(find).toBeFocused();
  await find.fill('needle');
  const input = await find.elementHandle();
  await editor.press('End');
  await editor.press('Space');
  const sheet = await openPhoneKeySheet(page, 'Markdown');
  await sheet.getByRole('button', { name: 'Bold', exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect(editor).toBeFocused();
  await page.keyboard.type('bold');
  await expect(editor).toHaveValue('# Draft needle **bold**');
  await expect(find).toHaveValue('needle');
  expect(await find.evaluate((el, old) => el === old, input)).toBe(true);
});

test('File tạm ẩn Find trên phone và trả lại query cùng nút mở File', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/app/');
  await page.locator('.ed-ta').press('Control+f');
  const find = page.locator('.pv-find input[aria-label="Find"]');
  await expect(find).toBeFocused();
  await find.fill('needle');
  await fileMenu(page).click();
  await expect(find).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(fileMenu(page)).toBeFocused();
  await expect(find).toBeVisible();
  await expect(find).toHaveValue('needle');
});

for (const menu of ['Open', 'View']) {
  test(`đóng ${menu} trên desktop giữ focus ở nút mở khi Find đang chạy`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/app/');
    await page.locator('.ed-ta').press('Control+f');
    const find = page.getByRole('textbox', { name: 'Find', exact: true });
    await expect(find).toBeFocused();
    await find.fill('needle');
    const trigger = menu === 'Open' ? page.getByRole('button', { name: 'Open menu', exact: true }) : viewOptions(page);
    await trigger.click();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(trigger).toBeFocused();
    await expect(find).toHaveValue('needle');
  });
}
