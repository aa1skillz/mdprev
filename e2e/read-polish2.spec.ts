import { enterZen } from './helpers';
import { expect, test, type Page } from '@playwright/test';

/**
 * Lô E "đọc": Outline của Zen Read trên tài liệu rất dài (tự cuộn tới mục đang đọc, tooltip tên đầy đủ, ruler khi ghim, neo theo cột đọc),
 * pill dưới phải gọn ở Zen Read, nền giấy phủ hết khung Zen (kể cả `/`), highlight tô theo từ, ô ghi chú không che chữ đã tô.
 */
const SEPIA = { paper: '#f4ecd8', ink: '#2b2118', body: '#3b2f25', sub: '#5f4f3f', dim: '#6f5e4c', line: '#e2d6bd', line2: '#cdbd9e', hover: '#ece1c8', accent: '#7a2e2e', 'code-bg': '#ede3cc', 'code-fg': '#3b2f25', 'code-label': '#5f4f3f', 'code-line': '#ddd0b4', font: 'serif' };

/** Tài liệu dài kiểu bản chụp của Cris: n chương (h2) mỗi chương một mục con (h3), tiêu đề dài để bị cắt "…". */
const longDoc = (n: number) => ['# Chứng chỉ Claude Certified Architect', '', 'Mở đầu. ' + 'Câu văn tiếng Việt có dấu để đo. '.repeat(10), '']
  .concat(Array.from({ length: n }, (_, i) => [`## Chương ${i + 1}: Claude Agent SDK – Xây dựng hệ thống production số ${i + 1}`, '', 'Đoạn một. '.repeat(40), '', `### ${i + 1}.1 Mục con của chương ${i + 1}`, '', 'Đoạn hai. '.repeat(40), ''].join('\n'))).join('\n');

