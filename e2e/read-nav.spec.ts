import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { openInspector, phoneSectionOutline, ready, viewTab } from './helpers';

/**
 * Lô C "đọc": Contents ở Read dưới 900px (mở Outline của Inspector, đóng sau khi chọn mục, giữ chỗ đọc), scrollspy (Inspector, rail của Zen Read, chạm đáy),
 * và hai đường hash chưa có test: `pendingHash` (mở URL kèm #anchor) và `wlHash` (wikilink trong vault) đều đi qua `rd.jump` (nháy + kéo về neo bị dừng).
 */
const PROSE = 'Paragraph of prose that wraps a little across the column width. '.repeat(14);
const DOC = '# Title\n\n' + Array.from({ length: 14 }, (_, i) => `## Section ${i}\n\n${PROSE}\n\n${PROSE}`).join('\n\n') + '\n\n## Last\n\nShort ending.\n';
const out = (p: Page) => p.locator('.pv-out');
const ta = (p: Page) => p.locator('.ed-ta');

const open = async (page: Page, w: number, md = DOC, h = 900) => {
  await page.setViewportSize({ width: w, height: h });
  await page.addInitScript(() => { try { localStorage.setItem('mdprev-md-zen', JSON.stringify({ hinted: true })); localStorage.setItem('mdprev-welcomed', '1'); } catch { /* bỏ qua */ } });
  await page.goto('/app/');
  await expect(ta(page)).toBeVisible();
  await ta(page).fill(md);
  await expect(page.locator('.pv-modetag')).toHaveText('READY');
  if (w <= 640) await page.getByRole('group', { name: 'Markdown keys' }).getByRole('button', { name: 'Read', exact: true }).click();
  else await viewTab(page, 'Read').click();
  await out(page).click({ position: { x: 4, y: w <= 640 ? 60 : 4 } }); // ý định của người dùng: dừng việc giữ chỗ (kéo về dòng con trỏ ở cuối bài) trước khi cuộn bằng code
  await out(page).evaluate((o) => { o.scrollTop = 0; });
};
/** Toạ độ đỉnh của heading `text` so với đỉnh khung cuộn của bản xem (null nếu không có). */
const headTop = (page: Page, text: string) => page.evaluate((t) => {
  const o = document.querySelector('.pv-out') as HTMLElement;
  const h = [...document.querySelectorAll('.pv-out .md-doc h2')].find((x) => x.textContent === t) as HTMLElement | undefined;
  return h ? Math.round(h.getBoundingClientRect().top - o.getBoundingClientRect().top) : null;
}, text);
const atTop = async (page: Page, text: string) => { const t = await headTop(page, text); return t !== null && t >= -4 && t < 60; };
const scrollTo = (page: Page, text: string) => page.evaluate((t) => {
  const o = document.querySelector('.pv-out') as HTMLElement;
  const h = [...document.querySelectorAll('.pv-out .md-doc h2')].find((x) => x.textContent === t) as HTMLElement;
  o.scrollTop += h.getBoundingClientRect().top - o.getBoundingClientRect().top - 20;
}, text);
const contents = (p: Page) => (p.viewportSize()?.width ?? 900) <= 640 ? phoneSectionOutline(p) : p.getByRole('button', { name: 'Contents', exact: true });
const cur = (p: Page) => p.locator('.pv-outline [aria-current="true"]');

