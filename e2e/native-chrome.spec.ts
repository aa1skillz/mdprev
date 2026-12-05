import { expect, test, type Page } from '@playwright/test';
import { fileMenu } from './helpers';

const THEME_COLOR = 'meta[name="theme-color"]';
const LIGHT = '#f8f7f2';
const DARK = '#181613';

for (const os of ['light', 'dark'] as const) {
  const saved = os === 'light' ? 'dark' : 'light';
  test(`theme lưu ${saved} thắng OS ${os} trước hydrate`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: os });
    await page.addInitScript((theme) => localStorage.setItem('mdprev-theme', theme), saved);
    await page.route('**/*.js', (route) => route.abort());
    await page.goto('/app/');
    await expect(page.locator('astro-island[client="only"]')).toHaveAttribute('ssr', '');
    const meta = page.locator(THEME_COLOR);
    await expect(meta).toHaveCount(1);
    await expect(meta).toHaveAttribute('content', saved === 'dark' ? DARK : LIGHT);
    expect(await meta.getAttribute('media')).toBeNull();
  });
}

test('theme-color theo OS, rồi theo lựa chọn của người dùng', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/app/');
  const meta = page.locator(THEME_COLOR);
  await expect(meta).toHaveAttribute('content', LIGHT);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(meta).toHaveAttribute('content', DARK);
  await page.getByRole('button', { name: 'Switch theme' }).click();
  await expect(meta).toHaveAttribute('content', LIGHT);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(meta).toHaveAttribute('content', LIGHT);
});

test.describe('trang tĩnh khi tắt JavaScript', () => {
  test.use({ javaScriptEnabled: false, colorScheme: 'dark' });

  test('giữ hai màu fallback theo media', async ({ page }) => {
    await page.goto('/privacy/');
    await expect(page.locator(THEME_COLOR)).toHaveCount(2);
    await expect(page.locator(`${THEME_COLOR}[media="(prefers-color-scheme: light)"]`)).toHaveAttribute('content', LIGHT);
    await expect(page.locator(`${THEME_COLOR}[media="(prefers-color-scheme: dark)"]`)).toHaveAttribute('content', DARK);
  });
});

async function mockInstall(page: Page, { fail = false, counter = 'testPrompts' } = {}) {
  const prevented = await page.evaluate(({ fail, counter }) => {
    const root = document.documentElement;
    root.dataset[counter] = '0';
    const event = new Event('beforeinstallprompt', { cancelable: true });
    Object.assign(event, {
      async prompt() {
        root.dataset[counter] = String(Number(root.dataset[counter]) + 1);
        if (fail) throw new Error('Prompt failed');
        return { outcome: 'dismissed' };
      },
    });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  }, { fail, counter });
  expect(prevented).toBe(true);
}

async function install(page: Page) {
  await fileMenu(page).click();
  await page.getByRole('button', { name: 'Install app', exact: true }).click();
}

test('dismiss im lặng, dùng fallback rồi nhận event cài đặt mới', async ({ page }) => {
  await page.goto('/app/');
  await mockInstall(page);
  await install(page);
  await expect(page.locator('html')).toHaveAttribute('data-test-prompts', '1');
  await expect(page.locator('.pv-flash')).toHaveCount(0);
  await install(page);
  await expect(page.locator('.pv-flash')).toContainText(/browser menu.*add to home screen/i);
  await expect(page.locator('html')).toHaveAttribute('data-test-prompts', '1');
  await mockInstall(page, { counter: 'testNewPrompts' });
  await install(page);
  await expect(page.locator('html')).toHaveAttribute('data-test-new-prompts', '1');
  await expect(page.locator('html')).toHaveAttribute('data-test-prompts', '1');
});

test('appinstalled bỏ event cài đặt đang giữ', async ({ page }) => {
  await page.goto('/app/');
  await mockInstall(page);
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await install(page);
  await expect(page.locator('.pv-flash')).toContainText(/browser menu.*add to home screen/i);
  await expect(page.locator('html')).toHaveAttribute('data-test-prompts', '0');
});

test('prompt lỗi hiện toast và bỏ event', async ({ page }) => {
  await page.goto('/app/');
  await mockInstall(page, { fail: true });
  await install(page);
  await expect(page.locator('.pv-flash')).toContainText('Install failed');
  await install(page);
  await expect(page.locator('.pv-flash')).toContainText(/add to home screen/i);
  await expect(page.locator('html')).toHaveAttribute('data-test-prompts', '1');
});

test('standalone chỉ gọi Install khi còn event hợp lệ', async ({ page }) => {
  await page.addInitScript(() => {
    const match = window.matchMedia.bind(window);
    window.matchMedia = (query) => match(query === '(display-mode: standalone)' ? 'all' : query);
  });
  await page.goto('/app/');
  await install(page);
  await expect(page.locator('.pv-flash')).toHaveCount(0);
  await mockInstall(page);
  await install(page);
  await expect(page.locator('html')).toHaveAttribute('data-test-prompts', '1');
});
