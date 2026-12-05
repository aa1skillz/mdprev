import { enterZen } from './helpers';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { phoneInspectorClose, ready, viewTab } from './helpers';

const portrait = { width: 390, height: 844 };
const theme = process.env['E2E_MOBILE_POLISH_THEME'] === 'dark' ? 'dark' : 'light';
test.use({ viewport: portrait, isMobile: true, hasTouch: true, reducedMotion: 'reduce', colorScheme: theme });

async function openApp(page: Page, markdown: string, path = '/app/') {
  await page.addInitScript((md) => localStorage.setItem('mdprev-md', md), markdown);
  await page.goto(path);
  await ready(page);
}

async function capture(page: Page, name: string) {
  const dir = process.env['E2E_MOBILE_POLISH_SCREENSHOTS'];
  if (dir) await page.screenshot({ path: join(dir, `${name}-${theme}.png`), scale: 'css' });
}

async function assertTouchSize(target: Locator) {
  await expect(target).toBeVisible();
  const box = (await target.boundingBox())!;
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
}

test('Inspector phủ có Close 44px và trả focus về nút mở', async ({ page }) => {
  await openApp(page, '# Notes\n\n## First item\n');
  const opener = page.getByRole('button', { name: 'Outline', exact: true });
  const close = phoneInspectorClose(page);
  const panel = page.locator('.pv-insp');
  await opener.tap();
  await assertTouchSize(close);
  for (const tab of await panel.getByRole('tab').all()) {
    const box = (await tab.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  }
  await capture(page, '01-inspector');
  await close.tap();
  await expect(panel).toBeHidden();
  await expect(opener).toBeFocused();

  await viewTab(page, 'Read').tap();
  const contents = page.getByRole('button', { name: 'Outline', exact: true });
  await contents.tap();
  await assertTouchSize(close);
  await expect(panel).toHaveAttribute('aria-modal', 'true');
  await close.focus();
  await page.keyboard.press('Shift+Tab');
  await expect(panel.getByRole('button', { name: 'Documents', exact: true })).toBeFocused();
  const backgroundMenu = page.getByRole('button', { name: 'File menu', exact: true, includeHidden: true });
  const file = (await backgroundMenu.boundingBox())!;
  await page.touchscreen.tap(file.x + file.width / 2, file.y + file.height / 2);
  await expect(panel).toBeHidden();
  await expect(backgroundMenu).toHaveAttribute('aria-expanded', 'false');
  await expect(contents).toBeFocused();

  await contents.tap();
  await expect(panel).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(contents).toBeFocused();

  await contents.tap();
  const coverClose = panel.getByRole('button', { name: 'Close Inspector', exact: true });
  await page.setViewportSize({ width: 844, height: 390 });
  await assertTouchSize(coverClose);
  await page.setViewportSize({ width: 900, height: 390 });
  await expect(panel).toBeVisible();
  await expect(coverClose).toBeHidden();
});

test('link footer có hộp chạm thật 44px và không chồng lấn', async ({ page }) => {
  for (const path of ['/privacy/', '/']) {
    await page.goto(path);
    const footer = page.getByRole('navigation', { name: 'Site', exact: true });
    const links = footer.getByRole('link');
    await expect(links).toHaveCount(6);
    for (const link of await links.all()) await assertTouchSize(link);
    const overlaps = await links.evaluateAll((anchors) => {
      const boxes = anchors.map((anchor) => anchor.getBoundingClientRect());
      return boxes.some((a, i) => boxes.slice(i + 1).some((b) =>
        a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom));
    });
    expect(overlaps).toBe(false);
    if (path === '/privacy/') {
      await footer.scrollIntoViewIfNeeded();
      await capture(page, '02-footer');
    }
  }
});

test('hàng phím theo đáy visualViewport khi xoay dọc/ngang và khi viewport đổi', async ({ page }) => {
  await openApp(page, '# Notes\n\nDraft');
  const editor = page.locator('.ed-ta');
  const keys = page.locator('.pv-keys');
  const bottomGap = () => keys.evaluate((el) => {
    const vv = window.visualViewport!;
    return Math.abs(el.getBoundingClientRect().bottom - (vv.offsetTop + vv.height));
  });
  await editor.focus();
  await assertTouchSize(keys);
  await expect.poll(bottomGap).toBeLessThanOrEqual(1);
  await capture(page, '03-phone-keys');

  for (const viewport of [{ width: 844, height: 390 }, portrait]) {
    await page.setViewportSize(viewport);
    await expect(editor).toBeFocused();
    await expect(keys).toBeVisible();
    await expect.poll(bottomGap).toBeLessThanOrEqual(1);
  }

  // Headless không có bàn phím hệ điều hành. Giả lập vv đổi độc lập với layout viewport.
  for (const [event, offsetTop, height] of [['resize', 0, 500], ['scroll', 24, 500], ['orientationchange', 0, 410]] as const) {
    await page.evaluate(({ event, offsetTop, height }) => {
      const vv = window.visualViewport!;
      Object.defineProperties(vv, { offsetTop: { value: offsetTop, configurable: true }, height: { value: height, configurable: true } });
      (event === 'orientationchange' ? window : vv).dispatchEvent(new Event(event));
    }, { event, offsetTop, height });
    await expect.poll(bottomGap).toBeLessThanOrEqual(1);
  }
  await page.locator('.pv-keys-done').tap();
  await expect(keys).toBeHidden();
  await expect(page.locator('.appbar')).toBeVisible();
});

for (const path of ['/app/', '/']) test(`editor và hàng phím co ngay, chỉ hoãn cuộn caret trong composition (${path})`, async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mdprev-md-wrap', '0'));
  const source = Array.from({ length: 50 }, (_, i) => `Line ${i + 1}`).join('\n');
  await openApp(page, source, path);
  const editor = page.locator('.ed-ta');
  const keys = page.locator('.pv-keys');
  const resize = (top: number, height: number) => page.evaluate(([offsetTop, height]) => {
    const vv = window.visualViewport!;
    Object.defineProperties(vv, { offsetTop: { value: offsetTop, configurable: true }, height: { value: height, configurable: true } });
    vv.dispatchEvent(new Event('resize'));
  }, [top, height]);
  const geometry = () => editor.evaluate((t: HTMLTextAreaElement) => {
    const bounds = t.getBoundingClientRect();
    const style = getComputedStyle(t);
    const lh = parseFloat(style.lineHeight);
    const row = t.value.slice(0, t.selectionEnd).split('\n').length - 1;
    const caretTop = bounds.top + parseFloat(style.paddingTop) + row * lh - t.scrollTop;
    const bar = document.querySelector('.pv-keys')!.getBoundingClientRect();
    return { caretTop, caretBottom: caretTop + lh, editorBottom: bounds.bottom, barTop: bar.top, barBottom: bar.bottom, scroll: t.scrollTop, end: t.selectionEnd };
  });
  const assertCaret = async (top: number, bottom: number) => {
    await expect(keys).toHaveCount(1);
    await expect(keys).toBeVisible();
    await expect(page.locator('.appbar, .pv-bar').filter({ visible: true })).toHaveCount(0);
    await expect.poll(async () => Math.abs((await geometry()).barBottom - bottom)).toBeLessThanOrEqual(1);
    const g = await geometry();
    expect(g.caretTop).toBeGreaterThanOrEqual(top - 1);
    expect(g.caretBottom).toBeLessThanOrEqual(Math.min(g.editorBottom, g.barTop) - 3);
    expect(g.editorBottom).toBeLessThanOrEqual(g.barTop);
    expect(g.barTop - g.editorBottom).toBeLessThanOrEqual(2);
    await expect(editor).toBeFocused();
  };
  const node = await editor.elementHandle();
  await editor.focus();
  await editor.evaluate((t: HTMLTextAreaElement) => t.setSelectionRange(0, 0));
  await resize(30, 382);
  await assertCaret(30, 412);
  await editor.evaluate((t: HTMLTextAreaElement) => t.setSelectionRange(t.value.length, t.value.length));
  await resize(12, 382);
  await assertCaret(12, 394);
  const before = await geometry();
  await editor.dispatchEvent('compositionstart');
  await resize(20, 280);
  await expect.poll(async () => Math.abs((await geometry()).barBottom - 300)).toBeLessThanOrEqual(1);
  const during = await geometry();
  expect(Math.abs(during.editorBottom - during.barTop)).toBeLessThanOrEqual(2);
  expect(during.scroll).toBe(before.scroll);
  expect(during.end).toBe(before.end);
  await expect(editor).toHaveValue(source);
  await page.keyboard.insertText(' Tiếng Việt');
  await editor.dispatchEvent('compositionend');
  await assertCaret(20, 300);
  expect(await editor.evaluate((t, before) => t === before, node)).toBe(true);
  await expect(editor).toHaveValue(source + ' Tiếng Việt');
  await page.setViewportSize({ width: 844, height: 390 });
  await resize(0, 190);
  await assertCaret(0, 190);
  await expect(editor).toHaveValue(source + ' Tiếng Việt');
});

