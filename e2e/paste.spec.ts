import { expect, type Page } from '@playwright/test';
import { buildTextPack } from '../src/lib/studio/textbundle';
import { test } from './asset-fixture';

const editor = (page: Page) => page.locator('.ed-ta');
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const paste = (page: Page, html: string, image = false, name = 'pasted.png') => editor(page).evaluate((el, data) => {
  const clipboard = new DataTransfer();
  clipboard.setData('text/html', data.html);
  if (data.image) {
    clipboard.items.add(new File([Uint8Array.from(atob(data.image), (c) => c.charCodeAt(0))], data.name, { type: 'image/png' }));
  }
  const event = new ClipboardEvent('paste', { clipboardData: clipboard, bubbles: true, cancelable: true });
  if (!event.clipboardData) Object.defineProperty(event, 'clipboardData', { value: clipboard });
  el.dispatchEvent(event);
}, { html, image: image ? png : '', name });

const assetCount = (page: Page) => page.evaluate(() => new Promise<number>((resolve, reject) => {
  const open = indexedDB.open('mdprev-md-assets', 1);
  open.onupgradeneeded = () => { open.transaction!.abort(); resolve(0); };
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    const db = open.result;
    const count = db.transaction('files').objectStore('files').count();
    count.onsuccess = () => resolve(count.result);
    count.onerror = () => reject(count.error);
    db.close();
  };
}));

async function openEditor(page: Page) {
  await page.goto('/app/');
  await expect(editor(page)).toBeVisible();
  await expect(editor(page)).toBeEditable();
  await editor(page).fill('# One\n\n');
}

async function openTwoTabs(page: Page) {
  await openEditor(page);
  await page.keyboard.press('Alt+n');
  await expect(editor(page)).toHaveValue('');
  await editor(page).fill('# Two\n\n');
  await page.keyboard.press('Alt+1');
  await expect(editor(page)).toHaveValue('# One\n\n');
}

test('paste chỉ đọc: không lưu ảnh hoặc báo thành công', async ({ page, context }) => {
  await openEditor(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('mdprev-md'))).toBe('# One\n\n');
  const reader = await context.newPage();
  await reader.goto('/app/');
  await expect(reader.getByRole('status').filter({ hasText: 'read-only' })).toBeVisible({ timeout: 8000 });
  await expect(editor(reader)).toHaveAttribute('readonly', '');

  const flash = reader.locator('.pv-flash');
  await paste(reader, '<strong>Readonly</strong><img src="#pasted" alt="pasted">');
  // Quan sát toast async sau khi Turndown có cơ hội hoàn tất.
  await reader.waitForTimeout(300);
  expect.soft(await flash.filter({ hasText: /Pasted as markdown/i }).count()).toBe(0);
  await paste(reader, '<img src="#pasted" alt="pasted">', true);
  // Cho tác vụ ghi IndexedDB cơ hội hoàn tất trước khi kiểm tra sự vắng mặt của asset và toast.
  await reader.waitForTimeout(300);
  expect.soft(await flash.filter({ hasText: /Added image/i }).count()).toBe(0);
  expect.soft(await assetCount(page)).toBe(0);
  await expect(editor(reader)).toHaveValue('# One\n\n');
});

test('paste ảnh đang chờ đọc file bị bỏ khi đổi tab, paste hợp lệ vẫn Undo một bước', async ({ assetContext }) => {
  const page = await assetContext.newPage();
  await openTwoTabs(page);
  await page.evaluate(() => {
    const read = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = async function () {
      const bytes = await read.call(this);
      if (this.name === 'pasted.png') {
        File.prototype.arrayBuffer = read;
        await new Promise<void>((resolve) => { Object.assign(window, { releasePastedImage: resolve }); });
      }
      return bytes;
    };
  });
  await paste(page, '<img src="#pasted" alt="pasted">', true);
  await page.waitForFunction(() => 'releasePastedImage' in window);
  await page.keyboard.press('Alt+2');
  await expect(editor(page)).toHaveValue('# Two\n\n');
  await page.evaluate(() => (window as Window & { releasePastedImage: () => void }).releasePastedImage());
  await page.waitForTimeout(300);
  expect.soft(await page.locator('.pv-flash').filter({ hasText: /Added image/i }).count()).toBe(0);
  expect.soft(await assetCount(page)).toBe(0);
  await expect.soft(editor(page)).toHaveValue('# Two\n\n');
  await page.keyboard.press('Alt+1');
  await expect(editor(page)).toHaveValue('# One\n\n');
  await editor(page).evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(el.value.length, el.value.length));
  await paste(page, '<img src="#pasted" alt="pasted">', true);
  await expect(editor(page)).toHaveValue(/^# One\n\n!\[pasted\]\(asset:[a-z0-9]+\.png\)$/);
  await page.keyboard.press('Control+z');
  await expect(editor(page)).toHaveValue('# One\n\n');
});

