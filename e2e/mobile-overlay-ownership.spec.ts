import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { enterZen, fileMenu, openPhoneOutput, openPresent, phoneInspectorClose, viewTab } from './helpers';

const draft = '# First\n\nneedle needle\n\n' + '## Another heading\n\ncontent\n\n'.repeat(20);
const find = (page: Page) => page.getByRole('textbox', { name: 'Find', exact: true });
const file = (page: Page) => page.getByRole('dialog', { name: 'File', exact: true });
const modals = (page: Page) => page.locator(':modal');
const slides = (page: Page) => page.locator('.sl-modal:modal');
const offset = (page: Page) => page.evaluate(() => scrollY);

async function fileAction(page: Page, name: string) {
  await fileMenu(page).tap();
  await file(page).getByRole('button', { name, exact: true }).tap();
}

async function holdChunk(page: Page, asset: string) {
  let resume!: () => void;
  let intercepted!: (url: string) => void;
  const release = new Promise<void>((resolve) => { resume = resolve; });
  const requested = new Promise<string>((resolve) => { intercepted = resolve; });
  await page.route(`**/${asset}.*.js`, async (route) => {
    intercepted(route.request().url());
    await release;
    await route.continue().catch(() => {});
  });
  return {
    requested, resume,
    async finish() {
      const url = await requested;
      resume();
      await page.evaluate(async (chunk) => { await import(chunk); }, url);
    },
  };
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript((source) => localStorage.setItem('mdprev-md', source), draft);
  await page.goto('/');
  await expect(fileMenu(page)).toBeVisible();
});