test.describe('Contents ở Read dưới 900px', () => {
  for (const w of [390, 320]) {
    test(`${w}px: nút Contents 44px không chồng nút khác, thay nút Inspector ở Read; mở → chọn mục: ngăn đóng và bản xem tới heading`, async ({ page }) => {
      await open(page, w, DOC, 740);
      const box = await contents(page).boundingBox();
      expect(box!.width).toBeGreaterThanOrEqual(43.5); expect(box!.height).toBeGreaterThanOrEqual(43.5);
      await expect(page.getByRole('button', { name: 'Inspector', exact: true })).toBeHidden(); // một nút cho ngăn này, hàng không dài thêm
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);
      const over = await page.evaluate(() => {
        const r = [...document.querySelectorAll<HTMLElement>('.pv-compact button, .pv-bar button, .pv-bar input')].filter((b) => b.offsetParent).map((b) => [b.getAttribute('aria-label') ?? b.className, b.getBoundingClientRect()] as const);
        const bad: string[] = [];
        for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) if (r[i]![1].left < r[j]![1].right - 1 && r[j]![1].left < r[i]![1].right - 1 && r[i]![1].top < r[j]![1].bottom - 1 && r[j]![1].top < r[i]![1].bottom - 1) bad.push(`${r[i]![0]} × ${r[j]![0]}`);
        return bad;
      });
      expect(over).toEqual([]);
      await scrollTo(page, 'Section 7');
      const before = await out(page).evaluate((o) => o.scrollTop);
      await contents(page).focus(); // S2: focus bàn phím hiện lại chrome sau cuộn xuống
      await contents(page).click();
      await expect(contents(page)).toBeHidden();
      const nav = page.getByRole('navigation', { name: 'Outline' });
      await expect(nav).toBeVisible();
      await expect(nav.locator('[aria-current="true"]')).toContainText('Section 7'); // scrollspy theo chỗ đang đọc
      expect(Math.abs((await out(page).evaluate((o) => o.scrollTop)) - before)).toBeLessThan(4); // mở ngăn không làm trượt chỗ đọc
      await nav.getByRole('button', { name: /Section 3$/ }).click();
      await expect(nav).toHaveCount(0); // ngăn phủ lên bản xem nên đóng để thấy chỗ vừa nhảy tới
      await expect(contents(page)).toBeVisible();
      const heading = page.locator('.pv-out .md-doc h2', { hasText: 'Section 3' });
      await expect(heading).toHaveAttribute('data-flash', ''); // đi qua rd.jump: nháy heading đích (ngay lúc nhảy, trước khi cuộn mượt xong)
      await expect.poll(() => atTop(page, 'Section 3'), { timeout: 8000 }).toBe(true); // cuộn mượt: chờ tới khi heading dừng ở đỉnh
      await expect(heading).toBeFocused();
      await expect(page.locator('.pv')).toHaveAttribute('data-sview', 'pv');
      await contents(page).click(); // mở lại rồi đóng bằng control trong modal
      await expect(nav).toBeVisible();
      await page.getByRole('button', { name: 'Close Inspector' }).click();
      await expect(nav).toHaveCount(0);
      await expect(contents(page)).toBeFocused();
      for (const dismiss of [() => page.keyboard.press('Escape'), () => page.goBack()]) {
        await contents(page).click();
        await expect(nav).toBeVisible();
        await dismiss();
        await expect(nav).toHaveCount(0);
        await expect(contents(page)).toBeFocused();
      }
    });
  }

  test('800px: Contents và Inspector cùng hiện; 1280px: Contents ẩn (Inspector đã docked); Edit không có Contents', async ({ page }) => {
    await open(page, 800);
    await expect(contents(page)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Inspector', exact: true })).toBeVisible();
    await viewTab(page, 'Edit').click();
    await expect(contents(page)).toHaveCount(0);
    await viewTab(page, 'Read').click();
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(contents(page)).toBeHidden();
  });
});

test.describe('scrollspy', () => {
  test('Inspector, tab Outline: mục hiện tại theo cuộn; chạm đáy thì là mục cuối dù nó ngắn; về đầu bài thì không mục nào', async ({ page }) => {
    await open(page, 1280);
    await openInspector(page, 'Outline');
    await expect(cur(page)).toHaveCount(0); // đầu bài: chưa heading nào lên tới đỉnh
    await scrollTo(page, 'Section 5');
    await expect(cur(page)).toContainText('Section 5');
    await scrollTo(page, 'Section 11');
    await expect(cur(page)).toContainText('Section 11');
    await out(page).evaluate((o) => { o.scrollTop = o.scrollHeight; });
    await expect(cur(page)).toContainText('Last'); // "Last" chỉ có một dòng nên không bao giờ lên tới đỉnh, nhưng là mục đang đọc ở đáy
    await out(page).evaluate((o) => { o.scrollTop = 0; });
    await expect(cur(page)).toHaveCount(0);
  });

  test('Zen Read: tick của rail đổi theo cuộn', async ({ page }) => {
    await open(page, 1280);
    await page.keyboard.press('f');
    await expect(page.locator('.pv[data-zread]')).toBeAttached();
    const tick = () => page.locator('.zc-tick.cur').evaluateAll((l) => l.length);
    await scrollTo(page, 'Section 9');
    await expect.poll(tick).toBe(1);
    const idx = () => page.locator('.zc-tick').evaluateAll((l) => l.findIndex((e) => e.classList.contains('cur')));
    await expect.poll(idx).toBe(10); // Title (0) rồi Section 0..: Section 9 là tick thứ 10
    await scrollTo(page, 'Section 2');
    await expect.poll(idx).toBe(3);
  });
});

