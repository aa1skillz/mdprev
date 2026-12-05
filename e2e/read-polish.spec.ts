import { expect, test, type Page } from '@playwright/test';
import { openView, ready, viewTab } from './helpers';

/**
 * Lô B "đọc": Preview size (View options, phím +/−/=, Zen Read theo Size của Zen), lightbox ảnh ở Read và Zen Read,
 * theme Sepia của bản xem khi app tối, cột đọc theo ch.
 */
const SECTIONS = Array.from({ length: 90 }, (_, i) => `## Section ${i}\n\n${`Paragraph ${i} line of prose that wraps a little across the column width. `.repeat(6)}\n\nSecond paragraph of section ${i}. ${'More words follow here. '.repeat(10)}`).join('\n\n');
const IMGS = '\n\n![first picture](/og.png)\n\nBetween the pictures there is some text.\n\n![second picture](/og-features.png)\n\nMore text.\n\n[![linked picture](/og-share-password.png)](https://example.com/)\n\n![broken picture](/missing-404.png)\n\nThe end.\n';
const SHORT = '# Pictures\n\n' + 'Intro paragraph of the document. '.repeat(8) + IMGS;
const ta = (p: Page) => p.locator('.ed-ta');
const out = (p: Page) => p.locator('.pv-out');
const docFs = (p: Page) => p.locator('.pv-out .md-doc').evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
const docW = (p: Page) => p.locator('.pv-out .md-doc').evaluate((e) => e.getBoundingClientRect().width);
const ps = (p: Page) => p.evaluate(() => document.querySelector('.pv')?.getAttribute('data-ps') ?? 'm');
const lsPs = (p: Page) => p.evaluate(() => localStorage.getItem('mdprev-md-psize'));
const lsZen = (p: Page) => p.evaluate(() => JSON.parse(localStorage.getItem('mdprev-md-zen') ?? '{}') as { size?: string });

const open = async (page: Page, md: string, init: Record<string, string> = {}, w = 1440) => {
  await page.setViewportSize({ width: w, height: 900 });
  await page.addInitScript((o: Record<string, string>) => { try { localStorage.setItem('mdprev-md-zen', JSON.stringify({ hinted: true })); localStorage.setItem('mdprev-welcomed', '1'); for (const [k, v] of Object.entries(o)) localStorage.setItem(k, v); } catch { /* bỏ qua */ } }, init);
  await page.goto('/app/');
  await expect(ta(page)).toBeVisible();
  await ta(page).fill(md);
  await expect(page.locator('.pv-modetag')).toHaveText('READY');
};
const headTop = (page: Page, n: number) => page.evaluate((k) => {
  const o = document.querySelector('.pv-out') as HTMLElement;
  const h = [...document.querySelectorAll('.pv-out .md-doc h2')].find((x) => x.textContent === `Section ${k}`) as HTMLElement | undefined;
  return h ? h.getBoundingClientRect().top - o.getBoundingClientRect().top : null;
}, n);

