import { expect, test, type Page } from '@playwright/test';
import { openInspector, viewTab } from './helpers';

/**
 * Lô A "đọc": vị trí đọc theo tab (reload, đổi tab, layout dịch muộn), giữ chỗ Write ↔ Read, tiến độ + "N min left",
 * nháy heading đích, icon Pin của Outline trong Zen.
 */
const DOC = Array.from({ length: 90 }, (_, i) => `## Section ${i}\n\n${`Paragraph ${i} line of prose that wraps a little across the column width. `.repeat(6)}\n\nSecond paragraph of section ${i}. ${'More words follow here. '.repeat(10)}`).join('\n\n');
const ta = (p: Page) => p.locator('.ed-ta');
const out = (p: Page) => p.locator('.pv-out');
const tabs = (p: Page) => p.locator('.pv-tabgo');

const open = async (page: Page, md = DOC, w = 1440) => {
  await page.setViewportSize({ width: w, height: 900 });
  await page.addInitScript(() => { try { localStorage.setItem('mdprev-md-zen', JSON.stringify({ hinted: true })); localStorage.setItem('mdprev-welcomed', '1'); } catch { /* bỏ qua */ } });
  await page.goto('/app/');
  await expect(ta(page)).toBeVisible();
  await ta(page).fill(md);
  await expect(page.locator('.pv-modetag')).toHaveText('READY');
};
/** Toạ độ đỉnh của heading `## Section n` so với đỉnh khung cuộn của bản xem. */
const headTop = (page: Page, n: number) => page.evaluate((k) => {
  const o = document.querySelector('.pv-out') as HTMLElement;
  const h = [...document.querySelectorAll('.pv-out .md-doc h2')].find((x) => x.textContent === `Section ${k}`) as HTMLElement | undefined;
  return h ? h.getBoundingClientRect().top - o.getBoundingClientRect().top : null;
}, n);
const scrollToSection = async (page: Page, n: number) => {
  await page.evaluate((k) => {
    const o = document.querySelector('.pv-out') as HTMLElement;
    const h = [...document.querySelectorAll('.pv-out .md-doc h2')].find((x) => x.textContent === `Section ${k}`) as HTMLElement;
    o.scrollTop = h.getBoundingClientRect().top - o.getBoundingClientRect().top + o.scrollTop - 16;
  }, n);
  await page.waitForTimeout(1600); // S2: phone giữ render muộn tới 1200ms; lưu sau khi neo ổn định
};
const savedRead = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('mdprev-md-read') ?? '{}') as Record<string, { l: number; f: number; k: string }>);
const caretText = (page: Page) => ta(page).evaluate((t: HTMLTextAreaElement) => { const i = t.selectionStart; const m = t.value.slice(0, i).match(/## (Section \d+)/g); return m ? m[m.length - 1]! : ''; });
const inView = async (page: Page, n: number) => { const y = await headTop(page, n); const h = await out(page).evaluate((o) => o.clientHeight); return y !== null && y > -4 && y < h; };

test.describe('vị trí đọc', { tag: '@serial' }, () => {
  test('Read: reload quay lại đúng chỗ đang đọc (neo theo dòng nguồn)', async ({ page }) => {
    await open(page);
    await viewTab(page, 'Read').click();
    await scrollToSection(page, 40);
    const saved = await savedRead(page);
    expect(Object.values(saved)).toHaveLength(1);
    expect(Object.values(saved)[0]!.l).toBeGreaterThan(100);
    await page.reload();
    await expect(page.locator('.pv-out .md-doc h2').first()).toBeAttached();
    await expect.poll(() => headTop(page, 40)).toBeGreaterThan(-10);
    await expect.poll(() => headTop(page, 40)).toBeLessThan(60);
  });

  for (const delay of [150, 950]) test(`layout dịch muộn ${delay}ms (nội dung chèn phía trên sau khi khôi phục): vị trí được áp lại, không nhảy`, async ({ page }) => {
    await page.addInitScript((delay) => {
      const s = new CSSStyleSheet(); s.replaceSync('.pv-out { overflow-anchor: none; }'); document.adoptedStyleSheets = [s]; // tắt neo cuộn của trình duyệt để chỉ còn lại logic của studio
      // chỉ lượt tải lại (lượt đầu dùng để lưu vị trí): đã có vị trí đọc được lưu. Không dùng PerformanceNavigationTiming: WebKit chưa có entry 'navigation' lúc script khởi tạo chạy
      let reloaded = false; try { reloaded = (localStorage.getItem('mdprev-md-read') ?? '{}') !== '{}'; } catch { /* bỏ qua */ }
      if (reloaded) setInterval(() => { const o = document.querySelector('.pv-out') as HTMLElement | null; if (o && o.scrollTop >= 1000 && !(window as unknown as { __shifted?: boolean }).__shifted) { (window as unknown as { __shifted?: boolean }).__shifted = true; setTimeout(() => { const d = document.createElement('div'); d.style.height = '700px'; d.id = 'late'; document.querySelector('.pv-out .md-doc')!.prepend(d); }, delay); } }, 20);
    }, delay);
    await open(page, DOC, delay === 950 ? 390 : 1440);
    if (delay === 950) await page.getByRole('group', { name: 'Markdown keys' }).getByRole('button', { name: 'Read', exact: true }).click();
    else await viewTab(page, 'Read').click();
    await out(page).dispatchEvent('wheel', { deltaY: 1 });
    await scrollToSection(page, 40);
    await page.reload();
    await expect(page.locator('#late')).toBeAttached({ timeout: 8000 });
    await page.waitForTimeout(500);
    const y = await headTop(page, 40);
    expect(y).not.toBeNull();
    expect(y!).toBeGreaterThan(-10);
    expect(y!).toBeLessThan(60); // 700px chèn phía trên mà heading vẫn ở đỉnh
  });

  test('người dùng bắt đầu cuộn thì việc giữ chỗ dừng (không giật)', async ({ page }) => {
    await page.addInitScript(() => { const s = new CSSStyleSheet(); s.replaceSync('.pv-out { overflow-anchor: none; }'); document.adoptedStyleSheets = [s]; });
    await open(page);
    await viewTab(page, 'Read').click();
    await scrollToSection(page, 40);
    await page.reload();
    await expect.poll(() => headTop(page, 40)).toBeGreaterThan(-10);
    await out(page).hover();
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(150);
    const before = await out(page).evaluate((o) => o.scrollTop);
    await page.evaluate(() => { const d = document.createElement('div'); d.style.height = '500px'; document.querySelector('.pv-out .md-doc')!.prepend(d); });
    await page.waitForTimeout(400);
    // không bị kéo lại về neo cũ (lỗi thật dịch ~500 px). Dung sai 50 px: cú lăn mượt của WebKit còn chạy vài px sau mốc 150 ms (đo 4 px)
    expect(Math.abs((await out(page).evaluate((o) => o.scrollTop)) - before)).toBeLessThan(50);
  });

  test('đổi tab: mỗi tab nhớ vị trí đọc riêng và khôi phục khi quay lại', async ({ page }) => {
    await open(page);
    await viewTab(page, 'Read').click();
    await scrollToSection(page, 55);
    await page.keyboard.press('Alt+n'); // tab mới (Read, trống)
    await expect(tabs(page)).toHaveCount(2);
    await viewTab(page, 'Edit').click();
    await ta(page).fill(DOC.replace(/Section/g, 'Part'));
    await expect(page.locator('.pv-modetag')).toHaveText('READY');
    await viewTab(page, 'Read').click();
    await page.evaluate(() => { (document.querySelector('.pv-out') as HTMLElement).scrollTop = 3000; });
    await page.waitForTimeout(1100);
    await tabs(page).first().click();
    await expect.poll(() => headTop(page, 55)).toBeGreaterThan(-10);
    await expect.poll(() => headTop(page, 55)).toBeLessThan(60);
    expect(Object.keys(await savedRead(page))).toHaveLength(2);
  });

  test('tài liệu mới (New) không thừa hưởng vị trí cũ và không ghi đè khi trống', async ({ page }) => {
    await open(page);
    await viewTab(page, 'Read').click();
    await scrollToSection(page, 40);
    const before = await savedRead(page);
    await viewTab(page, 'Edit').click();
    await ta(page).fill('# Fresh\n\nshort');
    await expect(page.locator('.pv-modetag')).toHaveText('READY');
    await viewTab(page, 'Read').click();
    await page.waitForTimeout(1100);
    expect(await out(page).evaluate((o) => o.scrollTop)).toBe(0);
    const after = await savedRead(page);
    const id = Object.keys(before)[0]!;
    expect(after[id]!.k).not.toBe(before[id]!.k); // dấu tài liệu mới; vị trí cũ (dòng sâu) không còn dùng được
  });

  test('tab bị gỡ hẳn: vị trí đọc của nó bị dọn', async ({ page }) => {
    await open(page);
    await viewTab(page, 'Read').click();
    await scrollToSection(page, 40);
    await page.evaluate(() => localStorage.setItem('mdprev-md-read', JSON.stringify({ ...JSON.parse(localStorage.getItem('mdprev-md-read') ?? '{}'), ghost: { l: 9, f: 0, k: 'x' } })));
    await page.keyboard.press('Alt+n'); // persistTabs chạy khi mở tab: dọn mục mồ côi
    await expect(tabs(page)).toHaveCount(2);
    await expect.poll(async () => Object.keys(await savedRead(page)).includes('ghost')).toBe(false);
  });
});

test.describe('giữ chỗ Write ↔ Read', { tag: '@serial' }, () => {
  test('Edit → Read: bản xem tới đúng dòng con trỏ', async ({ page }) => {
    await open(page);
    await viewTab(page, 'Edit').click();
    await ta(page).evaluate((t: HTMLTextAreaElement) => { const i = t.value.indexOf('Second paragraph of section 62'); t.focus(); t.setSelectionRange(i, i); });
    await ta(page).dispatchEvent('click');
    await viewTab(page, 'Read').click();
    // đoạn chứa con trỏ nằm trong khung (không đòi cả heading của mục: cột đọc theo ch hẹp hơn nên đoạn đầu của mục cao hơn, heading có thể trên đỉnh khung)
    await expect.poll(() => page.evaluate(() => { const o = document.querySelector('.pv-out') as HTMLElement; const p = [...document.querySelectorAll('.pv-out .md-doc p')].find((x) => x.textContent?.startsWith('Second paragraph of section 62')) as HTMLElement | undefined; if (!p) return false; const r = p.getBoundingClientRect(), b = o.getBoundingClientRect(); return r.top >= b.top - 4 && r.top < b.bottom - 40; })).toBe(true);
    await expect.poll(async () => out(page).evaluate((o) => o.scrollTop)).toBeGreaterThan(1000);
  });

  test('Read → Edit: con trỏ và ô soạn tới chỗ đang đọc khi con trỏ đã ra khỏi vùng đó', async ({ page }) => {
    await open(page);
    await viewTab(page, 'Edit').click();
    await ta(page).evaluate((t: HTMLTextAreaElement) => { t.focus(); t.setSelectionRange(0, 0); });
    await ta(page).dispatchEvent('click');
    await viewTab(page, 'Read').click();
    await scrollToSection(page, 70);
    await viewTab(page, 'Edit').click();
    await expect.poll(() => caretText(page)).toMatch(/Section (69|70)/);
    const r = await ta(page).evaluate((t: HTMLTextAreaElement) => ({ caret: t.selectionStart / t.value.length, mid: (t.scrollTop + t.clientHeight / 2) / t.scrollHeight }));
    expect(Math.abs(r.caret - r.mid)).toBeLessThan(0.12); // ô soạn đang hiện vùng quanh con trỏ (đã đặt ở chỗ đang đọc), không còn ở chỗ cũ
  });

  test('Read → Edit: con trỏ vẫn thấy ở bản xem thì giữ nguyên con trỏ', async ({ page }) => {
    await open(page);
    await viewTab(page, 'Edit').click();
    await ta(page).evaluate((t: HTMLTextAreaElement) => { const i = t.value.indexOf('## Section 20') + 13; t.focus(); t.setSelectionRange(i, i); });
    await ta(page).dispatchEvent('click');
    await viewTab(page, 'Read').click();
    await expect.poll(() => inView(page, 20)).toBe(true);
    await viewTab(page, 'Edit').click();
    await expect.poll(() => caretText(page)).toBe('## Section 20');
    expect(await ta(page).evaluate((t: HTMLTextAreaElement) => t.selectionStart - t.value.indexOf('## Section 20'))).toBe(13);
  });

  test('Edit → Split: bản xem theo vị trí đang viết (không còn ở đầu bài)', async ({ page }) => {
    await open(page);
    await viewTab(page, 'Edit').click();
    await ta(page).evaluate((t: HTMLTextAreaElement) => { const i = t.value.indexOf('## Section 50'); t.focus(); t.setSelectionRange(i, i); t.scrollTop = t.scrollHeight * 0.55; });
    await ta(page).dispatchEvent('click');
    await viewTab(page, 'Split').click();
    await expect.poll(() => out(page).evaluate((o) => o.scrollTop)).toBeGreaterThan(5000);
  });

  test('Read → Split: bản xem giữ chỗ đang đọc dù thu hẹp và reflow (không nhờ neo cuộn của trình duyệt)', async ({ page }) => {
    await page.addInitScript(() => { const s = new CSSStyleSheet(); s.replaceSync('.pv-out { overflow-anchor: none; }'); document.adoptedStyleSheets = [s]; });
    await open(page);
    await viewTab(page, 'Edit').click();
    await ta(page).evaluate((t: HTMLTextAreaElement) => { t.focus(); t.setSelectionRange(0, 0); });
    await ta(page).dispatchEvent('click');
    await viewTab(page, 'Read').click();
    await scrollToSection(page, 60);
    await viewTab(page, 'Split').click();
    await expect.poll(() => inView(page, 60)).toBe(true);
    await page.waitForTimeout(600);
    expect(await inView(page, 60)).toBe(true);
  });

  test('Split → Read: con trỏ thấy ở bản xem thì giữ nguyên chỗ đang đọc', async ({ page }) => {
    await page.addInitScript(() => { const s = new CSSStyleSheet(); s.replaceSync('.pv-out { overflow-anchor: none; }'); document.adoptedStyleSheets = [s]; });
    await open(page);
    await viewTab(page, 'Split').click();
    await scrollToSection(page, 44);
    await page.locator('.pv-out .md-doc h2', { hasText: /^Section 44$/ }).click(); // nhấp vào bản xem đưa con trỏ tới dòng đó (không lấy focus)
    await page.waitForTimeout(500);
    await expect.poll(() => inView(page, 44)).toBe(true);
    const before = await headTop(page, 44);
    await viewTab(page, 'Read').click();
    await expect.poll(() => inView(page, 44)).toBe(true);
    await page.waitForTimeout(600);
    const after = await headTop(page, 44);
    expect(Math.abs(after! - before!)).toBeLessThan(60); // cùng chỗ (không nhảy tới 30% màn hình theo dòng con trỏ)
  });

  test('in từ Read: thanh tiến độ không in', async ({ page }) => {
    await open(page);
    await viewTab(page, 'Read').click();
    await page.evaluate(() => { const o = document.querySelector('.pv-out') as HTMLElement; o.scrollTop = (o.scrollHeight - o.clientHeight) / 2; });
    await page.emulateMedia({ media: 'print' });
    expect(await page.locator('.pv-prog').evaluate((e) => getComputedStyle(e).display)).toBe('none');
  });

  test('Zen: Alt+V Write → Read tới dòng con trỏ, Read → Write viết tiếp ở chỗ đang đọc', async ({ page }) => {
    await open(page);
    await viewTab(page, 'Edit').click();
    await ta(page).evaluate((t: HTMLTextAreaElement) => { const i = t.value.indexOf('## Section 30'); t.focus(); t.setSelectionRange(i, i); });
    await ta(page).dispatchEvent('click');
    await page.keyboard.press('Escape'); await page.keyboard.press('f'); // vào Zen ở Write
    await expect(page.locator('.zc-mode button[aria-pressed=true]')).toHaveText('Write');
    await page.keyboard.press('Alt+v');
    await expect(page.locator('.zc-mode button[aria-pressed=true]')).toHaveText('Read');
    await expect.poll(() => inView(page, 30)).toBe(true);
    await scrollToSection(page, 75);
    await page.keyboard.press('Alt+v');
    await expect(page.locator('.zc-mode button[aria-pressed=true]')).toHaveText('Write');
    await expect.poll(() => caretText(page)).toMatch(/Section (74|75)/);
  });
});

test.describe('tiến độ ở Read', () => {
  test('thanh 2px và "N min left" chỉ ở Read, theo cuộn; không có ở Edit và Zen', async ({ page }) => {
    await open(page);
    const bar = page.locator('.pv-prog'), left = page.locator('.pv-left');
    await viewTab(page, 'Edit').click();
    await expect(bar).toBeHidden(); await expect(left).toBeHidden();
    await viewTab(page, 'Read').click();
    await out(page).evaluate((o) => { o.scrollTop = 0; });
    await expect(bar).not.toHaveAttribute('hidden', ''); await expect(left).toBeVisible(); // scaleX(0) rộng 0 px nên không dùng toBeVisible cho thanh
    expect(await bar.evaluate((e) => e.getBoundingClientRect().height)).toBe(2);
    await expect(left).toHaveText(/^\d+ min left$/);
    const m0 = Number((await left.innerText()).match(/\d+/)![0]);
    expect(m0).toBeGreaterThan(5);
    await page.evaluate(() => { const o = document.querySelector('.pv-out') as HTMLElement; o.scrollTop = (o.scrollHeight - o.clientHeight) / 2; });
    await expect.poll(async () => Number((await left.innerText()).match(/\d+/)![0])).toBeLessThan(m0);
    const half = await bar.evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).a);
    expect(half).toBeGreaterThan(0.4); expect(half).toBeLessThan(0.6);
    await page.evaluate(() => { const o = document.querySelector('.pv-out') as HTMLElement; o.scrollTop = o.scrollHeight; });
    await expect(left).toHaveText('0 min left');
    expect(await bar.evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).a)).toBeCloseTo(1, 1);
    await page.keyboard.press('Escape'); await page.keyboard.press('f'); // Zen có thanh tiến độ riêng
    await expect(bar).toBeHidden(); await expect(left).toBeHidden();
  });

  test('bài ngắn (không cuộn được): không hiện tiến độ; không có animation (chỉ transform)', async ({ page }) => {
    await open(page, '# Short\n\nOne line.');
    await viewTab(page, 'Read').click();
    await expect(page.locator('.pv-prog')).toBeHidden();
    await expect(page.locator('.pv-left')).toBeHidden();
    expect(await page.locator('.pv-prog').evaluate((e) => getComputedStyle(e).transitionDuration)).toBe('0s');
  });
});

