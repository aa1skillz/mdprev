import { expect, test, type Page } from '@playwright/test';
import { phoneKeySheet as sheet } from './helpers';

const editor = (page: Page) => page.locator('.ed-ta');
const keys = (page: Page) => page.getByRole('group', { name: 'Markdown keys' });
const key = (page: Page, name: string) => keys(page).locator('.pv-key').and(page.getByRole('button', { name, exact: true }));
const selection = (page: Page) => editor(page).evaluate((t: HTMLTextAreaElement) =>
  [t.selectionStart, t.selectionEnd, t.selectionDirection]);
const select = (page: Page, start: number, end = start, direction: 'backward' | 'none' = 'none') =>
  editor(page).evaluate((t: HTMLTextAreaElement, range) => t.setSelectionRange(...range), [start, end, direction] as const);

async function open(page: Page, text: string) {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.addInitScript((text) => {
    localStorage.setItem('mdprev-md', text);
    localStorage.setItem('mdprev-welcomed', '1');
  }, text);
  await page.goto('/app/');
  await expect(editor(page)).toBeEditable();
  await editor(page).focus();
  await expect(keys(page)).toBeVisible();
}

async function command(page: Page, name: string) {
  await key(page, 'More formatting').click();
  await expect(editor(page)).toBeFocused();
  await sheet(page).getByRole('button', { name, exact: true }).click();
  await expect(sheet(page)).toBeHidden();
  await expect(editor(page)).toBeFocused();
}

for (const fallback of [false, true]) {
  test(`di chuyển theo grapheme, vùng chọn ngược và chọn từ (fallback ${fallback})`, async ({ page }) => {
    if (fallback) await page.addInitScript(() => Object.defineProperty(Intl, 'Segmenter', { value: undefined }));
    const accented = 'ếe\u0302\u0301', emoji = '👩🏽‍💻';
    const hangul = '한\u1100\u1161\u11a8';
    const source = accented + emoji + ' two\n' + hangul;
    await open(page, source);
    const previous = key(page, 'Previous character');
    const next = key(page, 'Next character');
    const node = await previous.elementHandle();
    await select(page, 0);
    for (const end of [1, accented.length, accented.length + emoji.length]) {
      await next.click();
      expect((await selection(page)).slice(0, 2)).toEqual([end, end]);
      await expect(editor(page)).toBeFocused();
    }
    await previous.click();
    expect((await selection(page)).slice(0, 2)).toEqual([accented.length, accented.length]);
    await select(page, 1, accented.length, 'backward');
    await previous.click();
    expect((await selection(page)).slice(0, 2)).toEqual([1, 1]);
    await select(page, 1, accented.length, 'backward');
    await next.click();
    expect((await selection(page)).slice(0, 2)).toEqual([accented.length, accented.length]);
    await select(page, 1);
    await key(page, 'Select word').click();
    expect((await selection(page)).slice(0, 2)).toEqual([0, accented.length]);
    await expect(editor(page)).toBeFocused();
    const jamo = source.length - hangul.length + 1;
    await select(page, jamo);
    await next.click();
    expect((await selection(page)).slice(0, 2)).toEqual([source.length, source.length]);
    await previous.click();
    expect((await selection(page)).slice(0, 2)).toEqual([jamo, jamo]);
    await command(page, 'Select all');
    expect((await selection(page)).slice(0, 2)).toEqual([0, source.length]);
    expect(await previous.evaluate((element, before) => element === before, node)).toBe(true);
    await expect(editor(page)).toHaveValue(source);
  });
}

async function mockViewportHeight(page: Page, height: number) {
  await page.evaluate((height) => {
    Object.defineProperty(visualViewport, 'height', { value: height, configurable: true });
    visualViewport?.dispatchEvent(new Event('resize'));
  }, height);
}

