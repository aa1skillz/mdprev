import { expect, test, type Page } from '@playwright/test';
import { enterZen, fileMenu, viewTab } from './helpers';

const viewport = { width: 390, height: 844 };
const draft = '# First document\n\n' + 'First needle.\n\n'.repeat(120);
const readPane = (page: Page) => page.locator('.pv-out');
const find = (page: Page) => page.getByRole('textbox', { name: 'Find', exact: true });
const file = (page: Page) => page.getByRole('dialog', { name: 'File', exact: true });
const scrollY = (page: Page) => page.evaluate(() => window.scrollY);

test.use({ viewport, hasTouch: true, reducedMotion: 'reduce' });
test.beforeEach(async ({ page }) => {
  await page.addInitScript((md) => localStorage.setItem('mdprev-md', md), draft);
  await page.goto('/');
  await expect(fileMenu(page)).toBeVisible();
});

async function fileAction(page: Page, name: string) {
  await fileMenu(page).tap();
  await file(page).getByRole('button', { name, exact: true }).tap();
}

async function replaceFile(page: Page, title = 'Replacement') {
  await page.getByLabel('Choose a Markdown file').setInputFiles({
    name: `${title}.md`, mimeType: 'text/markdown', buffer: Buffer.from(`# ${title}`),
  });
  await expect(readPane(page)).toContainText(title);
}

async function goAbout(page: Page) {
  await fileMenu(page).tap();
  await file(page).getByRole('link', { name: /About.*mdprev/ }).tap();
}

async function betweenLayers(page: Page, layer = '') {
  await expect(page.locator('.pv-find')).toHaveCount(0);
  await expect(page.locator('dialog:modal')).toHaveCount(layer && layer !== '.pv-menu-file' ? 1 : 0);
  const inZen = await page.locator('.home-tool .pv[data-zen]').count();
  await expect(page.locator('html')).toHaveCSS('overflow-y', inZen || (layer && layer !== '.pv-menu-file') ? 'hidden' : 'visible');
  await expect(page.locator('body')).toHaveCSS('overflow-y', 'visible');
  await expect.poll(() => page.evaluate((surface) => {
    const el = document.activeElement;
    if (!el || el.closest('[inert]') || !el.getClientRects().length || getComputedStyle(el).visibility !== 'visible') return false;
    return !surface || !!el.closest(surface);
  }, layer)).toBe(true);
}