test.describe('nháy heading đích', () => {
  test('nhảy từ Outline: heading được nháy rồi gỡ thuộc tính; reduced-motion không có animation', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    await viewTab(page, 'Read').click();
    const insp = await openInspector(page, 'Outline');
    await insp.getByRole('button', { name: /Section 33$/ }).first().click();
    const h = page.locator('.pv-out .md-doc h2', { hasText: /^Section 33$/ });
    await expect(h).toHaveAttribute('data-flash', '');
    expect(await h.evaluate((e) => getComputedStyle(e).animationName)).toBe('none');
    await expect.poll(() => headTop(page, 33)).toBeLessThan(60);
    expect(await headTop(page, 33)).toBeGreaterThan(8); // scroll-margin-top: không dính mép trên
    await expect(h).not.toHaveAttribute('data-flash', '', { timeout: 3000 });
  });

  test('chuyển động bình thường: có animation pv-flash', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await open(page);
    await viewTab(page, 'Read').click();
    const insp = await openInspector(page, 'Outline');
    await insp.getByRole('button', { name: /Section 12$/ }).first().click();
    const h = page.locator('.pv-out .md-doc h2', { hasText: /^Section 12$/ });
    await expect(h).toHaveAttribute('data-flash', '');
    expect(await h.evaluate((e) => getComputedStyle(e).animationName)).toBe('pv-flash');
  });

  test('liên kết #anchor trong bài: mục tiêu được nháy', async ({ page }) => {
    await open(page, '# Doc\n\n[go](#target-heading)\n\n' + 'filler\n\n'.repeat(60) + '## Target heading\n\ndone');
    await viewTab(page, 'Read').click();
    await page.locator('.pv-out .md-doc a', { hasText: 'go' }).click();
    await expect(page.locator('#target-heading')).toHaveAttribute('data-flash', '');
  });
});