test('tab Markdown có vạch thẳng, icon Quote riêng và scrim phủ hàng phím', async ({ page }) => {
  await open(page, 'one two');
  await key(page, 'More formatting').click();
  const menu = sheet(page);
  const markdown = menu.getByRole('tab', { name: 'Markdown' });
  await markdown.click();
  await expect(markdown).toHaveAttribute('aria-selected', 'true');
  await expect(markdown).toHaveCSS('border-radius', '0px');
  await expect(markdown).toHaveCSS('border-width', '0px');
  await expect(markdown).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(markdown).toHaveCSS('box-shadow', /0px -2px 0px 0px inset/);
  await expect(menu.getByRole('tab', { name: 'Text' })).toHaveCSS('box-shadow', 'none');
  expect((await markdown.boundingBox())!.height).toBeGreaterThanOrEqual(44);

  const iconPath = (name: string) => menu.getByRole('button', { name, exact: true }).locator('svg path').first();
  await expect(iconPath('Quote')).toHaveAttribute('d', /.+/);
  expect(await iconPath('Quote').getAttribute('d')).not.toBe(await iconPath('List').getAttribute('d'));

  expect(await key(page, 'Previous character').evaluate(el => {
    const { x, y, width, height } = el.getBoundingClientRect();
    return document.elementFromPoint(x + width / 2, y + height / 2)?.matches('.pv-scrim[data-keys]');
  })).toBe(true);
});