for (const [width, height] of [[390, 844], [1280, 900]] as const) test.describe(`Present tại ${width}px`, () => {
  test.use({ viewport: { width, height }, isMobile: width < 640, hasTouch: width < 640, reducedMotion: 'reduce' });

  async function present(page: Page) {
    if (width < 640) {
      await fileAction(page, 'Present');
      await expect(slides(page).locator('.sl')).toBeFocused();
    } else await openPresent(page);
  }

  for (const key of ['Control+f', 'Control+Shift+o', 'Control+/']) test(`${key} chỉ tới lớp đang sở hữu phím`, async ({ page }) => {
    await present(page);
    await page.keyboard.press(key);
    await expect(modals(page)).toHaveCount(1);
    await expect(slides(page).locator('.sl')).toBeFocused();
    await expect(page.locator('.pv-find, dialog.pv-insp, .pal')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(slides(page)).toHaveCount(0);
    await expect(find(page)).toHaveCount(0);
    await expect(page.locator('html')).toHaveCSS('overflow-y', 'visible');
  });

  test('hash đóng Present và đặt focus tại About', async ({ page }) => {
    const before = await offset(page);
    await present(page);
    await page.evaluate(() => { location.hash = 'about'; });
    await expect(modals(page)).toHaveCount(0);
    await expect(page.locator('#about')).toBeFocused();
    const first = await offset(page);
    expect(first).toBeGreaterThan(before);
    await page.keyboard.press('Escape');
    await expect(page.locator('#about')).toBeFocused();
    await page.keyboard.press('PageDown');
    await expect.poll(() => offset(page)).toBeGreaterThan(first);
    await page.waitForTimeout(400);
    await page.goBack();
    await expect.poll(() => offset(page)).toBe(before);
  });
});

test.describe('Inspector phủ vùng soạn khi xoay ngang', () => {
  test.use({ viewport: { width: 740, height: 360 }, isMobile: true, hasTouch: true });

  test('Ctrl+F đóng Inspector phủ và mở Find ngay', async ({ page }) => {
    const inspector = page.locator('.pv-insp[data-cover]');
    await page.getByRole('button', { name: 'Inspector', exact: true }).tap();
    await expect(inspector.getByRole('tab', { name: 'Outline' })).toBeFocused();
    await page.keyboard.press('Control+f');
    await expect(inspector).toHaveCount(0);
    await expect(find(page)).toBeFocused();
  });
});

test.describe('Inspector native trên phone', () => {
  test.use({ viewport: { width: 640, height: 360 }, isMobile: true, hasTouch: true });

  test('Ctrl+F đợi Inspector đóng', async ({ page }) => {
    const inspector = page.locator('dialog.pv-insp:modal');
    await page.getByRole('button', { name: 'Outline', exact: true }).tap();
    await expect(phoneInspectorClose(page)).toBeFocused();
    await page.keyboard.press('Control+f');
    await expect(page.locator('.pv-find')).toHaveCount(0);
    await expect(inspector).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(inspector).toHaveCount(0);
    await page.locator('.ed-ta').press('Control+f');
    await expect(find(page)).toBeFocused();
  });
});

test.describe('hủy lớp tải lười trên phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });

  for (const [asset, dialog] of [
    ['ThemeDialog', 'Document theme'],
    ['ShareDialog', 'Share with a password'],
    ['SiteDialog', 'Export static site'],
  ] as const) test(`${asset} → Esc → Find rồi nhả chunk`, async ({ page }, info) => {
    const chunk = await holdChunk(page, asset);
    try {
      if (asset === 'ThemeDialog') {
        await fileAction(page, 'View options');
        await page.getByRole('button', { name: /^Theme…/ }).tap();
      } else {
        if (asset === 'SiteDialog') {
          const dir = info.outputPath('vault');
          mkdirSync(dir, { recursive: true });
          writeFileSync(join(dir, 'Home.md'), draft);
          await openPhoneOutput(page);
          await page.getByRole('button', { name: /^More formats/ }).tap();
          const [chooser] = await Promise.all([
            page.waitForEvent('filechooser'),
            page.getByRole('button', { name: /^Open a vault for ZIP/ }).tap(),
          ]);
          await chooser.setFiles(dir);
          await expect(page.locator('.pv')).toHaveAttribute('data-ws', '1');
        }
        await openPhoneOutput(page);
        await page.getByRole('button', { name: asset === 'ShareDialog' ? /^Share with password/ : /^Publish vault/ }).tap();
      }
      await chunk.requested;
      await page.keyboard.press('Escape');
      await fileAction(page, 'Find');
      await expect(find(page)).toBeFocused();
      await chunk.finish();
      await expect(page.getByRole('dialog', { name: dialog, exact: true })).toHaveCount(0);
      await expect(find(page)).toBeFocused();
      await expect(modals(page)).toHaveCount(0);
    } finally {
      chunk.resume();
    }
  });

  test('lỗi tải Theme giải phóng yêu cầu', async ({ page }) => {
    const errors: Error[] = [];
    page.on('pageerror', (error) => errors.push(error));
    await page.route('**/ThemeDialog.*.js', (route) => route.abort());
    await fileAction(page, 'View options');
    await page.getByRole('button', { name: /^Theme…/ }).tap();
    await expect(page.locator('.pv-flash')).toContainText(/could not load dialog/i);
    await fileAction(page, 'Find');
    await expect(find(page)).toBeFocused();
    expect(errors).toEqual([]);
  });

  test('Theme đóng bằng Esc trả focus về File', async ({ page }) => {
    await fileAction(page, 'View options');
    await page.getByRole('button', { name: /^Theme…/ }).tap();
    const theme = page.getByRole('dialog', { name: 'Document theme' });
    await expect(theme.getByRole('button', { name: 'Done' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(theme).toHaveCount(0);
    await expect(fileMenu(page)).toBeFocused();
  });

  test('Documents bị hủy khi tải không tạo entry khi reload', async ({ page }) => {
    const chunk = await holdChunk(page, 'MobileDocuments');
    const entries = await page.evaluate(() => history.length);
    try {
      await page.getByRole('button', { name: /, Documents$/ }).tap();
      await chunk.requested;
      await page.keyboard.press('Escape');
      await chunk.finish();
      expect(await page.evaluate(() => history.length)).toBe(entries);
      expect(await page.evaluate(() => history.state?.mdprevDocuments ?? null)).toBeNull();
      await page.reload();
      await expect(fileMenu(page)).toBeVisible();
      await expect(modals(page)).toHaveCount(0);
    } finally {
      chunk.resume();
    }
  });

  test('Esc đầu chỉ hủy ReadFind đang nạp trong Zen', async ({ page }) => {
    await viewTab(page, 'Read').tap();
    await enterZen(page, { touch: true });
    const chunk = await holdChunk(page, 'ReadFind');
    try {
      await page.locator('.pv-out').focus();
      await page.keyboard.press('Control+f');
      await chunk.requested;
      await page.keyboard.press('Escape');
      await chunk.finish();
      await expect(page.locator('.pv[data-zread]')).toHaveCount(1);
      await expect(find(page)).toHaveCount(0);
      await page.keyboard.press('Escape');
      await expect(page.locator('.pv[data-zen]')).toHaveCount(0);
    } finally {
      chunk.resume();
    }
  });

  test('Zen giữ scrollY qua xoay ngang rồi xoay dọc', async ({ page }) => {
    await viewTab(page, 'Read').tap();
    await page.evaluate(() => window.scrollTo(0, 16));
    await expect.poll(() => offset(page)).toBe(16);
    await enterZen(page, { touch: true });
    await page.setViewportSize({ width: 844, height: 390 });
    await expect.poll(() => offset(page)).toBe(16);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.keyboard.press('Escape');
    await expect(page.locator('.pv[data-zen]')).toHaveCount(0);
    await expect.poll(() => offset(page)).toBe(16);
  });

  test('mở Find từ File khi đang ở About đưa input trở lại viewport', async ({ page }) => {
    await page.evaluate(() => { location.hash = 'about'; });
    await expect(page.locator('#about')).toBeFocused();
    await expect.poll(() => offset(page)).toBeGreaterThan(0);
    await page.getByLabel('Choose a Markdown file').setInputFiles({
      name: 'replacement.md', mimeType: 'text/markdown', buffer: Buffer.from('# Replacement'),
    });
    await expect(page.locator('.pv-out')).toContainText('Replacement');
    await page.getByRole('button', { name: 'Outline', exact: true }).tap();
    await expect(page.locator('dialog.pv-insp:modal')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog.pv-insp:modal')).toHaveCount(0);
    await expect.poll(() => offset(page)).toBeGreaterThan(0);
    await expect(fileMenu(page)).toBeInViewport();
    await fileAction(page, 'Find');
    await expect(find(page)).toBeInViewport();
    await expect(find(page)).toBeFocused();
  });

  test('File tạm ẩn Edit Find, trả lại query và cùng textarea', async ({ page }) => {
    await fileAction(page, 'Find');
    await find(page).fill('needle');
    await page.getByLabel('Replace with').fill('changed');
    const editor = await page.locator('.ed-ta').elementHandle();
    await fileMenu(page).tap();
    await expect(file(page)).toBeVisible();
    await expect(page.locator('.pv-find')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(find(page)).toHaveValue('needle');
    await expect(page.getByLabel('Replace with')).toHaveValue('changed');
    await page.keyboard.press('Escape');
    await expect(find(page)).toHaveCount(0);
    expect(await editor!.evaluate((node) => node === document.querySelector('.ed-ta'))).toBe(true);
    await page.getByLabel('Choose a Markdown file').setInputFiles({
      name: 'second.md', mimeType: 'text/markdown', buffer: Buffer.from('# Second'),
    });
    await expect(page.locator('.pv-out')).toContainText('Second');
    await viewTab(page, 'Edit').tap();
    await page.locator('.ed-ta').press('Control+f');
    await expect(find(page)).toHaveValue('');
    await expect(page.getByLabel('Replace with')).toHaveValue('');
  });
});