async function scrollAboutAndBack(page: Page, origin: number) {
  await expect(page).toHaveURL(/#about$/);
  await expect.poll(() => scrollY(page)).toBeGreaterThan(origin);
  const initial = await scrollY(page);
  await page.touchscreen.tap(120, 250);
  await page.keyboard.press('PageDown');
  await expect.poll(() => scrollY(page)).toBeGreaterThan(initial);
  await page.waitForTimeout(400); // Safari khôi phục offset sau khi cuộn native kết thúc
  await page.goBack();
  await expect(page).not.toHaveURL(/#about$/);
  await expect.poll(() => scrollY(page)).toBe(origin);
  await expect(fileMenu(page)).toBeInViewport();
  await betweenLayers(page);
}

for (const [width, height] of [[390, 844], [360, 740]] as const) test.describe(`bất biến khi chunk còn đang nạp ${width}×${height}`, () => {
  test.use({ viewport: { width, height }, isMobile: true });

  type Row = {
    name: string;
    prepare?: (page: Page) => Promise<void>;
    edit?: boolean;
    change: (page: Page) => Promise<unknown>;
    layer?: string;
    about?: boolean;
    pending?: { asset: string; open: (page: Page) => Promise<void>; surface: string };
  };
  const rows: Row[] = [
    { name: 'Read → Edit', change: (page) => viewTab(page, 'Edit').tap() },
    { name: 'Read → Edit → Read', change: async (page) => {
      await viewTab(page, 'Edit').tap();
      await expect(page.locator('.pv')).toHaveAttribute('data-sview', 'src');
      await viewTab(page, 'Read').tap();
    } },
    { name: 'Zen Read → Exit', prepare: (page) => enterZen(page, { touch: true }), change: (page) => page.keyboard.press('Escape') },
    { name: 'hashchange → Back khi đang nạp', change: async (page) => {
      await page.evaluate(() => { location.hash = 'about'; });
      await expect(page).toHaveURL(/#about$/);
      await expect.poll(() => scrollY(page)).toBeGreaterThan(0);
      await page.goBack();
      await expect(page).not.toHaveURL(/#about$/);
    } },
    { name: 'mở File menu', change: (page) => fileMenu(page).tap(), layer: '.pv-menu-file' },
    { name: 'Read → File → About', change: goAbout, about: true },
    { name: 'đổi tab', prepare: (page) => replaceFile(page, 'Another tab'), change: async (page) => {
      await page.keyboard.press('Alt+1');
      await expect(readPane(page)).toContainText('First document');
    } },
    { name: 'thay file', change: replaceFile },
    { name: 'Edit → File → About', edit: true, change: goAbout, about: true },
    { name: 'mở Present', change: (page) => fileAction(page, 'Present'), layer: '.sl-modal' },
    { name: 'mở Inspector', change: (page) => page.getByRole('button', { name: 'Outline', exact: true }).tap(), layer: 'dialog.pv-insp' },
    { name: 'mở Output', change: (page) => fileAction(page, 'Output and share'), layer: '.pv-output-sheet' },
    { name: 'Present tải muộn → đổi mode', pending: {
      asset: 'StudioSlides', open: (page) => fileAction(page, 'Present'), surface: '.sl-modal',
    }, change: (page) => viewTab(page, 'Edit').tap() },
    { name: 'Inspector tải muộn → Esc', pending: {
      asset: 'InspectorPanel', open: (page) => page.getByRole('button', { name: 'Outline', exact: true }).tap(), surface: 'dialog.pv-insp',
    }, change: (page) => page.keyboard.press('Escape') },
    { name: 'Output tải muộn → About', pending: {
      asset: 'MobileOutput', open: (page) => fileAction(page, 'Output and share'), surface: '.pv-output-sheet',
    }, change: goAbout, about: true },
    { name: 'Images tải muộn → About', pending: {
      asset: 'StudioAssets', open: (page) => fileAction(page, 'Images…'), surface: '.hs.as',
    }, change: goAbout, about: true },
  ];

  for (const row of rows) test(row.name, async ({ page, browserName }) => {
    if (!row.edit) await viewTab(page, 'Read').tap();
    await row.prepare?.(page);
    const origin = await scrollY(page);
    let release!: () => void;
    let intercept!: (url: string) => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const request = new Promise<string>((resolve) => { intercept = resolve; });
    const asset = row.pending?.asset ?? (row.edit ? 'StudioFind' : 'ReadFind');
    await page.route(`**/${asset}.*.js`, async (route) => {
      intercept(route.request().url());
      await gate;
      await route.continue();
    });

    try {
      if (row.pending) await row.pending.open(page);
      else if (row.name === 'Zen Read → Exit') {
        await readPane(page).focus();
        await page.keyboard.press('Control+f');
      } else await fileAction(page, 'Find');
      const chunk = await request;
      await row.change(page);
      if (row.layer) await expect(page.locator(row.layer)).toBeVisible();
      release();
      await page.evaluate(async (url) => { await import(url); }, chunk);

      if (row.pending) await expect(page.locator(row.pending.surface)).toHaveCount(0);
      await betweenLayers(page, row.layer);
      if (row.about) await scrollAboutAndBack(page, origin);
      if (row.layer) {
        if (row.layer !== '.pv-menu-file') {
          if (browserName === 'chromium') {
            await page.mouse.move(20, 16);
            await page.mouse.wheel(0, 160);
          } else await page.keyboard.press('PageDown');
          await page.waitForTimeout(250);
          expect(await scrollY(page)).toBe(origin);
        }
        await page.keyboard.press('Escape');
        await expect(page.locator(row.layer)).toBeHidden();
        await betweenLayers(page);
      }
      await expect.poll(() => scrollY(page)).toBe(origin);
    } finally {
      release();
    }
  });

  test('đổi mode ngay khi host Find gắn vào DOM', async ({ page }) => {
    await viewTab(page, 'Read').tap();
    const edit = await viewTab(page, 'Edit').elementHandle();
    await page.evaluate((button) => {
      const mode = new MutationObserver(() => {
        if (!document.querySelector('.pv-rf')) return;
        mode.disconnect();
        button.click();
      });
      mode.observe(document.querySelector('.pv')!, { subtree: true, childList: true });
    }, edit as NonNullable<typeof edit>);
    await fileAction(page, 'Find');
    await expect(page.locator('.pv')).toHaveAttribute('data-sview', 'src');
    await betweenLayers(page);
    await viewTab(page, 'Read').tap();
    await betweenLayers(page);
  });

  test('File → Esc → Find → Esc, rồi thay tài liệu xoá query', async ({ page }) => {
    await viewTab(page, 'Read').tap();
    await fileAction(page, 'Find');
    await find(page).fill('needle');
    await fileMenu(page).tap();
    await expect(file(page)).toBeVisible();
    await expect(find(page)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(file(page)).toBeHidden();
    await expect(find(page)).toHaveValue('needle');
    await expect(find(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await betweenLayers(page);

    await fileAction(page, 'Find');
    await find(page).fill('needle');
    await replaceFile(page);
    await betweenLayers(page);
    await expect(readPane(page)).toBeVisible();
    await fileAction(page, 'Find');
    await expect(find(page)).toHaveValue('');
  });
});

// WebKit Playwright không phát wheel trong context isMobile:true. Viewport và CSS phone giữ nguyên.
for (const mode of ['Read', 'Edit'] as const) test(`wheel 160px trên Find ${mode} không cuộn document`, async ({ page }) => {
  if (mode === 'Read') await viewTab(page, 'Read').tap();
  await fileAction(page, 'Find');
  await expect(find(page)).toBeFocused();
  await expect(page.locator('html')).toHaveCSS('overflow-y', 'visible');
  const before = await scrollY(page);
  const { x, y, width, height } = (await find(page).boundingBox())!;
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.wheel(0, 160);
  await page.waitForTimeout(350);
  const after = await scrollY(page);
  console.log(`Find ${mode}: scrollY ${before} → ${after} sau wheel 160px`);
  expect(after).toBe(before);

  const pane = mode === 'Read' ? readPane(page) : page.locator('.ed-ta');
  const bottom = await pane.evaluate((node) => {
    node.scrollTop = node.scrollHeight;
    return node.scrollTop;
  });
  expect(bottom).toBeGreaterThan(0);
  const area = (await pane.boundingBox())!;
  await page.mouse.move(area.x + area.width / 2, area.y + area.height / 2);
  await page.mouse.wheel(0, 160);
  await page.waitForTimeout(350);
  expect(await scrollY(page)).toBe(before);
  await expect(page.getByRole('search')).toHaveCSS('overscroll-behavior-y', 'contain');
  await pane.evaluate((node) => { node.scrollTop = 0; });

  await page.keyboard.press('Escape');
  await expect(find(page)).toHaveCount(0);
  await goAbout(page);
  await expect(page).toHaveURL(/#about$/);
  const atAbout = await scrollY(page);
  await page.mouse.move(120, 250);
  await page.mouse.wheel(0, 160);
  await expect.poll(() => scrollY(page)).toBeGreaterThan(atAbout);
});