test('sheet 215px, viewport thấp ghim tab và chỉ cuộn lưới lệnh', async ({ page }) => {
  await open(page, 'one two');
  await key(page, 'More formatting').click();
  const menu = sheet(page);
  await expect(menu).toBeVisible();
  expect((await menu.boundingBox())!.height).toBe(215);
  await mockViewportHeight(page, 224);
  const tablist = menu.getByRole('tablist');
  const panel = menu.getByRole('tabpanel', { name: 'Text' });
  await expect(panel).toHaveAttribute('data-more', '');
  const bounds = (await menu.boundingBox())!;
  const tabs = (await tablist.boundingBox())!;
  expect(bounds.y).toBeGreaterThanOrEqual(0);
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(178);
  const commands = (await panel.boundingBox())!;
  await page.mouse.move(commands.x + 20, commands.y + 20);
  await page.mouse.wheel(0, 300);
  await expect(panel).not.toHaveAttribute('data-more');
  expect(await panel.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  expect(await tablist.boundingBox()).toEqual(tabs);
  await menu.getByRole('tab', { name: 'Markdown' }).click();
  const markdown = menu.getByRole('tabpanel', { name: 'Markdown' });
  await expect(markdown).toHaveAttribute('data-more', '');
  expect(await markdown.evaluate(el => el.scrollTop)).toBe(0);
  await expect(editor(page)).toBeFocused();
});

test('toolbar bảng ẩn suốt lúc mở sheet, kể cả khi selection đổi trong bảng', async ({ page }) => {
  const markdown = '| Task | Status |\n| ---- | ------ |\n| read | ready  |';
  await open(page, markdown);
  await select(page, markdown.indexOf('read'));
  const toolbar = page.locator('.pv-tbar');
  await expect(toolbar).toBeVisible();
  const more = key(page, 'More formatting');
  await more.click();
  await expect(sheet(page)).toBeVisible();
  await expect(toolbar).toBeHidden();
  await page.keyboard.press('ArrowRight');
  const moved = markdown.indexOf('read') + 1;
  await expect.poll(async () => (await selection(page)).slice(0, 2)).toEqual([moved, moved]);
  await sheet(page).getByRole('tab', { name: 'Markdown' }).click();
  await expect(toolbar).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(more).toBeFocused();
  await editor(page).focus();
  await expect(toolbar).toBeVisible();
});

test('dòng cuối và selection ngược chừa 32px trên sheet sau composition', async ({ page }) => {
  const markdown = 'a line\n'.repeat(50) + 'last line';
  await open(page, markdown);
  await select(page, markdown.length - 4, markdown.length, 'backward');
  await editor(page).evaluate((t: HTMLTextAreaElement) => { t.scrollTop = t.scrollHeight; });
  await key(page, 'More formatting').click();
  const caretBottom = () => editor(page).evaluate((t: HTMLTextAreaElement) => {
    const style = getComputedStyle(t);
    const line = t.value.slice(0, t.selectionStart).split('\n').length;
    return t.getBoundingClientRect().top + parseFloat(style.paddingTop) + line * parseFloat(style.lineHeight) - t.scrollTop;
  });
  const clearance = async () => (await sheet(page).boundingBox())!.y - await caretBottom();
  await expect.poll(clearance).toBeGreaterThanOrEqual(31);
  const scroll = () => editor(page).evaluate((t: HTMLTextAreaElement) => t.scrollTop);
  const before = await scroll();
  await editor(page).dispatchEvent('compositionstart');
  await mockViewportHeight(page, 440);
  await expect.poll(async () => (await sheet(page).boundingBox())!.y).toBeLessThan(200);
  expect(await scroll()).toBeCloseTo(before, 0);
  expect(await clearance()).toBeLessThan(31);
  await editor(page).dispatchEvent('compositionend');
  await expect.poll(clearance).toBeGreaterThanOrEqual(31);
  expect(await selection(page)).toEqual([markdown.length - 4, markdown.length, 'backward']);
  await expect(editor(page)).toHaveValue(markdown);
});

for (const end of ['touchend', 'pointerup', 'pointercancel'] as const) {
  test(`selection chỉ cuộn lên trên sheet sau ${end}`, async ({ page }) => {
    const line = 'a line\n';
    const markdown = line.repeat(80);
    const lineNumber = 27;
    const offset = line.length * (lineNumber - 1);
    await open(page, markdown);
    await select(page, 0, 1);
    await key(page, 'More formatting').click();
    await expect(sheet(page)).toBeVisible();
    const settle = () => page.evaluate(async () => {
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
    });
    await settle();
    const scroll = () => editor(page).evaluate((t: HTMLTextAreaElement) => t.scrollTop);
    const before = await scroll();
    const pointer = { pointerId: 1, button: 0 };
    if (end === 'touchend') await editor(page).dispatchEvent('touchstart');
    // Mô phỏng tay cầm trong textarea, không kích hoạt listener đóng sheet khi nhấn ra ngoài.
    else await editor(page).dispatchEvent('pointerdown', { ...pointer, bubbles: false });
    await select(page, 0, offset, 'forward');
    await settle();
    expect(await scroll()).toBe(before);

    await editor(page).dispatchEvent(end, end === 'touchend' ? {} : pointer);
    await expect(sheet(page)).toBeVisible();
    await expect.poll(async () => {
      const lineBottom = await editor(page).evaluate((t: HTMLTextAreaElement, lineNumber) => {
        const style = getComputedStyle(t);
        return t.getBoundingClientRect().top + parseFloat(style.paddingTop) + lineNumber * parseFloat(style.lineHeight) - t.scrollTop;
      }, lineNumber);
      return (await sheet(page).boundingBox())!.y - lineBottom;
    }).toBeGreaterThanOrEqual(32);
    expect(await selection(page)).toEqual([0, offset, 'forward']);
    await expect(editor(page)).toHaveValue(markdown);
  });
}

test('đi theo dòng nguồn khi wrap, đóng sheet khi chạm ra ngoài và giữ selection', async ({ page }) => {
  const line = 'word '.repeat(80).trimEnd();
  await open(page, 'first\n' + line + '\nlast');
  await select(page, 80, 105, 'backward');
  await command(page, 'Line start');
  expect((await selection(page)).slice(0, 2)).toEqual([6, 6]);
  await command(page, 'Line end');
  expect((await selection(page)).slice(0, 2)).toEqual([6 + line.length, 6 + line.length]);
  await command(page, 'Select line');
  expect((await selection(page)).slice(0, 2)).toEqual([6, 7 + line.length]);
  await select(page, 80, 105, 'backward');
  await mockViewportHeight(page, 350);
  await key(page, 'More formatting').click();
  const box = (await sheet(page).boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(305);
  await page.mouse.click(12, 400);
  await expect(sheet(page)).toBeHidden();
  await expect(key(page, 'More formatting')).toBeFocused();
  expect(await selection(page)).toEqual([80, 105, 'backward']);
});

test('Copy, Cut và Paste đúng range, mỗi chỉnh sửa có một native Undo/Redo', async ({ page }) => {
  await page.addInitScript(() => {
    let clipboard = '';
    Object.defineProperty(navigator, 'clipboard', { value: {
      writeText: async (text: string) => { clipboard = text; },
      readText: async () => clipboard,
    } });
  });
  await open(page, 'one two three');
  const undo = key(page, 'Undo');
  await expect(undo).toBeDisabled();
  await select(page, 4, 7, 'backward');
  await command(page, 'Copy');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('two');
  expect(await selection(page)).toEqual([4, 7, 'backward']);
  await expect(undo).toBeDisabled();

  await command(page, 'Cut');
  await expect(editor(page)).toHaveValue('one  three');
  await undo.click();
  await expect(editor(page)).toBeFocused();
  await expect(editor(page)).toHaveValue('one two three');
  await expect(undo).toBeDisabled();
  await command(page, 'Redo');
  await expect(editor(page)).toHaveValue('one  three');

  await select(page, 0, 3);
  await command(page, 'Paste');
  await expect(editor(page)).toHaveValue('two  three');
  await undo.click();
  await expect(editor(page)).toHaveValue('one  three');
  await command(page, 'Redo');
  await expect(editor(page)).toHaveValue('two  three');
});

test('clipboard bị chặn giữ nguyên vùng chọn và gợi ý dùng paste hệ thống', async ({ page }) => {
  await page.addInitScript(() => {
    const reject = async () => { throw new DOMException('Blocked', 'NotAllowedError'); };
    Object.defineProperty(navigator, 'clipboard', { value: { readText: reject, writeText: reject } });
  });
  await open(page, 'one two three');
  await select(page, 4, 7, 'backward');
  await command(page, 'Cut');
  await expect(page.locator('.pv-phone-flash')).toHaveText('Copy failed');
  await expect(editor(page)).toHaveValue('one two three');
  expect(await selection(page)).toEqual([4, 7, 'backward']);
  await command(page, 'Paste');
  await expect(page.locator('.pv-phone-flash')).toHaveText('Nhấn giữ trong ô soạn rồi chọn Dán');
  await expect(editor(page)).toHaveValue('one two three');
  expect(await selection(page)).toEqual([4, 7, 'backward']);
});

for (const action of ['Cut', 'Paste', 'Copy', 'Bold'] as const) {
  test(`${action} dùng selection đổi bằng bàn phím khi sheet đang mở`, async ({ page }) => {
    await page.addInitScript(() => {
      let clipboard = 'PASTED';
      Object.defineProperty(navigator, 'clipboard', { value: {
        writeText: async (text: string) => { clipboard = text; },
        readText: async () => clipboard,
      } });
    });
    await open(page, 'one two');
    await select(page, 0, action === 'Copy' ? 0 : 3);
    await key(page, 'More formatting').click();
    if (action === 'Bold') await sheet(page).getByRole('tab', { name: 'Markdown' }).click();
    const button = sheet(page).getByRole('button', { name: action, exact: true });
    await expect(button).toBeVisible();
    await expect(editor(page)).toBeFocused();
    if (action === 'Copy') await expect(button).toBeDisabled();
    await page.keyboard.press('End');
    await page.keyboard.press('Control+Shift+ArrowLeft');
    expect((await selection(page)).slice(0, 2)).toEqual([4, 7]);
    await button.click();
    await expect(sheet(page)).toBeHidden();
    await expect(editor(page)).toBeFocused();
    const expected = { Cut: 'one ', Paste: 'one PASTED', Copy: 'one two', Bold: 'one **two**' };
    await expect(editor(page)).toHaveValue(expected[action]);
    if (action === 'Cut' || action === 'Copy') expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('two');
  });
}

for (const changed of ['tab', 'range', 'composition'] as const) {
  test(`Paste trả muộn bị hủy khi đổi ${changed}`, async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: { readText: () => new Promise(resolve => {
        document.documentElement.setAttribute('data-clipboard-pending', '');
        window.addEventListener('release-clipboard', () => resolve('LATE'), { once: true });
      }) } });
    });
    await open(page, 'one two three');
    await select(page, 4, 7);
    await command(page, 'Paste');
    await expect(page.locator('html')).toHaveAttribute('data-clipboard-pending', '');
    if (changed === 'tab') {
      await page.getByLabel('Choose a Markdown file').setInputFiles({
        name: 'next.md', mimeType: 'text/markdown', buffer: Buffer.from('one two three'),
      });
      await expect(page.locator('.pv-documents-go')).toHaveAccessibleName(/^Documents, next\.md,/);
    } else if (changed === 'range') await select(page, 8, 13);
    else {
      await editor(page).dispatchEvent('compositionstart');
      await editor(page).dispatchEvent('compositionend');
    }
    await page.evaluate(async () => {
      window.dispatchEvent(new Event('release-clipboard'));
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
    });
    await expect(editor(page)).toHaveValue('one two three');
    if (changed === 'range') expect((await selection(page)).slice(0, 2)).toEqual([8, 13]);
  });
}