test.describe('icon Pin của Outline (Zen)', () => {
  test('là icon (không còn chữ), aria-pressed + aria-label đổi theo trạng thái, nghiêng/đặc theo trạng thái', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await open(page, ['# Mở đầu', ...Array.from({ length: 6 }, (_, i) => `## Mục ${i}\n\nNội dung ${i}.`)].join('\n\n'), 1500);
    await page.keyboard.press('Escape'); await page.keyboard.press('f');
    await page.locator('.zc-rail').hover();
    const pin = page.getByRole('button', { name: 'Pin outline' });
    await expect(pin).toHaveAttribute('aria-pressed', 'false');
    await expect(pin.locator('svg.ic')).toBeVisible();
    expect((await pin.innerText()).trim()).toBe('');
    const rot = (n: 'transform') => pin.locator('svg.ic').evaluate((e, k) => getComputedStyle(e)[k as 'transform'], n);
    const t0 = await rot('transform');
    expect(await pin.locator('svg.ic path + path').evaluate((e) => getComputedStyle(e).fillOpacity)).toBe('0');
    await pin.click();
    const un = page.getByRole('button', { name: 'Unpin outline' });
    await expect(un).toHaveAttribute('aria-pressed', 'true');
    await expect(un).toHaveAttribute('title', /Unpin/);
    await page.mouse.move(700, 700);
    await expect.poll(() => un.locator('svg.ic').evaluate((e) => getComputedStyle(e).transform)).not.toBe(t0);
    await expect.poll(() => un.locator('svg.ic path + path').evaluate((e) => getComputedStyle(e).fillOpacity)).toBe('1');
  });

  test('reduced-motion: không chuyển tiếp', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page, ['# Mở đầu', '## Mục', 'x'].join('\n\n'), 1500);
    await page.keyboard.press('Escape'); await page.keyboard.press('f');
    await page.locator('.zc-rail').hover();
    const pin = page.getByRole('button', { name: 'Pin outline' });
    expect(await pin.locator('svg.ic').evaluate((e) => getComputedStyle(e).transitionDuration)).toBe('0s');
  });
});


test('Edit→Read waits for first target render beyond 1.3s, user scroll cancels hold', async ({ page }) => {
  await open(page, '# Initial', 390);
  await page.evaluate(() => {
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (...args: any[]) {
      setTimeout(() => post.apply(this, args as any), 1700);
    };
  });
  await ta(page).fill(DOC);
  await ta(page).evaluate((t: HTMLTextAreaElement) => { const at = t.value.indexOf('## Section 45'); t.setSelectionRange(at, at); });
  await page.getByRole('group', { name: 'Markdown keys' }).getByRole('button', { name: 'Read', exact: true }).click();
  await expect(page.locator('.pv-out h2').first()).toBeVisible({ timeout: 6000 });
  await expect.poll(() => inView(page, 45)).toBe(true);
  await out(page).dispatchEvent('wheel');
  await out(page).evaluate(o => { o.scrollTop = 0; });
  await page.waitForTimeout(1400);
  expect(await out(page).evaluate(o => o.scrollTop)).toBe(0);
});
