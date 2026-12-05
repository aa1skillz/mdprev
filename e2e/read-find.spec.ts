import { expect, test, type Page } from '@playwright/test';
import { fileMenu, viewTab } from './helpers';

/**
 * Mục #9: Find ở chế độ chỉ-đọc (islands/ReadFind.tsx, nạp lười). Trước đây ⌘/Ctrl+F ở Read bị chặn mà không hiện gì (cả Find của trình duyệt), ở Zen Read hộp Find
 * của ô soạn hiện trong ô soạn ẩn và phím gõ rơi vào phím tắt trần (`f` thoát Zen). Giờ: tìm trong chữ của bản xem, tô bằng `mdprev-rfind`, nhảy bằng cuộn
 * `.pv-out`, không lấy focus ô soạn, Esc đóng hộp trước (Zen Read: lần Esc kế mới thoát Zen).
 */
const FILL = 'Plain filler text that has nothing to look for. '.repeat(18);
const DOC = '# Find test\n\nThe needle is here at the top.\n\n' + Array.from({ length: 30 }, (_, i) => `## Section ${i}\n\n${FILL}\n\n${i === 12 ? 'Halfway there is a Needle again, with a capital.' : FILL}`).join('\n\n') + '\n\nAnd the last needle sits at the very end.\n';
const ta = (p: Page) => p.locator('.ed-ta');
const out = (p: Page) => p.locator('.pv-out');
const fin = (p: Page) => p.getByRole('textbox', { name: 'Find', exact: true });
const count = (p: Page) => p.locator('.pv-fcount');

const open = async (page: Page, md = DOC, w = 1440, h = 900) => {
  await page.setViewportSize({ width: w, height: h });
  await page.addInitScript(() => { try { localStorage.setItem('mdprev-md-zen', JSON.stringify({ hinted: true })); localStorage.setItem('mdprev-welcomed', '1'); } catch { /* bỏ qua */ } });
  await page.goto('/app/');
  await expect(ta(page)).toBeVisible();
  await ta(page).fill(md);
  await expect(page.locator('.pv-modetag')).toHaveText('READY');
};
const hl = (page: Page) => page.evaluate(() => {
  const reg = (CSS as unknown as { highlights: Map<string, Set<Range>> }).highlights, o: Record<string, string[]> = {};
  for (const [k, h] of reg) o[k] = [...h].map((r) => r.toString());
  return o;
});
/** Chỗ của kết quả đang chọn (mdprev-rfind-cur) so với khung cuộn của bản xem. */
const curPos = (page: Page) => page.evaluate(() => {
  const r = [...((CSS as unknown as { highlights: Map<string, Set<Range>> }).highlights.get('mdprev-rfind-cur') ?? [])][0];
  const o = document.querySelector('.pv-out')!.getBoundingClientRect();
  if (!r) return null;
  const b = r.getBoundingClientRect();
  return { text: r.toString(), top: Math.round(b.top - o.top), bottom: Math.round(b.bottom - o.top), h: Math.round(o.height) };
});
const inView = async (page: Page) => { const p = await curPos(page); return !!p && p.top >= 0 && p.bottom <= p.h; };

