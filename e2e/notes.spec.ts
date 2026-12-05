import { expect, test, type Page } from '@playwright/test';
import { openInspector, openView, viewTab } from './helpers';

/**
 * Mục #11: highlight và ghi chú trong bản xem (islands/ReadNotes.tsx, lib/studio/notes/*). Vẽ bằng CSS.highlights (không sửa DOM),
 * lưu ở IndexedDB riêng `mdprev-md-notes` + cờ `mdprev-md-noted`, nạp lười.
 */
const SECTIONS = Array.from({ length: 60 }, (_, i) => `## Section ${i}\n\nParagraph ${i} has ordinary prose for reading. ${'Filler words keep the column busy. '.repeat(5)}`).join('\n\n');
const DOC = `# Notes test\n\nThe quick brown fox jumps over the lazy dog near the river bank.\n\nA second paragraph mentions the lazy dog again, on purpose.\n\n${SECTIONS}\n\nFinal words: remember the golden key under the mat.\n`;
const ta = (p: Page) => p.locator('.ed-ta');
const out = (p: Page) => p.locator('.pv-out');
const bar = (p: Page) => p.getByRole('toolbar', { name: 'Highlight selection' });
const editor = (p: Page) => p.getByRole('dialog', { name: 'Note' });

const open = async (page: Page, md = DOC, init: Record<string, string> = {}, w = 1440) => {
  await page.setViewportSize({ width: w, height: 900 });
  await page.addInitScript((o: Record<string, string>) => { try { localStorage.setItem('mdprev-md-zen', JSON.stringify({ hinted: true })); localStorage.setItem('mdprev-welcomed', '1'); for (const [k, v] of Object.entries(o)) localStorage.setItem(k, v); } catch { /* bỏ qua */ } }, init);
  await page.goto('/app/');
  await expect(ta(page)).toBeVisible();
  if (md !== '') { await ta(page).fill(md); await expect(page.locator('.pv-modetag')).toHaveText('READY'); }
};
/** Bôi đen một cụm chữ trong bản xem (lần xuất hiện thứ `nth`), như kéo chuột. */
const select = (page: Page, phrase: string, nth = 0) => page.evaluate(([q, n]) => {
  const doc = document.querySelector('.pv-out .md-doc')!;
  const w = document.createTreeWalker(doc, NodeFilter.SHOW_TEXT);
  let k = 0;
  for (let t = w.nextNode() as Text | null; t; t = w.nextNode() as Text | null) {
    let i = t.data.indexOf(q as string);
    while (i !== -1) {
      if (k++ === n) { t.parentElement!.scrollIntoView({ block: 'center' }); const r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + (q as string).length); const s = getSelection()!; s.removeAllRanges(); s.addRange(r); return true; }
      i = t.data.indexOf(q as string, i + 1);
    }
  }
  return false;
}, [phrase, nth] as const);
/** Các đoạn đang được tô theo tên highlight (chuỗi của từng Range). */
const painted = (page: Page) => page.evaluate(() => {
  const reg = (CSS as unknown as { highlights: Map<string, Set<Range>> }).highlights, o: Record<string, string[]> = {};
  for (const [k, h] of reg) if (k.startsWith('mdprev-note')) o[k] = [...h].map((r) => r.toString());
  return o;
});
const stored = (page: Page) => page.evaluate(() => new Promise<Record<string, unknown>>((res) => {
  const r = indexedDB.open('mdprev-md-notes');
  r.onsuccess = () => {
    const db = r.result;
    if (!db.objectStoreNames.contains('notes')) { db.close(); res({}); return; }
    const st = db.transaction('notes').objectStore('notes'), out: Record<string, unknown> = {};
    const c = st.openCursor();
    c.onsuccess = () => { const cur = c.result; if (cur) { out[String(cur.key)] = cur.value; cur.continue(); } else { db.close(); res(out); } };
  };
  r.onerror = () => res({});
}));
const highlightIn = async (page: Page, phrase: string, color: 'yellow' | 'green' | 'blue' | 'pink' = 'yellow', nth = 0) => {
  expect(await select(page, phrase, nth)).toBe(true);
  await expect(bar(page)).toBeVisible();
  await bar(page).getByRole('button', { name: `Highlight: ${color}` }).click();
  await expect(bar(page)).toBeHidden();
};