test('màn rộng cảm ứng giữ hàng tài liệu khi visualViewport co', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 390 });
  await openApp(page, '# Draft');
  await page.locator('.ed-ta').focus();
  await page.evaluate(() => {
    const vv = window.visualViewport!;
    Object.defineProperty(vv, 'height', { value: 190, configurable: true });
    vv.dispatchEvent(new Event('resize'));
  });
  const keys = page.locator('.pv-keys');
  await expect.poll(async () => Math.round((await keys.boundingBox())!.y + (await keys.boundingBox())!.height)).toBe(190);
  await expect(page.locator('.pv-bar')).toBeVisible();
  expect(await page.locator('.pv').evaluate((el: HTMLElement) => el.style.getPropertyValue('--keys-editor-height'))).toBe('');
});

async function codeEdges(page: Page, pre: Locator) {
  const png = await pre.screenshot({ scale: 'css' });
  return page.evaluate(async (bytes) => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: 'image/png' }));
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(bitmap, 0, 0);
    const sample = (x: number) => context.getImageData(x, 4, 1, 1).data[0]!;
    return { left: sample(2), mid: sample(Math.floor(bitmap.width / 2)), right: sample(bitmap.width - 3) };
  }, [...png]);
}

test('gợi ý code chỉ hiện ở mép còn cuộn được trong bản xem', async ({ page }) => {
  await openApp(page, `# Command\n\n\`\`\`sh\nmdprev ${'--output very-long-filename.md '.repeat(5)}\n\`\`\`\n\n\`\`\`\necho OK\n\`\`\`\n`);
  await viewTab(page, 'Read').tap();
  const code = page.locator('.pv-out .cb > pre');
  const long = code.first();
  await expect(long).toHaveClass(/astro-code/);
  expect(await long.evaluate((el) => el.scrollWidth)).toBeGreaterThan(await long.evaluate((el) => el.clientWidth));
  const start = await codeEdges(page, long);
  expect(Math.abs(start.left - start.mid)).toBeLessThanOrEqual(2);
  expect(Math.abs(start.right - start.mid)).toBeGreaterThan(5);
  await capture(page, '04-code-scroll');
  await long.evaluate((el) => { el.scrollLeft = el.scrollWidth; });
  const end = await codeEdges(page, long);
  expect(Math.abs(end.left - end.mid)).toBeGreaterThan(5);
  expect(Math.abs(end.right - end.mid)).toBeLessThanOrEqual(2);
  const short = await codeEdges(page, code.last());
  // Gradient và nền phẳng có thể lệch 1–2 mức RGB khi trình duyệt lượng tử hóa.
  expect(Math.abs(short.left - short.mid)).toBeLessThanOrEqual(2);
  expect(Math.abs(short.right - short.mid)).toBeLessThanOrEqual(2);
  await page.emulateMedia({ media: 'print' });
  await expect(long).toHaveCSS('background-image', 'none');
});

test('Zen Read thu pill sau khi cuộn, gọi lại và đổi sang Write', async ({ page }) => {
  await openApp(page, '# Reading notes\n\n' + 'Keep the reading area clear across the full page.\n\n'.repeat(50));
  await viewTab(page, 'Read').tap();
  await enterZen(page, { touch: true });
  const pill = page.locator('.zc-top');
  const out = page.locator('.pv-out');
  const write = pill.getByRole('button', { name: 'Write in Zen', exact: true });
  const recall = pill.getByRole('button', { name: 'Show Zen controls' });
  await assertTouchSize(write);
  await assertTouchSize(pill.getByRole('button', { name: 'Exit Zen', exact: true }));
  const outBox = await out.boundingBox();
  await out.evaluate((el) => { el.scrollTop = 350; });
  await expect(recall).toBeVisible();
  await assertTouchSize(recall);
  await expect(write).toBeHidden();
  expect(await out.boundingBox()).toEqual(outBox);
  await recall.tap();
  await expect(write).toBeVisible();
  await capture(page, '05-zen-pill');
  await write.tap();
  await expect(page.locator('.pv')).not.toHaveAttribute('data-zread', '1');
  await expect(page.locator('.ed-ta')).toBeFocused();
});