interface Opt { md?: string; w?: number; h?: number; zen?: Record<string, unknown>; theme?: unknown; dark?: boolean; path?: string }
/** Mở app (hoặc `/`), gieo tài liệu và tuỳ chọn Zen qua localStorage, vào Zen (mở ở mặt Read). */
async function zenRead(page: Page, o: Opt = {}): Promise<void> {
  await page.setViewportSize({ width: o.w ?? 1440, height: o.h ?? 900 });
  if (o.dark) await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(([md, zen, th, dark]) => {
    try {
      if (localStorage.getItem('mdprev-md') === null) localStorage.setItem('mdprev-md', md as string);
      localStorage.setItem('mdprev-welcomed', '1');
      localStorage.setItem('mdprev-md-zen', JSON.stringify({ hinted: true, ...(zen as object) }));
      if (th) localStorage.setItem('mdprev-doc-theme', JSON.stringify(th));
      if (dark) localStorage.setItem('mdprev-theme', 'dark');
    } catch { /* bỏ qua */ }
  }, [o.md ?? longDoc(120), o.zen ?? {}, o.theme ?? null, !!o.dark] as const);
  await page.goto(o.path ?? '/app/');
  await expect(page.locator('.ed-ta')).toBeVisible({ timeout: 15_000 });
  await enterZen(page);
  await expect(page.locator('.pv[data-zen]')).toBeAttached();
  // Zen mở ở mặt đang dùng (Edit → Write, Split/Read → Read): dưới 960px bài mở ở Edit nên sang Read bằng Alt+V (WebKit: nghe phím gắn trễ một nhịp, thử lại)
  await expect(async () => {
    if (!(await page.locator('.pv[data-zread]').count())) await page.keyboard.press('Alt+v');
    await expect(page.locator('.pv[data-zen][data-zread] .md-doc > *').first()).toBeVisible({ timeout: 800 });
  }).toPass({ timeout: 10_000 });
}
/** Cuộn bản xem bằng bánh xe (cuộn của người dùng, không bị `rd.hold` kéo lại) tới khi vượt `min` px. */
async function wheelTo(page: Page, min: number): Promise<void> {
  await page.mouse.move(1000, 400);
  await expect(async () => { await page.mouse.wheel(0, 4000); expect(await page.locator('.pv-out').evaluate((o) => o.scrollTop)).toBeGreaterThan(min); }).toPass({ timeout: 15_000 });
  await page.waitForTimeout(500); // scrollspy + effect cuộn danh sách (Preact dọn trễ một khung ở WebKit)
}
const within = (inner: DOMRect | { top: number; bottom: number }, box: DOMRect | { top: number; bottom: number }, tol = 2) => inner.top >= box.top - tol && inner.bottom <= box.bottom + tol;
const curInList = (page: Page) => page.evaluate(() => {
  const ol = document.querySelector('.zc-rail .zc-ol') as HTMLElement, cur = ol.querySelector('button.cur') as HTMLElement | null;
  const b = ol.getBoundingClientRect(), r = cur?.getBoundingClientRect();
  return { has: !!cur, text: cur?.textContent ?? '', top: r?.top ?? 0, bottom: r?.bottom ?? 0, boxTop: b.top, boxBottom: b.bottom, scroll: ol.scrollTop, pageScroll: document.scrollingElement!.scrollTop };
});
const curTick = (page: Page) => page.evaluate(() => {
  const box = document.querySelector('.zc-rail .zc-ticks') as HTMLElement, cur = box.querySelector('i.cur') as HTMLElement | null;
  const b = box.getBoundingClientRect(), r = cur?.getBoundingClientRect();
  return { has: !!cur, top: r?.top ?? 0, bottom: r?.bottom ?? 0, boxTop: b.top, boxBottom: b.bottom, scroll: box.scrollTop };
});
/** Màu pixel (r,g,b) ở (x,y) của khung nhìn: chụp 1 điểm rồi giải mã PNG bằng canvas ở trang khác. */
async function pixel(page: Page, x: number, y: number): Promise<number[]> {
  const png = await page.screenshot({ clip: { x, y, width: 1, height: 1 } });
  const p2 = await page.context().newPage();
  try {
    return await p2.evaluate(async (b64) => { const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode(); const c = document.createElement('canvas'); c.width = 1; c.height = 1; const g = c.getContext('2d')!; g.drawImage(img, 0, 0); return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3); }, png.toString('base64'));
  } finally { await p2.close(); }
}
const rgb = (s: string) => (s.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
const close = (a: number[], b: number[], tol = 2) => a.length === 3 && a.every((v, i) => Math.abs(v - b[i]!) <= tol);

test.describe('Outline của Zen Read trên tài liệu dài', () => {
  test('ghim: danh sách tự cuộn để mục đang đọc nằm trong tầm nhìn (panel cuộn nội bộ, trang không cuộn); dải vạch ẩn khi ghim', async ({ page }) => {
    await zenRead(page, { w: 2000, h: 1100, zen: { pin: true } });
    const rail = page.locator('.zc-rail');
    await expect(rail).toHaveClass(/pinned/);
    await expect(page.locator('.zc-rail .zc-ticks')).toHaveCSS('visibility', 'hidden'); // ruler lặp lại danh sách đang mở
    await expect(page.locator('.zc-rail-list')).toHaveCSS('opacity', '1');
    await wheelTo(page, 20_000);
    await expect.poll(async () => { const c = await curInList(page); return c.has && c.scroll > 0 && within(c, { top: c.boxTop, bottom: c.boxBottom }); }).toBe(true);
    const c = await curInList(page);
    expect(c.pageScroll).toBe(0); // chỉ panel cuộn, không cuộn trang
    // mục đang đọc có dấu rõ: chữ đậm hơn + nền + vạch accent, aria-current
    const st = await page.locator('.zc-ol button.cur').first().evaluate((e) => { const cs = getComputedStyle(e); const o = getComputedStyle(e.parentElement!.querySelector('button:not(.cur)')!); return { w: cs.fontWeight, bg: cs.backgroundColor, ow: o.fontWeight, obg: o.backgroundColor, cur: e.getAttribute('aria-current') }; });
    expect(st.cur).toBe('true'); expect(Number(st.w)).toBeGreaterThan(Number(st.ow)); expect(st.bg).not.toBe(st.obg);
  });

  test('không ghim: dải vạch cũng cuộn theo mục đang đọc; rê vào thì danh sách mở với mục đó trong tầm nhìn', async ({ page }) => {
    await zenRead(page, { w: 1600, h: 900, zen: { chrome: 'always' } });
    await expect(page.locator('.zc-rail .zc-ticks')).toHaveCSS('visibility', 'visible');
    await wheelTo(page, 20_000);
    await expect.poll(async () => { const t = await curTick(page); return t.has && t.scroll > 0 && within(t, { top: t.boxTop, bottom: t.boxBottom }); }).toBe(true);
    await page.locator('.zc-ticks').hover();
    await expect(page.locator('.zc-rail-list')).toHaveCSS('opacity', '1');
    await expect.poll(async () => { const c = await curInList(page); return c.has && within(c, { top: c.boxTop, bottom: c.boxBottom }); }).toBe(true);
  });

  test('đang rê hoặc cuộn trong panel thì danh sách không bị kéo giật; rời đi thì mục mới được theo', async ({ page }) => {
    await zenRead(page, { w: 1600, h: 900, zen: { pin: true } });
    await wheelTo(page, 12_000);
    await expect.poll(async () => (await curInList(page)).scroll).toBeGreaterThan(0);
    const lb = (await page.locator('.zc-ol').boundingBox())!;
    await page.mouse.move(lb.x + lb.width / 2, lb.y + lb.height / 2);
    await page.locator('.zc-ol').evaluate((e) => { e.scrollTop = 0; }); // người dùng tự cuộn panel về đầu
    const before = await curInList(page);
    await page.locator('.pv-out').evaluate((o) => { o.scrollTop += 8000; }); // trang đổi mục trong lúc con trỏ ở trong panel
    await page.waitForTimeout(600);
    const during = await curInList(page);
    expect(during.text).not.toBe(before.text); // mục đang đọc đã đổi
    expect(during.scroll).toBe(0); // nhưng panel đứng yên
    await page.mouse.move(1000, 300); // ra khỏi panel: lần đổi mục kế tiếp được theo
    await wheelTo(page, 24_000);
    await expect.poll(async () => { const c = await curInList(page); return c.scroll > 0 && within(c, { top: c.boxTop, bottom: c.boxBottom }); }).toBe(true);
  });

  test('mục tiêu đề dài bị cắt "…" có tooltip tên đầy đủ, nằm trên rail', async ({ page }) => {
    await zenRead(page, { w: 1600, h: 900, zen: { pin: true } });
    const item = page.locator('.zc-ol button', { hasText: 'Chương 3: Claude Agent SDK' }).first();
    await expect(item).toBeVisible();
    expect(await item.evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true); // thật sự bị cắt
    const full = 'Chương 3: Claude Agent SDK – Xây dựng hệ thống production số 3';
    await item.hover();
    const tip = page.locator('.tip');
    await expect(tip).toBeVisible();
    await expect(tip).toHaveText(full);
    const z = await page.evaluate(() => ({ tip: Number(getComputedStyle(document.querySelector('.tip')!).zIndex), rail: Number(getComputedStyle(document.querySelector('.zc-rail')!).zIndex), pos: getComputedStyle(document.querySelector('.tip')!).position }));
    expect(z.pos).toBe('fixed'); expect(z.tip).toBeGreaterThan(z.rail); // nằm trên rail/panel, không bị cắt trong khung cuộn
    await page.mouse.move(1000, 300);
    await expect(tip).toBeHidden();
    await expect(item).toHaveAttribute('title', full); // title được trả lại (tên truy cập không đổi)
  });

  for (const [theme, size] of [[null, 'm'], [SEPIA, 'l'], [null, 's']] as const) {
    test(`panel neo theo mép trái cột đọc: khoảng cách cố định ở Narrow/Normal/Wide, không chồng lên chữ (theme ${theme ? 'Sepia' : 'Newsprint'}, cỡ ${size})`, async ({ page }) => {
      await zenRead(page, { w: 1600, h: 900, zen: { pin: true, size }, theme });
      const gaps: Record<string, number> = {};
      for (const col of ['narrow', 'normal', 'wide']) {
        await page.getByRole('button', { name: 'Zen settings' }).click(); // Width del menu ⋯ (đổi sống, không tải lại)
        await page.getByRole('group', { name: 'Width' }).getByRole('button', { name: col, exact: false }).click();
        await page.keyboard.press('Escape');
        await expect(page.locator('.zc-menu')).toHaveCount(0);
        await expect(page.locator('.pv')).toHaveAttribute('data-zcol', col);
        await page.waitForTimeout(300);
        const g = await page.evaluate(() => { const l = document.querySelector('.zc-rail-list')!.getBoundingClientRect(), p = document.querySelector('.pv-page')!.getBoundingClientRect(), d = document.querySelector('.pv-out .md-doc')!.getBoundingClientRect(); return { gap: p.left - l.right, textGap: d.left - l.right, left: l.left }; });
        gaps[col] = g.gap;
        expect(g.textGap).toBeGreaterThan(24); // không chạm chữ
        expect(g.left).toBeGreaterThanOrEqual(0);
      }
      expect(Math.abs(gaps['narrow']! - gaps['normal']!)).toBeLessThanOrEqual(1); // đổi độ rộng cột: panel đi theo, không lệch
      expect(Math.abs(gaps['wide']! - gaps['normal']!)).toBeLessThanOrEqual(1);
    });
  }

  test('giữa 1280 và 1500px: danh sách không bao giờ chồng lên chữ; cột Wide hẹp quá thì Outline chuyển vào menu ⋯', async ({ page }) => {
    for (const [w, col] of [[1280, 'normal'], [1400, 'normal'], [1499, 'narrow'], [1499, 'wide']] as const) {
      await page.setViewportSize({ width: w, height: 800 });
      await zenRead(page, { w, h: 800, zen: { pin: true, col } });
      const r = await page.evaluate(() => { const rail = document.querySelector('.zc-rail') as HTMLElement; const l = document.querySelector('.zc-rail-list')!.getBoundingClientRect(), d = document.querySelector('.pv-out .md-doc')!.getBoundingClientRect(); return { shown: getComputedStyle(rail).display !== 'none', w: l.width, right: l.right, docLeft: d.left }; });
      expect(r.shown, `${w} ${col}`).toBe(true);
      expect(r.right, `${w} ${col}`).toBeLessThan(r.docLeft - 24);
      expect(r.w, `${w} ${col}`).toBeGreaterThanOrEqual(150);
    }
    await zenRead(page, { w: 1300, h: 800, zen: { col: 'wide' } }); // 900px cột ở 1300px: lề 200px, danh sách chỉ ~50px: rail ẩn, outline ở menu ⋯
    await expect(page.locator('.zc-rail')).toBeHidden();
    await page.getByRole('button', { name: 'Zen settings' }).click();
    await page.locator('.zc-menu .zc-adv', { hasText: /^Outline/ }).click();
    await expect(page.locator('.zc-menu').getByRole('button', { name: /^Chương 1:/ })).toBeVisible();
  });
});

test.describe('pill dưới phải của Zen', () => {
  test('Zen Read nghỉ: chỉ "N% · X min left" + Write/Read; rê hoặc focus thì hiện Saved, từ, ký tự; trình đọc màn hình vẫn có đủ', async ({ page }) => {
    await zenRead(page, { w: 1600, h: 900, zen: { chrome: 'always' } });
    await page.mouse.move(1000, 300);
    const st = page.locator('.zc-stats');
    await expect(st).toContainText(/\d+%/);
    await expect(st.locator('.zc-vals .x').getByText(/min left/)).toBeVisible();
    await expect(st.locator('.zc-vals > span.idle').first()).toBeHidden(); // số từ chỉ hiện khi rê/focus
    await expect(st.locator('.zc-cap')).toBeHidden();
    await expect(st.locator('.zc-mode')).toBeVisible();
    const sr = await st.locator('.pv-sr').first().textContent();
    expect(sr).toMatch(/[\d,]+ words, [\d,]+ characters/); // vẫn có cho trình đọc màn hình
    const rest = (await st.boundingBox())!;
    await st.hover();
    await expect(st.locator('.zc-vals > span.idle').first()).toBeVisible();
    await expect(st.locator('.zc-vals > span.idle').first()).toContainText('words');
    await expect(st.getByText(/characters/).first()).toBeVisible();
    await expect(st.locator('.zc-cap')).toBeVisible();
    const open = (await st.boundingBox())!;
    expect(open.width).toBeGreaterThan(rest.width + 100); // mọc thêm khi rê
    expect(Math.abs(open.x + open.width - (rest.x + rest.width))).toBeLessThanOrEqual(1); // Write/Read đứng yên ở mép phải
    expect(rest.width).toBeLessThan(300); // gọn: "55% · 132 min left" + Write/Read
  });

  test('Zen Write: số từ vẫn hiện lúc nghỉ (Word goal cần nó)', async ({ page }) => {
    await zenRead(page, { w: 1600, h: 900, zen: { chrome: 'always' } });
    await page.keyboard.press('Alt+v');
    await expect(page.locator('.zc-mode button[aria-pressed=true]')).toHaveText('Write');
    await page.mouse.move(1000, 300);
    await expect(page.locator('.zc-stats .zc-vals').getByText('words')).toBeVisible();
    await expect(page.locator('.zc-stats .pv-sr')).toHaveCount(0);
  });
});

test.describe('nền giấy phủ hết khung Zen Read', () => {
  for (const [path, label] of [['/', 'trang chủ /'], ['/app/', '/app/']] as const) {
    for (const [name, theme, dark] of [['Newsprint', null, false], ['Sepia', SEPIA, false], ['Sepia, app tối', SEPIA, true]] as const) {
      test(`${label}, ${name}: khung cao đúng màn hình và đáy cùng màu giấy (không dải nền app)`, async ({ page }) => {
        await zenRead(page, { w: 1440, h: 900, path, theme, dark, md: longDoc(40) });
        await page.waitForTimeout(600);
        const g = await page.evaluate(() => { const pv = document.querySelector('.pv')!.getBoundingClientRect(), o = document.querySelector('.pv-out')!; const r = o.getBoundingClientRect(); return { pvBottom: pv.bottom, outBottom: r.bottom, vh: innerHeight, paper: getComputedStyle(o).backgroundColor }; });
        expect(g.pvBottom).toBeCloseTo(g.vh, 0); expect(g.outBottom).toBeCloseTo(g.vh, 0);
        const paper = rgb(g.paper);
        expect(paper.length).toBe(3);
        for (const [x, y] of [[100, 899], [720, 899], [1400, 899], [100, 860], [720, 870]] as const) expect(close(await pixel(page, x, y), paper), `${x},${y}`).toBe(true); // đáy, lớp mờ và cạnh khung đều là màu giấy
      });
    }
  }
  test('trang chủ / ở điện thoại: thanh dưới 44px cũng không để lại dải ở đáy Zen', async ({ page }) => {
    await zenRead(page, { w: 390, h: 800, path: '/', md: longDoc(10) });
    const g = await page.evaluate(() => ({ pv: document.querySelector('.pv')!.getBoundingClientRect().bottom, vh: innerHeight }));
    expect(g.pv).toBeCloseTo(g.vh, 0);
  });
});

test.describe('highlight tô theo từ', () => {
  const doc = '# Words\n\nThe quick brown fox jumps over the lazy dog near the river bank.\n\nNgười dùng đọc tài liệu rất chăm chỉ và cẩn thận.\n\nSome **bold**face text and Production systems here.\n\n' + 'filler paragraph. '.repeat(200) + '\n';
  const painted = (page: Page) => page.evaluate(() => [...((CSS as unknown as { highlights: Map<string, Set<Range>> }).highlights.get('mdprev-note-1') ?? [])].map((r) => r.toString()));
  /** Chọn [from, to) ký tự của `phrase` trong bản xem (không cần đủ từ). */
  const pick = (page: Page, phrase: string, a: number, b: number) => page.evaluate(([q, i0, i1]) => {
    const w = document.createTreeWalker(document.querySelector('.pv-out .md-doc')!, NodeFilter.SHOW_TEXT);
    for (let t = w.nextNode() as Text | null; t; t = w.nextNode() as Text | null) {
      const i = t.data.indexOf(q as string); if (i < 0) continue;
      t.parentElement!.scrollIntoView({ block: 'center' });
      const r = document.createRange(); r.setStart(t, i + (i0 as number)); r.setEnd(t, i + (i1 as number)); const s = getSelection()!; s.removeAllRanges(); s.addRange(r); return true;
    }
    return false;
  }, [phrase, a, b] as const);
  const bar = (p: Page) => p.getByRole('toolbar', { name: 'Highlight selection' });
  const stored = (p: Page) => p.evaluate(() => new Promise<Record<string, unknown>>((res) => {
    const r = indexedDB.open('mdprev-md-notes');
    r.onsuccess = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('notes')) { db.close(); res({}); return; }
      const out: Record<string, unknown> = {}, c = db.transaction('notes').objectStore('notes').openCursor();
      c.onsuccess = () => { const cur = c.result; if (cur) { out[String(cur.key)] = cur.value; cur.continue(); } else { db.close(); res(out); } };
    };
    r.onerror = () => res({});
  }));
  for (const [phrase, a, b, want] of [
    ['quick brown fox jumps', 2, 13, 'quick brown fox'], // "ick brown f": mở cả hai đầu
    ['Người dùng đọc tài liệu rất', 3, 17, 'Người dùng đọc tài'], // "ời dùng đọc t": chữ Việt có dấu
    ['Production systems', 0, 3, 'Production'],
  ] as const) {
    test(`vùng chọn dừng giữa từ → tô hết từ: "${phrase.slice(a, b)}" ⇒ "${want}"`, async ({ page }) => {
      await zenRead(page, { md: doc, zen: {} });
      expect(await pick(page, phrase, a, b)).toBe(true);
      await expect(bar(page)).toBeVisible();
      await page.keyboard.press('h');
      await expect.poll(() => painted(page)).toEqual([want]);
      await expect.poll(async () => JSON.stringify(await stored(page))).toContain(`"exact":"${want}"`); // quote lưu là vùng đã mở rộng
      await page.reload(); // anchor text-quote từ vùng đã mở rộng vẫn định vị lại
      await expect(page.locator('.ed-ta')).toBeVisible();
      await enterZen(page);
      await expect.poll(() => painted(page)).toEqual([want]);
    });
  }
  test('từ chia qua nút văn bản (in đậm giữa từ) vẫn tô cả từ', async ({ page }) => {
    await zenRead(page, { md: doc, zen: {} });
    expect(await pick(page, 'face text', 0, 2)).toBe(true); // "fa" của "face" (sau thẻ <strong>bold</strong>)
    await expect(bar(page)).toBeVisible();
    await page.keyboard.press('h');
    await expect.poll(() => painted(page)).toEqual(['boldface']);
  });
});

