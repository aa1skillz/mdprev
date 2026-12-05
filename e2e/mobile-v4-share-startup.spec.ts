import { expect, test } from '@playwright/test';
import { deflateRawSync } from 'node:zlib';
import { fileMenu } from './helpers';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

for (const { hash, chunk, role, name } of [
  { hash: '#d=' + deflateRawSync('# Shared needle').toString('base64url'), chunk: 'share', role: 'alertdialog', name: 'Open shared document' },
  { hash: '#e=AAAA', chunk: 'ShareDialog', role: 'dialog', name: 'Open protected document' },
] as const) {
  test(`${hash.slice(0, 3)} đợi chunk qua File và Esc, chỉ bỏ hash sau khi hiện hộp thoại`, async ({ page }) => {
    // Returning visitors already hydrate the home editor on the old build.
    await page.addInitScript((name) => {
      localStorage.setItem('mdprev-md', '# Local draft');
      const replace = history.replaceState.bind(history);
      history.replaceState = (state, title, url) => {
        if (location.hash && url && !new URL(url, location.href).hash) {
          document.documentElement.dataset.shareMounted = String(!!document.querySelector(`[aria-label="${name}"]`));
        }
        replace(state, title, url);
      };
    }, name);
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route(`**/${chunk}.*.js`, async (route) => {
      await held;
      await route.continue();
    });
    const request = page.waitForRequest((r) => new RegExp(`/${chunk}\\.`).test(r.url()));
    try {
      await page.goto('/' + hash, { waitUntil: 'domcontentloaded' });
      await request;
      await fileMenu(page).tap();
      await expect(page.getByRole('dialog', { name: 'File', exact: true })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog', { name: 'File', exact: true })).toBeHidden();
      expect.soft(new URL(page.url()).hash).toBe(hash);
      await expect(page.getByRole(role, { name, exact: true })).toHaveCount(0);
    } finally {
      release();
    }
    const dialog = page.getByRole(role, { name, exact: true });
    await expect(dialog).toBeVisible();
    await expect.poll(() => new URL(page.url()).hash).toBe('');
    await expect(page.locator('html')).toHaveAttribute('data-share-mounted', 'true');
    if (role === 'alertdialog') {
      await dialog.getByRole('button', { name: /^open$/i }).tap();
      await expect(page.locator('.ed-ta')).toHaveValue('# Shared needle');
    }
  });
}

test('home nạp hộp mật khẩu cho khách mở link #e= ngay lần đầu', async ({ page }) => {
  await page.goto('/#e=AAAA');
  await expect(page.getByRole('dialog', { name: 'Open protected document' })).toBeVisible();
  await expect.poll(() => new URL(page.url()).hash).toBe('');
});