test.describe('Find ở Read', () => {
  test('⌘/Ctrl+F: hộp Find của bản xem (không có Replace), focus vào ô Find chứ không vào ô soạn; đếm, tô, Enter/Shift+Enter/F3 nhảy, Esc đóng trả focus cho bản xem', { tag: '@serial' }, async ({ page }) => {
    await open(page);
    await viewTab(page, 'Read').click();
    await out(page).click({ position: { x: 4, y: 4 } });
    const text = await ta(page).inputValue();
    await page.keyboard.press('Control+f');
    const box = page.getByRole('search', { name: 'Find and replace' });
    await expect(box).toBeVisible();
    await expect(fin(page)).toBeFocused();
    await expect(page.getByRole('textbox', { name: 'Replace with' })).toHaveCount(0); // chỉ đọc: không thay thế
    await page.keyboard.type('needle');
    await expect(count(page)).toHaveText('1/3'); // không phân biệt hoa thường: đầu bài, "Needle" giữa bài, cuối bài
    await expect.poll(async () => (await hl(page))['mdprev-rfind']?.length).toBe(2); // các kết quả còn lại; kết quả hiện tại có tên riêng
    await expect.poll(async () => (await hl(page))['mdprev-rfind-cur']).toEqual(['needle']);
    expect((await hl(page))['mdprev-find']).toBeUndefined(); // không đụng Find của ô soạn
    await page.keyboard.press('Enter');
    await expect(count(page)).toHaveText('2/3');
    await expect.poll(async () => (await curPos(page))?.text).toBe('Needle'); // kết quả hiện tại là "Needle" giữa bài
    await expect.poll(() => inView(page)).toBe(true); // và đã nhảy tới đó
    expect(await out(page).evaluate((o) => o.scrollTop)).toBeGreaterThan(1000);
    await page.keyboard.press('Shift+Enter');
    await expect(count(page)).toHaveText('1/3');
    await expect.poll(() => out(page).evaluate((o) => o.scrollTop)).toBeLessThan(200);
    await page.keyboard.press('F3');
    await expect(count(page)).toHaveText('2/3');
    await page.keyboard.press('Shift+F3');
    await expect(count(page)).toHaveText('1/3');
    await page.locator('button[title="Match case"]').click();
    await expect(count(page)).toHaveText('1/2'); // phân biệt hoa thường: "Needle" không còn
    await page.locator('button[title="Match case"]').click();
    await page.keyboard.press('Escape');
    await expect(box).toHaveCount(0);
    await expect(out(page)).toBeFocused(); // trả focus cho bản xem, không phải ô soạn
    expect(await ta(page).evaluate((e) => document.activeElement === e)).toBe(false);
    expect(await hl(page)).not.toHaveProperty('mdprev-rfind');
    expect(await ta(page).inputValue()).toBe(text); // văn bản không đổi
    await expect(viewTab(page, 'Read')).toHaveAttribute('aria-pressed', 'true'); // vẫn ở Read
  });

  test('ngay sau khi vào Read (đang giữ chỗ về dòng con trỏ ở cuối bài): tìm kết quả ở đầu bài thì ở lại đó, không bị kéo về neo', { tag: '@serial' }, async ({ page }) => {
    await open(page);
    await viewTab(page, 'Read').click(); // con trỏ ở cuối bài sau fill: bản xem đang được giữ ở đó
    await page.keyboard.press('Control+f');
    await expect(fin(page)).toBeFocused();
    await page.keyboard.type('top');
    await expect(count(page)).toHaveText(/^1\/\d+$/);
    await expect.poll(() => inView(page)).toBe(true);
    await page.waitForTimeout(1800); // quá cửa sổ 0,7 s của holdAnchor
    expect(await inView(page)).toBe(true);
    expect(await out(page).evaluate((o) => o.scrollTop)).toBeLessThan(400);
  });

  test('có chữ bôi đen trong bản xem thì điền sẵn; cùng lúc với highlight ghi chú: hai bên không xoá nhau', async ({ page }) => {
    await open(page);
    await viewTab(page, 'Read').click();
    const pick = (phrase: string) => page.evaluate((q) => {
      const w = document.createTreeWalker(document.querySelector('.pv-out .md-doc')!, NodeFilter.SHOW_TEXT);
      for (let t = w.nextNode() as Text | null; t; t = w.nextNode() as Text | null) {
        const i = t.data.indexOf(q);
        if (i >= 0) { t.parentElement!.scrollIntoView({ block: 'center' }); const r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + q.length); const s = getSelection()!; s.removeAllRanges(); s.addRange(r); return true; }
      }
      return false;
    }, phrase);
    const bar = page.getByRole('toolbar', { name: 'Highlight selection' });
    await expect(async () => { expect(await pick('Plain filler text')).toBe(true); await expect(bar).toBeVisible({ timeout: 1500 }); }).toPass({ timeout: 10_000 }); // module ghi chú nạp lười ở lần chọn đầu: chọn lại tới khi thanh nổi hiện
    await bar.getByRole('button', { name: 'Highlight: yellow' }).click();
    await expect.poll(async () => (await hl(page))['mdprev-note-1']).toEqual(['Plain filler text']);
    expect(await pick('Halfway there')).toBe(true); // bôi đen (chưa highlight): Find điền sẵn
    await page.keyboard.press('Control+f');
    await expect(fin(page)).toHaveValue('Halfway there');
    await expect(count(page)).toHaveText('1/1');
    expect((await hl(page))['mdprev-note-1']).toEqual(['Plain filler text']);
    await expect.poll(async () => (await hl(page))['mdprev-rfind-cur']).toEqual(['Halfway there']);
    await page.keyboard.press('Escape');
    expect((await hl(page))['mdprev-note-1']).toEqual(['Plain filler text']); // đóng Find không xoá highlight ghi chú
  });

  test('rời Read (sang Edit) thì hộp Find của bản xem tự đóng; ở Edit ⌘/Ctrl+F vẫn là Find của ô soạn có Replace', async ({ page }) => {
    await open(page);
    await viewTab(page, 'Read').click();
    await page.keyboard.press('Control+f');
    await expect(fin(page)).toBeFocused();
    await page.keyboard.type('needle');
    await expect(count(page)).toHaveText('1/3');
    await viewTab(page, 'Edit').click();
    await expect(page.locator('.pv-rf')).toHaveCount(0);
    expect(await hl(page)).not.toHaveProperty('mdprev-rfind');
    await ta(page).focus();
    await page.keyboard.press('Control+f');
    await expect(page.getByRole('textbox', { name: 'Replace with' })).toBeVisible();
    await expect(fin(page)).toBeFocused();
  });

  test('đổi tab đóng Find, mở lại tính kết quả và highlight cho tài liệu mới', async ({ page }) => {
    const closed = '<details>\n<summary>More</summary>\n\nHidden needle.\n\n</details>';
    await open(page, closed.replace('<details>', '<details open>'));
    await ta(page).press('Alt+n');
    await expect(ta(page)).toHaveValue('');
    await ta(page).fill(closed);
    await expect(out(page).locator('details')).toHaveJSProperty('open', false);
    await viewTab(page, 'Read').click();
    await page.keyboard.press('Alt+1');
    await viewTab(page, 'Read').click();
    const details = out(page).locator('details');
    await expect(details).toHaveJSProperty('open', true);
    await page.keyboard.press('Control+f');
    await fin(page).fill('needle');
    await expect(count(page)).toHaveText('1/1');
    await expect.poll(async () => (await hl(page))['mdprev-rfind-cur']).toEqual(['needle']);
    await page.keyboard.press('Alt+2');
    await expect(details).toHaveJSProperty('open', false);
    await expect(fin(page)).toHaveCount(0);
    await expect.poll(async () => (await hl(page))['mdprev-rfind-cur']).toBeUndefined();
    await out(page).focus();
    await page.keyboard.press('Control+f');
    await expect(fin(page)).toHaveValue('');
    await fin(page).fill('needle');
    await expect(count(page)).toHaveText('no results');
    await expect.poll(async () => (await hl(page))['mdprev-rfind-cur']).toBeUndefined();
  });
});