test.describe('Preview size', () => {
  test('View options: Small / Default / Large đổi cỡ chữ và nhịp dòng ở cả ba kiểu, còn sau khi tải lại', async ({ page }) => {
    await open(page, SHORT);
    await viewTab(page, 'Read').click();
    for (const style of ['Default', 'Paper', 'Compact']) {
      await openView(page);
      await page.getByRole('group', { name: 'Style' }).getByRole('button', { name: style, exact: true }).click();
      const sizes: number[] = [], leads: number[] = [];
      for (const label of ['Small', 'Default', 'Large']) {
        await openView(page);
        const row = page.getByRole('group', { name: 'Preview size' });
        await row.getByRole('button', { name: label, exact: true }).click();
        await expect(page.locator('.pv-out .md-doc')).toBeVisible();
        sizes.push(await docFs(page));
        leads.push(await page.locator('.pv-out .md-doc p').first().evaluate((e) => parseFloat(getComputedStyle(e).lineHeight) / parseFloat(getComputedStyle(e).fontSize)));
      }
      expect(sizes[0]!, style).toBeLessThan(sizes[1]!); expect(sizes[1]!, style).toBeLessThan(sizes[2]!);
      expect(sizes[2]! / sizes[1]!, style).toBeCloseTo(1.15, 2); expect(sizes[0]! / sizes[1]!, style).toBeCloseTo(0.9, 2);
      expect(leads[0]!, style).toBeGreaterThan(leads[1]!); expect(leads[2]!, style).toBeLessThan(leads[1]!); // chữ to dòng thưa ít hơn
    }
    await openView(page);
    await page.getByRole('group', { name: 'Preview size' }).getByRole('button', { name: 'Large', exact: true }).click();
    expect(await lsPs(page)).toBe('l');
    await page.reload();
    await ready(page);
    await expect.poll(() => ps(page)).toBe('l');
    await openView(page);
    await expect(page.getByRole('group', { name: 'Preview size' }).getByRole('button', { name: 'Large', exact: true })).toHaveAttribute('aria-pressed', 'true');
  });

  test('đổi cỡ giữ chỗ đang đọc (neo theo dòng nguồn, không nhảy theo chiều cao mới)', async ({ page }) => {
    await open(page, SECTIONS);
    await viewTab(page, 'Read').click();
    await page.evaluate(() => { const o = document.querySelector('.pv-out') as HTMLElement; const h = [...document.querySelectorAll('.pv-out .md-doc h2')].find((x) => x.textContent === 'Section 40') as HTMLElement; o.scrollTop = h.getBoundingClientRect().top - o.getBoundingClientRect().top + o.scrollTop - 16; });
    await page.waitForTimeout(400);
    const before = (await headTop(page, 40))!;
    expect(Math.abs(before - 16)).toBeLessThan(6);
    const h0 = await out(page).evaluate((o) => o.scrollHeight);
    await page.keyboard.press('+'); // M → L
    await expect.poll(() => ps(page)).toBe('l');
    expect(await out(page).evaluate((o) => o.scrollHeight)).toBeGreaterThan(h0 * 1.1); // layout đã dịch rõ rệt…
    await expect.poll(() => headTop(page, 40)).toBeGreaterThan(before - 24); // …mà Section 40 vẫn ở đỉnh khung
    await expect.poll(() => headTop(page, 40)).toBeLessThan(before + 24);
    await page.keyboard.press('-'); await page.keyboard.press('-'); // L → M → S
    await expect.poll(() => ps(page)).toBe('s');
    await expect.poll(() => headTop(page, 40)).toBeGreaterThan(before - 24);
    await expect.poll(() => headTop(page, 40)).toBeLessThan(before + 24);
  });

  test('phím trần + = − đổi cỡ ở Read; ⌘/Ctrl +/−, ô nhập và Edit không bị chiếm', async ({ page }) => {
    await open(page, SHORT);
    await viewTab(page, 'Read').click();
    await page.keyboard.press('=');
    await expect.poll(() => ps(page)).toBe('l');
    await page.keyboard.press('+'); // đã ở bậc lớn nhất
    await expect.poll(() => ps(page)).toBe('l');
    await page.keyboard.press('-');
    await expect.poll(() => ps(page)).toBe('m');
    await page.keyboard.press('Control+-'); await page.keyboard.press('Control+='); await page.keyboard.press('Meta+-'); await page.keyboard.press('Alt+=');
    await page.waitForTimeout(150);
    expect(await ps(page)).toBe('m'); // zoom của trình duyệt: không đổi cỡ của app
    await viewTab(page, 'Edit').click();
    await ta(page).focus();
    await page.keyboard.press('Control+End');
    await page.keyboard.press('+'); await page.keyboard.press('-'); await page.keyboard.press('=');
    expect(await ta(page).inputValue()).toMatch(/\+-=$/); // gõ vào ô soạn: ký tự vào văn bản
    expect(await ps(page)).toBe('m');
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('+'); // Edit, focus ngoài ô nhập: không phải bề mặt đang đọc
    await page.waitForTimeout(150);
    expect(await ps(page)).toBe('m');
  });

  test('Zen Read: + − đổi Size của Zen (mỗi bậc một cỡ khác nhau, kể cả theme mặc định), không đổi Preview size', async ({ page }) => {
    await open(page, SHORT);
    await viewTab(page, 'Read').click();
    await page.keyboard.press('f');
    await expect(page.locator('.pv[data-zread]')).toBeAttached();
    const sizes: number[] = [];
    sizes.push(await docFs(page)); // M
    await page.keyboard.press('+'); await expect.poll(async () => (await lsZen(page)).size).toBe('l'); sizes.push(await docFs(page));
    await page.keyboard.press('-'); await page.keyboard.press('-'); await expect.poll(async () => (await lsZen(page)).size).toBe('s'); sizes.push(await docFs(page));
    expect(sizes).toEqual([19, 21, 17]);
    expect(await lsPs(page)).toBeNull();
    expect(await ps(page)).toBe('m');
    await page.keyboard.press('Escape');
    await expect(page.locator('.pv[data-zen]')).toHaveCount(0);
    await expect.poll(() => docFs(page)).toBe(18); // thoát Zen: cỡ của theme (Preview size M), không dính Size của Zen
  });

  test('Zen Read giữ chỗ đang đọc khi đổi Size', async ({ page }) => {
    await open(page, SECTIONS);
    await viewTab(page, 'Read').click();
    await page.keyboard.press('f');
    await expect(page.locator('.pv[data-zread]')).toBeAttached();
    await page.waitForTimeout(1400); // việc giữ chỗ lúc vào Zen (≤ ~0,7 s yên) chạy xong rồi mới tự cuộn: nếu không nó kéo cuộn của test về đầu
    await page.evaluate(() => { const o = document.querySelector('.pv-out') as HTMLElement; const h = [...document.querySelectorAll('.pv-out .md-doc h2')].find((x) => x.textContent === 'Section 30') as HTMLElement; o.scrollTop = h.getBoundingClientRect().top - o.getBoundingClientRect().top + o.scrollTop - 16; });
    await page.waitForTimeout(400);
    const before = (await headTop(page, 30))!;
    await page.keyboard.press('+');
    await expect.poll(async () => (await lsZen(page)).size).toBe('l');
    await expect.poll(() => headTop(page, 30)).toBeGreaterThan(before - 24);
    await expect.poll(() => headTop(page, 30)).toBeLessThan(before + 24);
  });

  test('giữ chỗ đọc cả khi đổi cỡ bằng menu View (Read) và bằng lệnh Palette Zen size (Zen Read), không chỉ bằng phím', async ({ page }) => {
    await open(page, SECTIONS);
    await viewTab(page, 'Read').click();
    const goTo = (n: number) => page.evaluate((k) => { const o = document.querySelector('.pv-out') as HTMLElement; const h = [...document.querySelectorAll('.pv-out .md-doc h2')].find((x) => x.textContent === `Section ${k}`) as HTMLElement; o.scrollTop = h.getBoundingClientRect().top - o.getBoundingClientRect().top + o.scrollTop - 16; }, n);
    await goTo(50);
    await page.waitForTimeout(400);
    const b1 = (await headTop(page, 50))!;
    await openView(page);
    await page.getByRole('group', { name: 'Preview size' }).getByRole('button', { name: 'Large', exact: true }).click();
    await expect.poll(() => ps(page)).toBe('l');
    await expect.poll(() => headTop(page, 50)).toBeGreaterThan(b1 - 24);
    await expect.poll(() => headTop(page, 50)).toBeLessThan(b1 + 24);
    await page.keyboard.press('f');
    await expect(page.locator('.pv[data-zread]')).toBeAttached();
    await page.waitForTimeout(1400);
    await goTo(60);
    await page.waitForTimeout(400);
    const b2 = (await headTop(page, 60))!;
    await page.keyboard.press('Control+/');
    await page.getByRole('textbox', { name: 'Command palette' }).fill('zen size l');
    await page.locator('.pal-row, [role=option]').filter({ hasText: /Zen size, l/ }).first().click();
    await expect.poll(async () => (await lsZen(page)).size).toBe('l');
    await expect.poll(() => headTop(page, 60)).toBeGreaterThan(b2 - 24);
    await expect.poll(() => headTop(page, 60)).toBeLessThan(b2 + 24);
  });

  test('Palette: Larger / Smaller preview text; bảng phím ? có dòng cỡ chữ', async ({ page }) => {
    await open(page, SHORT);
    await viewTab(page, 'Read').click();
    for (const [q, name, want] of [['larger preview', /Larger preview text/, 'l'], ['smaller preview', /Smaller preview text/, 'm']] as const) {
      await page.keyboard.press('Control+/');
      await page.getByRole('textbox', { name: 'Command palette' }).fill(q);
      await page.locator('.pal-row, [role=option]').filter({ hasText: name }).first().click();
      await expect.poll(() => ps(page)).toBe(want);
    }
    await page.keyboard.press('?');
    await expect(page.getByRole('dialog')).toContainText('larger, smaller text');
  });

  test('xuất HTML không mang Preview size (luôn cỡ gốc)', async ({ page }) => {
    await open(page, SHORT);
    await viewTab(page, 'Read').click();
    await page.keyboard.press('+');
    await expect.poll(() => ps(page)).toBe('l');
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'HTML (.html)' }).click()]);
    const html = (await (await dl.createReadStream()).toArray()).join('');
    expect(html).toContain('--rs:1;--rl:1');
    expect(html).not.toContain('--rs:1.15');
  });
});