test.describe('ô ghi chú không che chữ đã tô', { tag: '@serial' }, () => {
  const doc = '# Placement\n\n' + Array.from({ length: 40 }, (_, i) => `Paragraph ${i}. ` + 'The quick brown fox jumps over the lazy dog again and again. '.repeat(6)).join('\n\n') + '\n';
  const hlRects = (page: Page) => page.evaluate(() => [...((CSS as unknown as { highlights: Map<string, Set<Range>> }).highlights.get('mdprev-note-1') ?? [])].flatMap((r) => [...r.getClientRects()].map((b) => ({ l: b.left, r: b.right, t: b.top, b: b.bottom }))));
  const selectLong = (page: Page, nth: number, topFrac: number) => page.evaluate(([n, f]) => {
    const ps = [...document.querySelectorAll('.pv-out .md-doc p')] as HTMLElement[], p = ps[n as number]!;
    const o = document.querySelector('.pv-out') as HTMLElement, pr = p.getBoundingClientRect(), or = o.getBoundingClientRect();
    o.scrollTop += pr.top - or.top - (or.height * (f as number)); // đưa đoạn tới tỉ lệ f của chiều cao khung
    const t = p.firstChild as Text, r = document.createRange(); r.setStart(t, 12); r.setEnd(t, 190); const s = getSelection()!; s.removeAllRanges(); s.addRange(r); return true;
  }, [nth, topFrac] as const);
  const overlap = (a: { l: number; r: number; t: number; b: number }, e: { x: number; y: number; width: number; height: number }) => a.l < e.x + e.width && a.r > e.x && a.t < e.y + e.height && a.b > e.y;

  for (const [w, h, f, name] of [[1440, 900, 0.5, 'màn rộng: đứng ở lề phải'], [900, 700, 0.2, 'màn hẹp, vùng tô ở nửa trên: xuống dưới'], [900, 700, 0.8, 'màn hẹp, vùng tô ở nửa dưới: lên trên'], [900, 700, 0.5, 'màn hẹp, giữa']] as const) {
    test(`Zen Read, ${name}: không đè vùng đã tô và không tràn khung nhìn`, async ({ page }) => {
      await zenRead(page, { md: doc, w, h, zen: {} });
      await page.waitForTimeout(800);
      await page.mouse.move(w / 2, h / 2);
      await page.mouse.wheel(0, 20); // cuộn của người dùng dừng `rd.hold` (trong 0,7–4 s đầu mọi cuộn bằng code bị kéo lại về neo)
      await page.waitForTimeout(300);
      await selectLong(page, 6, f);
      await expect(page.getByRole('toolbar', { name: 'Highlight selection' })).toBeVisible();
      await page.keyboard.press('n');
      const ed = page.getByRole('dialog', { name: 'Note' });
      await expect(ed).toBeVisible();
      await page.waitForTimeout(300);
      const eb = (await ed.boundingBox())!;
      expect(eb.x).toBeGreaterThanOrEqual(0); expect(eb.y).toBeGreaterThanOrEqual(0);
      expect(eb.x + eb.width).toBeLessThanOrEqual(w); expect(eb.y + eb.height).toBeLessThanOrEqual(h);
      const rects = await hlRects(page);
      expect(rects.length).toBeGreaterThan(1); // nhiều dòng
      for (const r of rects) expect(overlap(r, eb), JSON.stringify([r, eb])).toBe(false);
    });
  }

  test('⌘/Ctrl+Enter lưu và đóng ô ghi chú; Esc vẫn đóng lớp trên cùng trước khi thoát Zen', async ({ page }) => {
    await zenRead(page, { md: doc, zen: {} });
    await page.waitForTimeout(800);
    await page.mouse.move(700, 450);
    await page.mouse.wheel(0, 20);
    await page.waitForTimeout(300);
    await selectLong(page, 3, 0.4);
    const tb = page.getByRole('toolbar', { name: 'Highlight selection' });
    await expect(tb).toBeVisible();
    await page.keyboard.press('n');
    const ed = page.getByRole('dialog', { name: 'Note' });
    await expect(ed).toBeVisible();
    await expect(ed.getByRole('button', { name: 'Done' })).toHaveAttribute('title', /Enter/);
    await ed.getByRole('textbox', { name: 'Note' }).fill('saved by shortcut');
    await page.keyboard.press('Control+Enter');
    await expect(ed).toBeHidden();
    await expect(page.locator('.pv[data-zen]')).toBeVisible();
    expect(await page.evaluate(() => [...((CSS as unknown as { highlights: Map<string, Set<Range>> }).highlights.get('mdprev-note-txt') ?? [])].length)).toBe(1);
    await selectLong(page, 9, 0.4);
    await expect(tb).toBeVisible();
    await page.keyboard.press('n');
    await expect(ed).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(ed).toBeHidden();
    await expect(page.locator('.pv[data-zen]')).toBeVisible();
  });
});