test.describe('hash đi qua rd.jump', () => {
  const BASE = 'https://raw.githubusercontent.com/example/docs/main/guide/index.md';
  const LONG = '# Python Guide\n\n' + Array.from({ length: 12 }, (_, i) => `## Chapter ${i}\n\n${PROSE}\n\n${PROSE}`).join('\n\n') + '\n\n## Setup\n\nInstall it.\n\n' + `${PROSE}\n\n${PROSE}\n\n${PROSE}\n`;

  test('pendingHash: mở tài liệu qua link .md#anchor ở Read → cuộn tới heading đích rồi nháy', async ({ page }) => {
    await page.route('https://raw.githubusercontent.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/plain', headers: { 'access-control-allow-origin': '*' }, body: r.request().url().endsWith('python.md') ? LONG : '# Index\n\n[Python setup](./reference/python.md#setup)\n' }));
    await page.addInitScript(([b]) => { try { localStorage.setItem('mdprev-md', '# Index\n\n[Python setup](./reference/python.md#setup)\n'); localStorage.setItem('mdprev-md-base', b!); localStorage.setItem('mdprev-welcomed', '1'); } catch { /* bỏ qua */ } }, [BASE]);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/app/');
    await expect(page.locator('.md-doc h1').first()).toHaveText('Index');
    await viewTab(page, 'Read').click();
    await page.locator('.md-doc a[data-md*="reference/python.md"]').click();
    await expect(page.locator('.md-doc h1').first()).toHaveText('Python Guide');
    await expect.poll(() => atTop(page, 'Setup'), { timeout: 8000 }).toBe(true);
    expect(await out(page).evaluate((o) => o.scrollTop)).toBeGreaterThan(1000); // thật sự đã cuộn xuống, không chỉ ở đầu bài
    await expect(page.locator('.pv-out .md-doc h2', { hasText: 'Setup' })).toHaveAttribute('data-flash', '');
  });

  test('Open URL vẫn mở tài liệu khi fragment chứa dấu % trần', async ({ page }) => {
    await page.route(BASE, (r) => r.fulfill({ contentType: 'text/plain', headers: { 'access-control-allow-origin': '*' }, body: LONG }));
    await page.goto('/app/');
    await ready(page);
    await page.getByRole('button', { name: 'Open menu' }).click();
    await page.getByRole('button', { name: 'Open URL…' }).click();
    const input = page.getByRole('dialog').getByRole('textbox');
    await input.fill(BASE + '#100%-ready');
    await input.press('Enter');
    await expect(page.locator('.md-doc h1')).toHaveText('Python Guide');
  });

  test('wlHash: wikilink [[Note#Heading]] trong vault ở Read → mở note đích và cuộn tới heading, nháy', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'chọn thư mục bằng setFiles chỉ chắc trên Chromium');
    const dir = mkdtempSync(join(tmpdir(), 'mdprev-wl-'));
    const root = join(dir, 'notes');
    mkdirSync(root, { recursive: true });
    writeFileSync(join(root, 'Start.md'), '# Start\n\nSee [[Other#100%25%20ready]] for details.\n');
    writeFileSync(join(root, 'Other.md'), '# Other\n\n' + Array.from({ length: 10 }, (_, i) => `## Part ${i}\n\n${PROSE}\n\n${PROSE}`).join('\n\n') + '\n\n## 100% ready\n\nThe target.\n\n' + `${PROSE}\n\n${PROSE}\n\n${PROSE}\n`);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript(() => { try { localStorage.setItem('mdprev-welcomed', '1'); } catch { /* bỏ qua */ } });
    await page.goto('/app/');
    await ready(page);
    await page.getByRole('button', { name: 'Open menu' }).click();
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Open folder as vault…' }).click()]);
    await fc.setFiles(root);
    await page.waitForURL(/\/app\/$/);
    await ready(page);
    const panel = page.getByRole('complementary', { name: 'Notes in this vault' });
    await expect(panel.getByRole('button', { name: 'Start.md' })).toBeVisible({ timeout: 15_000 });
    await panel.getByRole('button', { name: 'Start.md' }).click();
    await viewTab(page, 'Read').click();
    await expect(page.locator('.md-doc h1').first()).toHaveText('Start');
    await page.locator('.md-doc a.wl[data-wl="Other.md"]').click({ timeout: 5000 });
    await expect(page.locator('.md-doc h1').first()).toHaveText('Other');
    await expect.poll(() => atTop(page, '100% ready'), { timeout: 8000 }).toBe(true);
    await expect(page.locator('.pv-out .md-doc h2', { hasText: '100% ready' })).toHaveAttribute('data-flash', '');
  });
});