test.describe('cột đọc (ch)', () => {
  test('Paper ≈ 62ch, Default ≈ 64ch (≈73 và ≈74 ký tự/dòng với Newsreader); đổi cỡ thì bề rộng cột đổi theo tỉ lệ (độ dài dòng không đổi); Wide thoát giới hạn', async ({ page }) => {
    await open(page, SECTIONS);
    await viewTab(page, 'Read').click();
    const ch = () => page.locator('.pv-out .md-doc').evaluate((e) => { const s = document.createElement('span'); s.style.cssText = 'position:absolute;visibility:hidden;width:100ch'; e.append(s); const w = s.getBoundingClientRect().width / 100; s.remove(); return w; });
    const inCh = async () => (await docW(page)) / (await ch());
    await expect.poll(inCh).toBeGreaterThan(61.5); expect(await inCh()).toBeLessThan(62.5); // Paper (kiểu mặc định)
    const w1 = await docW(page);
    await page.keyboard.press('+');
    await expect.poll(() => docW(page)).toBeGreaterThan(w1 * 1.1);
    expect(await inCh()).toBeCloseTo(62, 0);
    await page.keyboard.press('-');
    await openView(page);
    await page.getByRole('group', { name: 'Style' }).getByRole('button', { name: 'Default', exact: true }).click();
    await expect.poll(inCh).toBeGreaterThan(63.5); expect(await inCh()).toBeLessThan(64.5);
    await openView(page);
    await page.getByRole('group', { name: 'Style' }).getByRole('button', { name: 'Compact', exact: true }).click();
    await expect.poll(inCh).toBeGreaterThan(95.5);
    await openView(page);
    await page.getByRole('group', { name: 'Width' }).getByRole('button', { name: 'Wide', exact: true }).click();
    await expect.poll(inCh).toBeGreaterThan(110);
  });

  test('độ dài dòng thật (Range, theme Newsprint mặc định): Paper và Default đều 66–76 ký tự/dòng', async ({ page }) => {
    await open(page, '# Title\n\n' + Array.from({ length: 12 }, (_, i) => `Paragraph ${i}. ` + 'Reading speed drops when lines run too long, a fact known long before screens, and it still holds for every typeface. '.repeat(3)).join('\n\n'));
    await viewTab(page, 'Read').click();
    await page.evaluate(() => document.fonts.ready);
    const cpl = () => page.locator('.pv-out .md-doc').evaluate((doc) => {
      const per: number[] = [];
      for (const p of [...doc.querySelectorAll('p')]) {
        const tn = p.firstChild; if (!tn || tn.nodeType !== 3) continue;
        const t = tn.textContent ?? '', r = document.createRange(); let top: number | null = null, start = 0;
        for (let i = 0; i < t.length; i++) {
          r.setStart(tn, i); r.setEnd(tn, i + 1);
          const rc = r.getClientRects()[0]; if (!rc) continue;
          if (top === null) top = rc.top;
          if (Math.abs(rc.top - top) > 4) { per.push(t.slice(start, i).trim().length); start = i; top = rc.top; } // dòng đầy (bỏ dòng cuối chưa đầy của đoạn)
        }
      }
      return per.reduce((a, n) => a + n, 0) / per.length;
    });
    // WebKit xử lý `text-wrap: pretty` bằng cách rút ngắn cả các dòng trước dòng cuối (đo: 64,6 ký tự/dòng so với 70,4 khi `wrap`; Chromium 73 cả hai), nên cận dưới của WebKit là 62; cận trên 76 và vùng 45–75 của Bringhurst vẫn giữ nguyên cho cả hai
    const lo = test.info().project.name === 'webkit' ? 62 : 66;
    const plain = async () => { // độ rộng cột (phần sản phẩm kiểm soát): ép `text-wrap: wrap` thì mọi engine phải ra 66–76
      await page.evaluate(() => { const s = document.createElement('style'); s.id = 'tw-plain'; s.textContent = '.pv-out .md-doc p { text-wrap: wrap !important; }'; document.head.append(s); });
      await expect.poll(cpl).toBeGreaterThan(66); expect(await cpl()).toBeLessThan(76);
      await page.evaluate(() => document.getElementById('tw-plain')?.remove());
    };
    await expect.poll(cpl).toBeGreaterThan(lo); expect(await cpl()).toBeLessThan(76); // Paper
    await plain();
    await openView(page);
    await page.getByRole('group', { name: 'Style' }).getByRole('button', { name: 'Default', exact: true }).click();
    await expect.poll(async () => (await docW(page)) / 8.99).toBeGreaterThan(63); // đã áp 64ch (ch = 9px ở Newsreader 18px)
    await expect.poll(cpl).toBeGreaterThan(lo); expect(await cpl()).toBeLessThan(76);
    await plain();
  });

  test('cột đọc nằm giữa khung ở Read (không lệch trái khi cột hẹp hơn khung)', async ({ page }) => {
    await open(page, SHORT);
    await viewTab(page, 'Read').click();
    const gap = await out(page).evaluate((o) => { const d = o.querySelector('.md-doc')!.getBoundingClientRect(), r = o.getBoundingClientRect(); return { l: d.left - r.left, r: r.right - d.right }; });
    expect(Math.abs(gap.l - gap.r)).toBeLessThan(20); // thanh cuộn chiếm vài px ở bên phải
  });
});