test.describe('Find ở Zen Read', () => {
  test('hộp Find nổi giữa trên, gõ `f` trong ô Find không thoát Zen; Esc đóng hộp trước, lần Esc kế mới thoát Zen', async ({ page }) => {
    await open(page);
    await viewTab(page, 'Read').click();
    await out(page).click({ position: { x: 4, y: 4 } });
    await page.keyboard.press('f');
    await expect(page.locator('.pv[data-zread]')).toBeAttached();
    const text = await ta(page).inputValue();
    await page.keyboard.press('Control+f');
    await expect(fin(page)).toBeFocused();
    await page.keyboard.type('find f needle'); // chứa 'f', 'n', 'h', 'o': phím trần của Zen không được chạy
    await expect(page.locator('.pv[data-zen]')).toBeAttached();
    await page.keyboard.press('Enter');
    await expect(count(page)).toHaveText('no results');
    await fin(page).fill('needle');
    await expect(count(page)).toHaveText('1/3');
    await page.keyboard.press('Enter');
    await expect(count(page)).toHaveText('2/3');
    await expect.poll(() => inView(page)).toBe(true);
    const bb = await page.getByRole('search', { name: 'Find and replace' }).boundingBox();
    expect(bb!.y).toBeLessThan(80); expect(bb!.y).toBeGreaterThanOrEqual(0); // nổi ở trên, trong màn hình
    await page.keyboard.press('Escape');
    await expect(page.locator('.pv-rf')).toHaveCount(0);
    await expect(page.locator('.pv[data-zen]')).toBeAttached(); // Esc đầu chỉ đóng hộp Find
    await expect(out(page)).toBeFocused();
    expect(await ta(page).inputValue()).toBe(text);
    await page.keyboard.press('Escape');
    await expect(page.locator('.pv[data-zen]')).toHaveCount(0);
  });
});