test.describe('highlight và ghi chú ở bản xem', () => {
  test('chống trùng: tô lại đúng chỗ bằng h không tạo bản thứ hai; khác màu đổi màu; n mở ghi chú có sẵn; cùng chữ ở chỗ khác vẫn là mục riêng', async ({ page }) => {
    await open(page);
    await viewTab(page, 'Read').click();
    await highlightIn(page, 'quick brown fox', 'yellow');
    await expect.poll(async () => JSON.stringify(await stored(page))).toContain('quick brown fox');
    const count = async () => (Object.values(await stored(page))[0] as { notes: unknown[] }).notes.length;
    for (let i = 0; i < 2; i++) { // bôi lại đúng đoạn rồi h, hai lần
      expect(await select(page, 'quick brown fox')).toBe(true);
      await expect(bar(page)).toBeVisible();
      await page.keyboard.press('h');
      await expect(bar(page)).toBeHidden();
    }
    await page.waitForTimeout(500);
    expect(await count()).toBe(1);
    // một phần của đoạn đã tô (nằm trong): cũng không tạo thêm
    expect(await select(page, 'brown')).toBe(true);
    await expect(bar(page)).toBeVisible();
    await page.keyboard.press('h');
    await page.waitForTimeout(400);
    expect(await count()).toBe(1);
    // khác màu: đổi màu mục có sẵn
    expect(await select(page, 'quick brown fox')).toBe(true);
    await bar(page).getByRole('button', { name: 'Highlight: blue' }).click();
    await expect.poll(() => painted(page)).toMatchObject({ 'mdprev-note-3': ['quick brown fox'] });
    expect((await painted(page))['mdprev-note-1'] ?? []).toEqual([]);
    expect(await count()).toBe(1);
    // n trên đoạn đã có: mở ô ghi chú của mục đó
    expect(await select(page, 'quick brown fox')).toBe(true);
    await expect(bar(page)).toBeVisible();
    await page.keyboard.press('n');
    await expect(editor(page)).toBeVisible();
    await page.keyboard.press('Escape');
    expect(await count()).toBe(1);
    // cùng chữ ở chỗ khác trong bài: mục riêng
    await highlightIn(page, 'lazy dog', 'yellow', 0);
    await highlightIn(page, 'lazy dog', 'yellow', 1);
    await expect.poll(count).toBe(3);
  });

  test('bôi chồng lấn chỉ tô phần mới, n mở khúc mới đầu tiên', async ({ page }) => {
    const colors = async () => Object.fromEntries(Object.entries(await painted(page)).filter(([key]) => /^mdprev-note-[1-4]$/.test(key)));
    await open(page);
    await viewTab(page, 'Read').click();
    await highlightIn(page, 'quick brown fox');
    expect(await select(page, 'quick brown fox jum')).toBe(true); // chọn A+B, dừng giữa từ ở B
    await expect(bar(page)).toBeVisible();
    await page.keyboard.press('h');
    await expect(bar(page)).toBeHidden();
    await expect.poll(colors).toEqual({ 'mdprev-note-1': ['quick brown fox', 'jumps'] });
    const insp = await openInspector(page, 'History');
    await insp.getByRole('tab', { name: 'Notes' }).click();
    await expect(insp.locator('.pv-note q')).toHaveText(['quick brown fox', 'jumps']);
    await expect(insp.locator('.pv-note').filter({ hasText: 'quick brown fox' })).toHaveCount(1);
    await expect(insp.locator('.pv-note').filter({ hasText: 'quick brown fox' })).not.toContainText('×2');

    await highlightIn(page, 'fox jumps over', 'blue');
    await expect.poll(colors).toEqual({ 'mdprev-note-1': ['quick brown fox', 'jumps'], 'mdprev-note-3': ['over'] });
    expect(await select(page, 'The quick brown fox jumps over the')).toBe(true);
    await expect(bar(page)).toBeVisible();
    await page.keyboard.press('n');
    await expect(editor(page)).toBeVisible();
    await expect.poll(async () => (await painted(page))['mdprev-note-cur']).toEqual(['The']);
    await page.keyboard.press('Escape');
    await expect(insp.locator('.pv-note q')).toHaveText(['The', 'quick brown fox', 'jumps', 'over', 'the']);
  });

  test('phím h bấm ngay sau khi bôi chữ (chunk notes còn đang nạp) không bị nuốt và chỉ tạo một mục', async ({ page }) => {
    await open(page);
    await viewTab(page, 'Read').click();
    await page.waitForTimeout(500);
    expect(await select(page, 'golden key')).toBe(true);
    await page.keyboard.press('h'); // không chờ thanh nổi
    await expect.poll(() => painted(page)).toMatchObject({ 'mdprev-note-1': ['golden key'] });
    await page.waitForTimeout(500);
    expect(((Object.values(await stored(page))[0] as { notes: unknown[] }).notes).length).toBe(1);
  });

  test('xoá hết chữ ghi chú rồi Done: chữ vẫn được tô (chỉ bỏ ghi chú)', async ({ page }) => {
    await open(page);
    await viewTab(page, 'Read').click();
    expect(await select(page, 'golden key')).toBe(true);
    await expect(bar(page)).toBeVisible();
    await page.keyboard.press('n');
    const box = editor(page).getByRole('textbox', { name: 'Note' });
    await box.pressSequentially('temp');
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Delete');
    await editor(page).getByRole('button', { name: 'Done' }).click();
    await expect(editor(page)).toBeHidden();
    await expect.poll(() => painted(page)).toMatchObject({ 'mdprev-note-1': ['golden key'] });
  });

  test('nạp lười: chưa có ghi chú thì không tải chunk notes; bôi đen ở Read mới tải', async ({ page }) => {
    const urls: string[] = [];
    page.on('request', (r) => urls.push(r.url()));
    await open(page);
    await viewTab(page, 'Read').click();
    await page.waitForTimeout(800);
    expect(urls.filter((u) => /ReadNotes|notes\/store/.test(u))).toEqual([]);
    expect(await select(page, 'lazy dog')).toBe(true);
    await expect(bar(page)).toBeVisible();
    expect(urls.some((u) => /ReadNotes/.test(u))).toBe(true);
  });

  test('tô màu bằng thanh nổi, không sửa DOM bản xem, còn sau khi tải lại; tab Notes liệt kê', async ({ page }) => {
    await open(page);
    await viewTab(page, 'Read').click();
    const before = await page.locator('.pv-out .md-doc').innerHTML();
    await highlightIn(page, 'quick brown fox', 'green');
    expect(await painted(page)).toMatchObject({ 'mdprev-note-2': ['quick brown fox'] });
    expect(await page.locator('.pv-out .md-doc').innerHTML()).toBe(before); // không <mark>, không bọc
    expect(await page.evaluate(() => getSelection()?.isCollapsed)).toBe(true);
    await expect(ta(page)).not.toBeFocused();
    await expect.poll(async () => Object.keys(await stored(page)).length).toBe(1);
    expect(JSON.parse((await page.evaluate(() => localStorage.getItem('mdprev-md-noted'))) ?? '[]')).toHaveLength(1);

    await page.reload();
    await expect(page.locator('.pv-modetag')).toHaveText('READY');
    await expect.poll(() => painted(page)).toMatchObject({ 'mdprev-note-2': ['quick brown fox'] });
    const insp = await openInspector(page, 'History');
    await insp.getByRole('tab', { name: 'Notes' }).click();
    await expect(insp.locator('.pv-note')).toHaveCount(1);
    await expect(insp.locator('.pv-note q')).toHaveText('quick brown fox');
    await page.reload();
    await expect(page.getByRole('tab', { name: 'Notes' })).toHaveAttribute('aria-selected', 'true'); // tab Notes được nhớ
  });

  test('phím n: tô + mở ô ghi chú; Esc đóng ô (lưu chữ) mà không đụng gì khác; nhấp chữ đã tô mở lại; Remove có Undo', async ({ page }) => {
    await open(page);
    await viewTab(page, 'Read').click();
    expect(await select(page, 'golden key')).toBe(true);
    await expect(bar(page)).toBeVisible();
    await page.keyboard.press('n');
    await expect(editor(page)).toBeVisible();
    const box = editor(page).getByRole('textbox', { name: 'Note' });
    await expect(box).toBeFocused();
    await box.pressSequentially('check the + and - keys stay text');
    await expect(box).toHaveValue('check the + and - keys stay text'); // + - không đổi cỡ chữ khi đang gõ ghi chú
    await page.keyboard.press('Escape');
    await expect(editor(page)).toBeHidden();
    await expect.poll(() => painted(page)).toMatchObject({ 'mdprev-note-1': ['golden key'], 'mdprev-note-txt': ['golden key'] });

    const rect = await page.evaluate(() => [...(CSS as unknown as { highlights: Map<string, Set<Range>> }).highlights.get('mdprev-note-1')!][0]!.getBoundingClientRect().toJSON() as DOMRect);
    await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2);
    await expect(editor(page)).toBeVisible();
    await expect(editor(page).getByRole('textbox', { name: 'Note' })).toHaveValue('check the + and - keys stay text');
    await editor(page).getByRole('button', { name: 'Color: blue' }).click();
    await expect.poll(() => painted(page)).toMatchObject({ 'mdprev-note-3': ['golden key'] });
    await editor(page).getByRole('button', { name: 'Remove' }).click();
    await expect(editor(page)).toBeHidden();
    expect((await painted(page))['mdprev-note-3']).toBeUndefined();
    await page.locator('.pv-nundo').getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => painted(page)).toMatchObject({ 'mdprev-note-3': ['golden key'] });
  });

  test('sửa tài liệu: chèn đoạn phía trên vẫn khớp; xoá chữ đã tô thành Orphaned (không mất, xoá được)', async ({ page }) => {
    await open(page);
    await viewTab(page, 'Read').click();
    await highlightIn(page, 'lazy dog', 'pink', 1); // lần thứ hai ("mentions the lazy dog")
    await highlightIn(page, 'quick brown fox');
    await viewTab(page, 'Edit').click();
    await ta(page).fill('Inserted intro paragraph.\n\n' + DOC);
    await expect(page.locator('.pv-modetag')).toHaveText('READY');
    await expect.poll(async () => (await painted(page))['mdprev-note-4']).toEqual(['lazy dog']);
    const where = await page.evaluate(() => [...(CSS as unknown as { highlights: Map<string, Set<Range>> }).highlights.get('mdprev-note-4')!][0]!.startContainer.textContent);
    expect(where).toContain('second paragraph'); // vẫn là lần thứ hai, không nhảy sang câu đầu
    await ta(page).fill(DOC.replace('The quick brown fox jumps', 'The slow red fox walks'));
    await expect(page.locator('.pv-modetag')).toHaveText('READY');
    const insp = await openInspector(page, 'History');
    await insp.getByRole('tab', { name: 'Notes' }).click();
    await expect(insp.locator('.pv-note[data-orphan]')).toHaveCount(1);
    await expect(insp.locator('.pv-note[data-orphan] .pv-note-tag')).toHaveText('Orphaned');
    await expect(insp.locator('.pv-notes-n')).toContainText('2 highlights · 1 orphaned');
    await insp.getByRole('button', { name: 'Remove orphaned (1)' }).click();
    await expect(insp.locator('.pv-note')).toHaveCount(1);
    await expect.poll(async () => ((Object.values(await stored(page))[0] as { notes: unknown[] }).notes.length)).toBe(1);
  });

  test('nhảy tới ghi chú từ tab Notes: bản xem cuộn tới đó (qua rd.hold), focus ở lại danh sách', { tag: '@serial' }, async ({ page }) => {
    await open(page);
    await viewTab(page, 'Read').click();
    await out(page).evaluate((o) => { o.scrollTop = o.scrollHeight; });
    await page.waitForTimeout(300);
    await highlightIn(page, 'golden key');
    await out(page).evaluate((o) => { o.scrollTop = 0; });
    await page.waitForTimeout(300);
    const insp = await openInspector(page, 'History');
    await insp.getByRole('tab', { name: 'Notes' }).click();
    const go = insp.locator('.pv-note-go');
    await go.focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => page.evaluate(() => {
      const r = [...(CSS as unknown as { highlights: Map<string, Set<Range>> }).highlights.get('mdprev-note-1')!][0]!.getBoundingClientRect(), o = document.querySelector('.pv-out')!.getBoundingClientRect();
      return r.top > o.top && r.bottom < o.bottom;
    })).toBe(true);
    await expect(go).toBeFocused();
    expect((await painted(page))['mdprev-note-cur']).toEqual(['golden key']);
  });

  test('Zen Read: highlight vẫn hiện; tạo được; Esc đóng thanh nổi trước, Esc sau mới thoát Zen', async ({ page }) => {
    await open(page);
    await viewTab(page, 'Read').click();
    await highlightIn(page, 'quick brown fox');
    await viewTab(page, 'Zen').click();
    await expect(page.locator('.pv[data-zen]')).toBeVisible();
    await expect(page.locator('.pv[data-zread]')).toBeVisible();
    expect((await painted(page))['mdprev-note-1']).toEqual(['quick brown fox']);
    expect(await select(page, 'river bank')).toBe(true);
    await expect(bar(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(bar(page)).toBeHidden();
    await expect(page.locator('.pv[data-zen]')).toBeVisible();
    expect(await select(page, 'river bank')).toBe(true);
    await expect(bar(page)).toBeVisible();
    await page.keyboard.press('h');
    await expect.poll(async () => (await painted(page))['mdprev-note-1']?.sort()).toEqual(['quick brown fox', 'river bank']);
    await page.keyboard.press('Escape');
    await expect(page.locator('.pv[data-zen]')).toHaveCount(0);
  });

  test('ở Split không có thanh nổi; khi in highlight không còn nền', async ({ page }) => {
    await open(page);
    await viewTab(page, 'Read').click();
    await highlightIn(page, 'quick brown fox');
    expect(await select(page, 'river bank')).toBe(true);
    await expect(bar(page)).toBeVisible();
    await viewTab(page, 'Edit').click(); // rời mặt đọc khi thanh đang hiện: thanh đi theo
    await expect(bar(page)).toBeHidden();
    await viewTab(page, 'Split').click();
    expect(await select(page, 'river bank')).toBe(true);
    await page.waitForTimeout(200);
    await expect(bar(page)).toBeHidden();
    const css = await page.evaluate(() => [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules].map((r) => r.cssText); } catch { return []; } }).filter((t) => t.startsWith('@media print') && t.includes('mdprev-note-1')).join('\n'));
    expect(css).toMatch(/background-color: (transparent|rgba\(0, 0, 0, 0\))/);
  });

  for (const [app, sepia] of [['light', false], ['dark', false], ['dark', true]] as const) test(`nền đã tô khác nền giấy và chữ vẫn đạt 4.5:1: app ${app}, ${sepia ? 'Sepia' : 'Newsprint mặc định'}`, async ({ page }) => {
    await open(page, DOC, { 'mdprev-theme': app });
    await viewTab(page, 'Read').click();
    if (sepia) {
      await openView(page);
      await page.getByRole('button', { name: /^Theme…/ }).click();
      const dlg = page.getByRole('dialog', { name: 'Document theme' });
      await dlg.getByRole('group', { name: 'Themes' }).getByRole('button', { name: /Sepia/ }).click();
      await dlg.getByRole('button', { name: 'Done' }).click();
      await expect.poll(() => out(page).evaluate((e) => getComputedStyle(e).backgroundColor)).toBe('rgb(244, 236, 216)');
    }
    for (const color of ['yellow', 'green', 'blue', 'pink'] as const) {
      const phrase = { yellow: 'quick brown fox', green: 'river bank', blue: 'second paragraph', pink: 'on purpose' }[color];
      await highlightIn(page, phrase, color);
      const r = await page.evaluate((q) => { for (const h of (CSS as unknown as { highlights: Map<string, Set<Range>> }).highlights.values()) for (const x of h) if (x.toString() === q) return x.getBoundingClientRect().toJSON() as DOMRect; return null; }, phrase);
      expect(r).not.toBeNull();
      const png = (await page.screenshot({ clip: { x: r!.x, y: r!.y, width: r!.width, height: r!.height } })).toString('base64');
      const paper = await page.screenshot({ clip: { x: r!.x, y: r!.y - 6 - r!.height, width: 4, height: 4 } }).then((b) => b.toString('base64')).catch(() => '');
      const res = await page.evaluate(async ([a, b]) => {
        const px = async (src: string) => { const i = new Image(); i.src = 'data:image/png;base64,' + src; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d')!; g.drawImage(i, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; };
        const lum = (r: number, g: number, b: number) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
        const d = await px(a!), counts = new Map<string, number>();
        for (let i = 0; i < d.length; i += 4) { const k = `${d[i]},${d[i + 1]},${d[i + 2]}`; counts.set(k, (counts.get(k) ?? 0) + 1); }
        const bg = [...counts.entries()].sort((x, y) => y[1] - x[1])[0]![0].split(',').map(Number) as [number, number, number];
        const lb = lum(...bg);
        let far = lb;
        for (let i = 0; i < d.length; i += 4) { const l = lum(d[i]!, d[i + 1]!, d[i + 2]!); if (Math.abs(l - lb) > Math.abs(far - lb)) far = l; }
        const p = b ? await px(b) : null;
        return { bg, contrast: (Math.max(lb, far) + 0.05) / (Math.min(lb, far) + 0.05), paper: p ? [p[0], p[1], p[2]] : null };
      }, [png, paper] as const);
      expect(res.contrast, `${color}: ${res.bg}`).toBeGreaterThanOrEqual(4.5);
      if (res.paper) expect(res.bg, `${color} phải khác nền giấy`).not.toEqual(res.paper);
    }
  });

  test('dọn lúc khởi động: cờ và bản ghi của tab không còn bị xoá', async ({ page }) => {
    await open(page);
    await page.evaluate(() => new Promise<void>((res) => {
      const r = indexedDB.open('mdprev-md-notes', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('notes');
      r.onsuccess = () => { const t = r.result.transaction('notes', 'readwrite'); t.objectStore('notes').put({ v: 1, notes: [] }, 'gone-tab'); t.oncomplete = () => { r.result.close(); res(); }; };
    }));
    await page.evaluate(() => localStorage.setItem('mdprev-md-noted', JSON.stringify(['gone-tab'])));
    await page.reload();
    await expect(page.locator('.pv-modetag')).toHaveText('READY');
    await expect.poll(() => page.evaluate(() => localStorage.getItem('mdprev-md-noted'))).toBe('[]');
    await expect.poll(async () => Object.keys(await stored(page))).toEqual([]);
  });

  test('dưới 900px: tab Notes trong pane Inspector, nhảy tới thì đóng pane để thấy chữ', async ({ page }) => {
    await open(page, DOC, {}, 800);
    await viewTab(page, 'Read').click();
    await out(page).evaluate((o) => { o.scrollTop = o.scrollHeight; });
    await page.waitForTimeout(300);
    await highlightIn(page, 'golden key');
    await out(page).evaluate((o) => { o.scrollTop = 0; });
    await page.getByRole('button', { name: 'Inspector', exact: true }).click();
    await page.getByRole('tab', { name: 'Notes' }).click();
    await page.locator('.pv-note-go').click();
    await expect(page.getByRole('complementary', { name: 'Inspector' })).toBeHidden();
    await expect.poll(() => page.evaluate(() => {
      const r = [...(CSS as unknown as { highlights: Map<string, Set<Range>> }).highlights.get('mdprev-note-1')!][0]!.getBoundingClientRect(), o = document.querySelector('.pv-out')!.getBoundingClientRect();
      return r.top > o.top && r.bottom < o.bottom;
    })).toBe(true);
  });
});
