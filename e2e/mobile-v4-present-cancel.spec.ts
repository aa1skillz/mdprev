import { expect, test } from '@playwright/test';
import { openPresent } from './helpers';

for (const event of ['cancel', 'close'] as const) {
  test(`Present đóng và trả focus về nút mở khi browser phát ${event}`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('mdprev-md', '# Slide'));
    await page.goto('/app/');
    const slides = await openPresent(page);
    if (event === 'close') await slides.evaluate((dialog: HTMLDialogElement) => dialog.close());
    else await slides.dispatchEvent('cancel', { cancelable: true });
    await expect(page.locator('.sl-modal')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^present$/i })).toBeFocused();

    await openPresent(page);
    await page.keyboard.press('Escape');
    await expect(page.locator('.sl-modal')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^present$/i })).toBeFocused();
  });
}