test.describe('Esc khi focus ở bản xem', () => {
  test('Zen Read: Esc đóng hộp Find trước (focus đã về bản xem), Esc kế mới thoát Zen; Read: Esc đóng hộp Find', async ({ page }) => {
    await open(page);
    await viewTab(page, 'Read').click();
    await out(page).click({ position: { x: 4, y: 4 } });
    await page.keyboard.press('Control+f');
    await expect(fin(page)).toBeFocused();
    await page.keyboard.type('needle');
    await out(page).click(); // giữa bản xem (rail của Zen nằm bên trái) // focus về bản xem, hộp Find vẫn mở
    await expect(fin(page)).not.toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('.pv-rf')).toHaveCount(0);
    await expect(viewTab(page, 'Read')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('f');
    await expect(page.locator('.pv[data-zread]')).toBeAttached();
    await page.keyboard.press('Control+f');
    await expect(fin(page)).toBeFocused();
    await page.keyboard.type('needle');
    await out(page).click(); // giữa bản xem (rail của Zen nằm bên trái)
    await page.keyboard.press('Escape');
    await expect(page.locator('.pv-rf')).toHaveCount(0);
    await expect(page.locator('.pv[data-zen]')).toBeAttached(); // Esc đầu chỉ đóng hộp Find
    await page.keyboard.press('Escape');
    await expect(page.locator('.pv[data-zen]')).toHaveCount(0);
  });
});

test.describe('Find ở Read trên điện thoại', () => {
  test('390px: menu File có Find ở Read; hộp Find nằm gọn trong màn hình', async ({ page }) => {
    await open(page, DOC, 390, 740);
    await page.getByRole('group', { name: 'Markdown keys' }).getByRole('button', { name: 'Read', exact: true }).click();
    await fileMenu(page).click();
    await page.getByRole('button', { name: 'Find', exact: true }).click();
    const box = page.getByRole('search', { name: 'Find and replace' });
    await expect(box).toBeVisible();
    await expect(fin(page)).toBeFocused();
    const r = (await box.boundingBox())!;
    expect(r.x).toBeGreaterThanOrEqual(0); expect(r.x + r.width).toBeLessThanOrEqual(390);
    expect(r.y).toBeGreaterThanOrEqual(48);
    await page.keyboard.type('needle');
    await expect(count(page)).toHaveText('1/3');
    await page.getByRole('button', { name: /Next match/ }).click();
    await expect(count(page)).toHaveText('2/3');
    await expect.poll(() => inView(page)).toBe(true);
  });
});