test('dán ảnh liên tiếp giữ thứ tự dù ảnh đầu đọc chậm', async ({ assetContext }) => {
  const page = await assetContext.newPage();
  await openEditor(page);
  await editor(page).evaluate((el: HTMLTextAreaElement) => {
    el.setSelectionRange(el.value.length, el.value.length);
    const read = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = async function () {
      if (this.name === 'first.png') {
        await new Promise<void>((resolve) => { Object.assign(window, { releaseFirstImage: resolve }); });
      }
      return read.call(this);
    };
  });
  await paste(page, '', true, 'first.png');
  await page.waitForFunction(() => 'releaseFirstImage' in window);
  await paste(page, '', true, 'second.png');
  // Nếu ảnh thứ hai có thể vượt ảnh đầu, chờ nó chèn xong rồi mới mở khoá ảnh đầu.
  await page.waitForFunction(() => document.querySelector<HTMLTextAreaElement>('.ed-ta')?.value.includes('![second]'), null, { timeout: 700 }).catch(() => undefined);
  await page.evaluate(() => (window as Window & { releaseFirstImage: () => void }).releaseFirstImage());
  await expect(editor(page)).toHaveValue(/^# One\n\n!\[first\]\(asset:[a-z0-9]+\.png\)\n!\[second\]\(asset:[a-z0-9]+\.png\)$/);
});

test('đổi tab sau khi put ảnh không để lại asset không có liên kết', async ({ assetContext }) => {
  const page = await assetContext.newPage();
  await openTwoTabs(page);
  await page.evaluate(() => {
    const transaction = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (...args) {
      const tx = transaction.apply(this, args);
      if (this.name === 'mdprev-md-assets' && args[1] === 'readwrite') {
        IDBDatabase.prototype.transaction = transaction;
        // Transaction đã commit, nhưng callback chèn Markdown của paste chưa chạy.
        tx.addEventListener('complete', () => {
          document.querySelector('.ed-ta')?.dispatchEvent(new KeyboardEvent('keydown', { key: '2', code: 'Digit2', altKey: true, bubbles: true }));
        });
      }
      return tx;
    };
  });
  await paste(page, '', true);
  await expect(editor(page)).toHaveValue('# Two\n\n');
  await expect.poll(() => assetCount(page)).toBe(0);
  await page.keyboard.press('Alt+1');
  await expect(editor(page)).toHaveValue('# One\n\n');
});

test('paste HTML đang chờ Turndown bị bỏ khi đổi tab, paste hợp lệ vẫn Undo một bước', async ({ page }) => {
  const chunk = /\/turndown\.browser\.es\.[^/]+\.js$/;
  let release!: () => void;
  const blocked = new Promise<void>((resolve) => { release = resolve; });
  await page.route(chunk, async (route) => { await blocked; await route.continue(); });
  try {
    const requested = page.waitForRequest(chunk);
    await openTwoTabs(page);
    await paste(page, '<strong>Delayed</strong>');
    await requested;
    await page.keyboard.press('Alt+2');
    await expect(editor(page)).toHaveValue('# Two\n\n');
    await editor(page).evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(el.value.length, el.value.length));
    await paste(page, '<strong>Control</strong>');
  } finally {
    release();
  }
  await expect(editor(page)).toHaveValue('# Two\n\n**Control**');
  await page.keyboard.press('Control+z');
  await expect(editor(page)).toHaveValue('# Two\n\n');
  await page.keyboard.press('Alt+1');
  await expect(editor(page)).toHaveValue('# One\n\n');
});

for (const method of ['file picker', 'drag-drop']) {
  test(`TextPack từ ${method}: cửa sổ chỉ đọc không ghi ảnh`, async ({ assetContext }) => {
    const page = await assetContext.newPage();
    await openEditor(page);
    await expect.poll(() => page.evaluate(() => localStorage.getItem('mdprev-md'))).toBe('# One\n\n');
    const reader = await assetContext.newPage();
    await reader.goto('/app/');
    await expect(reader.getByRole('status').filter({ hasText: 'read-only' })).toBeVisible({ timeout: 8000 });
    await expect(editor(reader)).toHaveAttribute('readonly', '');
    const name = 'photo.textpack';
    const mimeType = 'application/zip';
    const archive = buildTextPack('# Pack\n\n![photo](asset:photo.png)', 'photo', [{ id: 'photo.png', data: Buffer.from(png, 'base64') }]);
    const payload = { name, mimeType, buffer: Buffer.from(archive) };

    const open = (target: Page) => method === 'file picker'
      ? target.getByLabel('Choose a Markdown file').setInputFiles(payload)
      : editor(target).evaluate((el, { name, mimeType, bytes }) => {
        const transfer = new DataTransfer();
        transfer.items.add(new File([Uint8Array.from(bytes)], name, { type: mimeType }));
        el.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }));
      }, { name, mimeType, bytes: [...archive] });

    await open(reader);
    await expect(reader.locator('.pv-flash')).toContainText(/take over first/i);
    await expect(editor(reader)).toHaveValue('# One\n\n');
    expect.soft(await assetCount(page)).toBe(0);

    await open(page);
    await expect(editor(page)).toHaveValue(/^# Pack\n\n!\[photo\]\(asset:[a-z0-9]+\.png\)$/);
    expect(await assetCount(page)).toBe(1);
  });
}

test('paste từ preview trống bỏ kết quả clipboard khi đổi tab', async ({ page }) => {
  await openEditor(page);
  await page.keyboard.press('Alt+n');
  await expect(editor(page)).toHaveValue('');
  const button = page.getByRole('button', { name: 'Paste from clipboard' });
  await page.evaluate(() => {
    Object.defineProperty(navigator.clipboard, 'readText', {
      value: () => new Promise<string>((resolve) => { Object.assign(window, { releaseClipboard: resolve }); }),
    });
  });

  await button.click();
  await page.waitForFunction(() => 'releaseClipboard' in window);
  await page.keyboard.press('Alt+1');
  await expect(editor(page)).toHaveValue('# One\n\n');
  const release = (text: string) => page.evaluate((value) => {
    const pending = window as Window & { releaseClipboard?: (text: string) => void };
    pending.releaseClipboard!(value);
    delete pending.releaseClipboard;
  }, text);
  await release('# Delayed');
  await expect(editor(page)).toHaveValue('# One\n\n');

  await page.keyboard.press('Alt+2');
  await expect(editor(page)).toHaveValue('');
  await button.click();
  await page.waitForFunction(() => 'releaseClipboard' in window);
  await release('# Control');
  await expect(editor(page)).toHaveValue('# Control');
});