test.describe('lightbox ảnh', () => {
  const lb = (p: Page) => p.getByRole('dialog', { name: 'Image viewer' });
  const pic = (p: Page, alt: string) => p.locator(`.pv-out .md-doc img[alt="${alt}"]`);
  const openFirst = async (page: Page) => { await pic(page, 'first picture').scrollIntoViewIfNeeded(); await pic(page, 'first picture').click(); await expect(lb(page)).toBeVisible(); };

  test('Read: nhấp ảnh mở lớp phủ (focus vào đó, ảnh contain, nút đóng có nhãn); Esc đóng và trả focus; ←/→ chuyển ảnh', async ({ page }) => {
    await open(page, SHORT);
    await viewTab(page, 'Read').click();
    await openFirst(page);
    await expect(lb(page)).toBeFocused();
    await expect(lb(page).locator('img')).toHaveAttribute('alt', 'first picture');
    expect(await lb(page).locator('img').evaluate((e) => getComputedStyle(e).objectFit)).toBe('contain');
    expect(await lb(page).evaluate((e) => { const r = e.getBoundingClientRect(); return [r.width, r.height]; })).toEqual([1440, 900]);
    await expect(lb(page).getByRole('button', { name: 'Close image' })).toBeVisible();
    await expect(lb(page).locator('.pv-lb-cap')).toHaveText('first picture · 1 / 2'); // ảnh trong liên kết và ảnh hỏng không nằm trong danh sách
    await page.keyboard.press('ArrowRight');
    await expect(lb(page).locator('img')).toHaveAttribute('alt', 'second picture');
    await expect(lb(page).locator('.pv-lb-cap')).toHaveText('second picture · 2 / 2');
    await page.keyboard.press('ArrowRight'); // hết ảnh: đứng yên
    await expect(lb(page).locator('img')).toHaveAttribute('alt', 'second picture');
    await page.keyboard.press('ArrowLeft');
    await expect(lb(page).locator('img')).toHaveAttribute('alt', 'first picture');
    await page.keyboard.press('Escape');
    await expect(lb(page)).toHaveCount(0);
    await expect(out(page)).toBeFocused();
    expect(await page.evaluate(() => document.querySelectorAll('.pv-lb-host').length)).toBe(0);
  });

  test('nút đóng, nút ‹ ›, nhấp nền đóng; Tab giữ focus trong lớp phủ', async ({ page }) => {
    await open(page, SHORT);
    await viewTab(page, 'Read').click();
    await openFirst(page);
    await lb(page).getByRole('button', { name: 'Next image' }).click();
    await expect(lb(page).locator('img')).toHaveAttribute('alt', 'second picture');
    for (let i = 0; i < 5; i++) await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement?.closest('.pv-lb'))).toBe(true);
    for (let i = 0; i < 5; i++) await page.keyboard.press('Shift+Tab');
    expect(await page.evaluate(() => !!document.activeElement?.closest('.pv-lb'))).toBe(true);
    await lb(page).getByRole('button', { name: 'Close image' }).click();
    await expect(lb(page)).toHaveCount(0);
    await openFirst(page);
    await lb(page).click({ position: { x: 80, y: 120 }, force: true }); // nền, ngoài ảnh
    await expect(lb(page)).toHaveCount(0);
  });

  test('ảnh trong liên kết giữ hành vi liên kết; ảnh hỏng không mở; Split và Edit không mở', async ({ page }) => {
    await open(page, SHORT);
    await viewTab(page, 'Read').click();
    await page.evaluate(() => document.querySelector('.pv-out a img')!.closest('a')!.addEventListener('click', (e) => e.preventDefault())); // không rời trang
    await pic(page, 'linked picture').scrollIntoViewIfNeeded();
    await pic(page, 'linked picture').click();
    await page.waitForTimeout(300);
    await expect(lb(page)).toHaveCount(0);
    await expect(page.locator('.pv-out .img-broken')).toBeVisible();
    await page.locator('.pv-out .img-broken').click();
    await page.waitForTimeout(300);
    await expect(lb(page)).toHaveCount(0);
    await viewTab(page, 'Split').click();
    await pic(page, 'first picture').scrollIntoViewIfNeeded();
    await pic(page, 'first picture').click();
    await page.waitForTimeout(300);
    await expect(lb(page)).toHaveCount(0);
  });

  test('Zen Read: Esc đóng lớp phủ trước, lần Esc kế mới thoát Zen', async ({ page }) => {
    await open(page, SHORT);
    await viewTab(page, 'Read').click();
    await page.keyboard.press('f');
    await expect(page.locator('.pv[data-zread]')).toBeAttached();
    await openFirst(page);
    await page.keyboard.press('ArrowRight');
    await expect(lb(page).locator('img')).toHaveAttribute('alt', 'second picture');
    await page.keyboard.press('Escape');
    await expect(lb(page)).toHaveCount(0);
    await expect(page.locator('.pv[data-zen]')).toBeAttached(); // còn ở Zen
    await expect(out(page)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('.pv[data-zen]')).toHaveCount(0);
  });

  test('phím khác khi lớp phủ mở không lọt xuống Zen (f không thoát Zen, + không đổi cỡ)', async ({ page }) => {
    await open(page, SHORT);
    await viewTab(page, 'Read').click();
    await page.keyboard.press('f');
    await expect(page.locator('.pv[data-zread]')).toBeAttached();
    await openFirst(page);
    await page.keyboard.press('f'); await page.keyboard.press('+');
    await page.waitForTimeout(200);
    await expect(page.locator('.pv[data-zen]')).toBeAttached();
    expect((await lsZen(page)).size).not.toBe('l');
  });

  test('nhấp đúp ảnh ở Read (module còn nguội) mở lightbox và ở lại Read, không nhảy sang Edit', async ({ page }) => {
    await open(page, SHORT);
    await viewTab(page, 'Read').click();
    await pic(page, 'first picture').scrollIntoViewIfNeeded();
    await pic(page, 'first picture').dblclick();
    await expect(lb(page)).toBeVisible();
    await expect(viewTab(page, 'Read')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await expect(lb(page)).toHaveCount(0);
    await expect(viewTab(page, 'Read')).toHaveAttribute('aria-pressed', 'true');
  });

  test('phím có Alt/⌘/Ctrl cũng không lọt xuống: Alt+V không đổi Zen sang Write, ⌘/Ctrl+/ không mở Palette sau lớp phủ', async ({ page }) => {
    await open(page, SHORT);
    await viewTab(page, 'Read').click();
    await page.keyboard.press('f');
    await expect(page.locator('.pv[data-zread]')).toBeAttached();
    await openFirst(page);
    await page.keyboard.press('Alt+v'); await page.keyboard.press('Control+/');
    await page.waitForTimeout(250);
    await expect(page.locator('.pv[data-zread]')).toBeAttached();
    await expect(page.getByRole('textbox', { name: 'Command palette' })).toHaveCount(0);
  });

  test('con trỏ zoom-in ở Read cho ảnh thường, không cho ảnh trong liên kết', async ({ page }) => {
    await open(page, SHORT);
    await viewTab(page, 'Read').click();
    expect(await pic(page, 'first picture').evaluate((e) => getComputedStyle(e).cursor)).toBe('zoom-in');
    expect(await pic(page, 'linked picture').evaluate((e) => getComputedStyle(e).cursor)).not.toBe('zoom-in');
  });
});

test.describe('theme Sepia khi app tối', () => {
  test('Sepia (theme tài liệu) chỉ đổi bản xem: nền sepia, chữ đạt AA, app vẫn tối; Zen Read cũng giấy sepia', async ({ page }) => {
    await open(page, SHORT + '\n```js\nconst a = 1;\n```\n', { 'mdprev-theme': 'dark' });
    await viewTab(page, 'Read').click();
    expect(await page.evaluate(() => document.documentElement.dataset['theme'])).toBe('dark');
    await openView(page);
    await page.getByRole('button', { name: /^Theme…/ }).click();
    const dlg = page.getByRole('dialog', { name: 'Document theme' });
    await dlg.getByRole('group', { name: 'Themes' }).getByRole('button', { name: /Sepia/ }).click();
    await dlg.getByRole('button', { name: 'Done' }).click();
    const bg = () => out(page).evaluate((e) => getComputedStyle(e).backgroundColor);
    await expect.poll(bg).toBe('rgb(244, 236, 216)');
    expect(await page.evaluate(() => document.documentElement.dataset['theme'])).toBe('dark'); // app không đổi
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('mdprev-doc-theme') ?? '{}').paper)).toBe('#f4ecd8');
    const ratio = await page.locator('.pv-out .md-doc p').first().evaluate((e) => {
      const lum = (c: string) => { const m = c.match(/[\d.]+/g)!.map(Number) as [number, number, number]; const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
      const a = lum(getComputedStyle(e).color), b = lum('rgb(244, 236, 216)');
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    });
    expect(ratio).toBeGreaterThanOrEqual(7);
    // token suy ra (nền hover của nút Copy) theo màu theme, không theo giao diện app tối: nút Copy khi rê chuột vẫn đọc được trên khối code sepia
    const cb = page.locator('.pv-out .md-doc .cb').first();
    await cb.scrollIntoViewIfNeeded();
    await cb.hover();
    await cb.locator('.cb-copy').hover();
    const lumOf = (c: string) => { const m = c.match(/[\d.]+/g)!.map(Number) as [number, number, number]; const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
    await page.waitForTimeout(400); // chuyển màu của nút
    const hov = await cb.locator('.cb-copy').evaluate((e) => {
      const rgb = (c: string) => { const g = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!; g.fillStyle = '#000'; g.fillStyle = c; g.fillRect(0, 0, 1, 1); const [r, gg, b] = g.getImageData(0, 0, 1, 1).data; return `rgb(${r}, ${gg}, ${b})`; }; // color-mix tính ra dạng color(...): quy về rgb
      return { bg: rgb(getComputedStyle(e).backgroundColor), fg: rgb(getComputedStyle(e).color) };
    });
    expect(lumOf(hov.bg)).toBeGreaterThan(0.5); // không phải nền tối của app
    expect((Math.max(lumOf(hov.bg), lumOf(hov.fg)) + 0.05) / (Math.min(lumOf(hov.bg), lumOf(hov.fg)) + 0.05)).toBeGreaterThanOrEqual(4.5);
    await page.keyboard.press('f');
    await expect(page.locator('.pv[data-zread]')).toBeAttached();
    await expect.poll(bg).toBe('rgb(244, 236, 216)'); // Zen Read: giấy của theme tài liệu (Light/Dark của Zen đổi giao diện app, không đổi giấy)
  });
});
