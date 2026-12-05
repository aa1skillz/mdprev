import { expect, type Page } from '@playwright/test';
import { test } from './asset-fixture';

interface DroppedFile {
  name: string;
  text: string;
  bytes?: number[];
  waitForRead?: boolean;
  kind?: 'file' | 'directory' | 'null' | 'unreadable';
  png?: boolean;
}

declare global {
  interface Window {
    nativeOpenDisk: (string | number[])[];
    nativeOpenReads: number;
    nativeOpenQueued: boolean;
    releaseFileRead: () => void;
    releaseTabHydration: () => void;
  }
}

const editor = (page: Page) => page.locator('.ed-ta');
const tabs = (page: Page) => page.locator('.pv-tabgo');
const flash = (page: Page) => page.locator('.pv-flash');
const disk = (page: Page) => page.evaluate(() => window.nativeOpenDisk);

async function openEditor(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/app/');
  await expect(editor(page)).toBeEditable();
}

async function drop(page: Page, files: DroppedFile[], withAPI = true) {
  return editor(page).evaluate((el, { files, withAPI }) => {
    const transfer = new DataTransfer();
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    if (withAPI) {
      window.nativeOpenDisk = files.map((f) => f.bytes ?? f.text);
      window.nativeOpenReads = 0;
    }
    for (const [i, f] of files.entries()) {
      const bytes = f.png ? Uint8Array.from(atob(png), (c) => c.charCodeAt(0)) : f.bytes ? Uint8Array.from(f.bytes) : f.text;
      transfer.items.add(new File([bytes], f.name, { type: f.png ? 'image/png' : f.bytes ? 'application/pdf' : 'text/markdown', lastModified: i + 1 }));
    }
    const native = Object.getOwnPropertyDescriptor(DataTransferItem.prototype, 'getAsFileSystemHandle');
    const captured: number[] = [];
    let available = true;
    Object.defineProperty(DataTransferItem.prototype, 'getAsFileSystemHandle', {
      configurable: true,
      value: withAPI ? async function (this: DataTransferItem) {
        if (!available) return null;
        const source = this.getAsFile()!;
        const i = source.lastModified - 1;
        captured.push(i);
        const f = files[i]!;
        if (f.kind === 'null') return null;
        if (f.kind === 'directory') return { kind: 'directory', name: f.name };
        return {
          kind: 'file', name: f.name,
          getFile: async () => {
            window.nativeOpenReads++;
            if (f.kind === 'unreadable') throw new DOMException('Denied', 'NotAllowedError');
            if (f.waitForRead) await new Promise<void>((resolve) => { window.releaseFileRead = resolve; });
            return source;
          },
          createWritable: async () => {
            let buffer = '';
            return {
              write: async (text: string) => { buffer = text; },
              close: async () => { window.nativeOpenDisk[i] = f.bytes ? [...new TextEncoder().encode(buffer)] : buffer; },
              abort: async () => {},
            };
          },
        };
      } : undefined,
    });
    el.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }));
    available = false;
    if (native) Object.defineProperty(DataTransferItem.prototype, 'getAsFileSystemHandle', native);
    else Reflect.deleteProperty(DataTransferItem.prototype, 'getAsFileSystemHandle');
    return captured;
  }, { files, withAPI });
}

async function append(page: Page, text: string) {
  await editor(page).evaluate((el: HTMLTextAreaElement) => { el.focus(); el.setSelectionRange(el.value.length, el.value.length); });
  await page.keyboard.type(text);
}

test('drop Markdown giữ handle để phím Save ghi đúng file', async ({ page }) => {
  await openEditor(page);
  expect(await drop(page, [{ name: 'single.md', text: '# Single' }])).toEqual([0]);
  await expect(editor(page)).toHaveValue('# Single');
  await append(page, ' edited');
  await page.keyboard.press('Control+s');
  await expect.poll(() => disk(page)).toEqual(['# Single edited']);
});

test('drop PDF rồi Save giữ nguyên byte của file gốc', async ({ page }) => {
  await openEditor(page);
  const bytes = [...Buffer.from('%PDF-1.7\n'), 0xff, 0x00, 0xc1];
  expect(await drop(page, [{ name: 'archive.pdf', text: '', bytes }])).toEqual([0]);
  await expect(editor(page)).toHaveValue(/^%PDF-1\.7\n/);
  await append(page, ' edited');
  await page.keyboard.press('Control+s');
  await expect(flash(page)).toContainText(/saved in this browser/i);
  await expect.poll(() => disk(page)).toEqual([bytes]);
  expect(await page.evaluate(() => window.nativeOpenReads)).toBe(0);
});

test('drop nhiều file trùng tên và nội dung giữ đích Save và Undo theo tab', async ({ page }) => {
  await openEditor(page);
  expect(await drop(page, [
    { name: 'same.md', text: '# Shared' }, { name: 'same.md', text: '# Shared' }, { name: 'third.md', text: '# Third' },
  ])).toEqual([0, 1, 2]);
  await expect(tabs(page)).toHaveText(['same', 'same (2)', 'third']);
  await expect(editor(page)).toHaveValue('# Third');
  for (const [i, text] of ['# Shared', '# Shared', '# Third'].entries()) {
    await tabs(page).nth(i).click();
    await expect(editor(page)).toHaveValue(text);
    await append(page, ` edit ${i}`);
    await page.keyboard.press('Control+s');
    await expect.poll(async () => (await disk(page))[i]).toBe(`${text} edit ${i}`);
  }
  for (const [i, text] of ['# Shared', '# Shared', '# Third'].entries()) {
    await tabs(page).nth(i).click();
    await expect(editor(page)).toHaveValue(`${text} edit ${i}`);
    await editor(page).focus();
    await page.keyboard.press('Control+z');
    await expect(editor(page)).toHaveValue(text);
  }
  await expect.poll(() => disk(page)).toEqual(['# Shared edit 0', '# Shared edit 1', '# Third edit 2']);
});

test('bỏ thư mục và báo riêng file lỗi, vẫn mở file kế tiếp', async ({ page }) => {
  await openEditor(page);
  expect(await drop(page, [
    { name: 'folder', text: '', kind: 'directory' }, { name: 'denied.md', text: 'no', kind: 'unreadable' },
    { name: 'deleted.md', text: 'no', kind: 'unreadable' }, { name: 'ok.md', text: '# OK' },
  ])).toEqual([0, 1, 2, 3]);
  await expect(editor(page)).toHaveValue('# OK');
  await expect(flash(page)).toHaveText('Could not open denied.md · could not open deleted.md', { ignoreCase: true });
  await expect(tabs(page)).toHaveCount(0);
});

test('đổi tab trong lúc drop đang đọc vẫn mở đủ file trong batch', async ({ page }) => {
  await openEditor(page);
  await editor(page).fill('# Original');
  await page.keyboard.press('Alt+n');
  await expect(editor(page)).toHaveValue('');
  await editor(page).fill('# Other tab');

  await drop(page, [
    { name: 'slow.md', text: '# Slow', waitForRead: true },
    { name: 'next.md', text: '# Next' },
  ]);
  await expect.poll(() => page.evaluate(() => typeof window.releaseFileRead)).toBe('function');
  await page.keyboard.press('Alt+1');
  await expect(editor(page)).toHaveValue('# Original');
  await page.evaluate(() => window.releaseFileRead());

  await expect(editor(page)).toHaveValue('# Next');
  await page.keyboard.press('Alt+2');
  await expect(editor(page)).toHaveValue('# Slow');
  await page.keyboard.press('Alt+4');
  await expect(editor(page)).toHaveValue('# Other tab');
});

test('drop chỉ ảnh và drop hỗn hợp đều chèn ảnh vào tài liệu hiện tại', async ({ assetPage: page }) => {
  await openEditor(page);
  await editor(page).fill('# Keep\n\n');
  await append(page, '');
  expect(await drop(page, [{ name: 'photo.png', text: '', png: true }])).toEqual([0]);
  await expect(editor(page)).toHaveValue(/^# Keep\n\n!\[photo\]\(asset:[a-z0-9]+\.png\)$/);
  await append(page, '\n');
  expect(await drop(page, [
    { name: 'skip.md', text: '# Do not open' }, { name: 'second.png', text: '', png: true },
  ])).toEqual([0, 1]);
  await expect(editor(page)).toHaveValue(/^# Keep\n\n!\[photo\]\(asset:[a-z0-9]+\.png\)\n!\[second\]\(asset:[a-z0-9]+\.png\)$/);
  await expect.poll(() => page.evaluate(() => window.nativeOpenReads)).toBe(0);
  await expect(tabs(page)).toHaveCount(0);
});

test('fallback File khi thiếu API hoặc handle null, drop chữ giữ hành vi gốc', async ({ page }) => {
  await openEditor(page);
  await drop(page, [{ name: 'fallback.md', text: '# Fallback' }], false);
  await expect(editor(page)).toHaveValue('# Fallback');
  await drop(page, [{ name: 'null.md', text: '# Null', kind: 'null' }]);
  await expect(editor(page)).toHaveValue('# Null');
  await expect(tabs(page)).toHaveText(['fallback', 'null']);
  await append(page, ' edited');
  await page.keyboard.press('Control+s');
  await expect(flash(page)).toContainText(/saved in this browser/i);
  expect(await disk(page)).toEqual(['# Null']);
  expect(await editor(page).evaluate((el) => {
    const transfer = new DataTransfer();
    transfer.setData('text/plain', 'selected text');
    return el.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }));
  })).toBe(true);
});

test('launchQueue nhận trước hydrate, giữ tab cũ và mở đủ file theo thứ tự', async ({ page }) => {
  await page.goto('/privacy/');
  await page.evaluate(async () => {
    localStorage.setItem('mdprev-md', '# Active');
    localStorage.setItem('mdprev-md-name', 'active.md');
    localStorage.setItem('mdprev-md-tab', 'active');
    localStorage.setItem('mdprev-md-tabs', JSON.stringify({
      v: 1, active: 'active', closed: [],
      order: ['active', 'background'].map((id) => ({ id, name: `${id}.md`, hasFile: false, base: null })),
    }));
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('mdprev-md-tabs', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('tabs', { keyPath: 'id' });
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('tabs', 'readwrite');
        tx.objectStore('tabs').put({
          id: 'background', name: 'background.md', text: '# Restored', baseline: '# Restored',
          base: null, hasFile: false, savedFile: null, sel: { s: 0, e: 0 }, top: 0, updatedAt: 1,
        });
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
    });
  });
  await page.addInitScript(() => {
    const originalOpen = IDBFactory.prototype.open;
    const deferred: (() => void)[] = [];
    let blocked = true;
    window.releaseTabHydration = () => { blocked = false; deferred.splice(0).forEach((resume) => resume()); };
    IDBFactory.prototype.open = function (name, version) {
      const request = originalOpen.call(this, name, version);
      if (name === 'mdprev-md-tabs') request.addEventListener('success', (event) => {
        if (!blocked) return;
        event.stopImmediatePropagation();
        deferred.push(() => request.onsuccess?.call(request, event));
      });
      return request;
    };
    window.nativeOpenReads = 0;
    const disk = window.nativeOpenDisk = ['# First launch', '# Second launch'];
    const files = disk.map((_, i) => {
      const name = `launch-${i}.md`;
      return {
        kind: 'file', name,
        getFile: async () => { window.nativeOpenReads++; return new File([disk[i]!], name); },
        createWritable: async () => ({ write: async (text: string) => { disk[i] = text; }, close: async () => {}, abort: async () => {} }),
      };
    });
    Object.defineProperty(window, 'launchQueue', { value: {
      setConsumer: (consume: (params: { files: typeof files }) => void) => {
        consume({ files });
        window.nativeOpenQueued = true;
      },
    } });
  });
  await openEditor(page);
  await expect.poll(() => page.evaluate(() => window.nativeOpenQueued)).toBe(true);
  // Thả thêm file khi launch đã được nhận, trong lúc IDB vẫn chưa hydrate.
  await drop(page, [{ name: 'dropped.md', text: '# Dropped' }], false);
  await expect(editor(page)).toHaveValue('# Active');
  expect(await page.evaluate(() => window.nativeOpenReads)).toBe(0);
  await page.evaluate(() => window.releaseTabHydration());
  await expect.poll(() => page.evaluate(() => {
    const metadata = JSON.parse(localStorage.getItem('mdprev-md-tabs') ?? '{}') as { order?: { name: string }[] };
    return metadata.order?.map((entry) => entry.name);
  })).toEqual(['active.md', 'launch-0.md', 'launch-1.md', 'dropped.md', 'background.md']);
  await expect(editor(page)).toHaveValue('# Dropped');
  await page.keyboard.press('Alt+5');
  await expect(editor(page)).toHaveValue('# Restored');
  await page.keyboard.press('Alt+2');
  await expect(editor(page)).toHaveValue('# First launch');
  await append(page, ' saved');
  await page.keyboard.press('Control+s');
  await expect.poll(async () => (await disk(page))[0]).toBe('# First launch saved');
  await page.keyboard.press('Alt+3');
  await expect(editor(page)).toHaveValue('# Second launch');
  await append(page, ' saved');
  await page.keyboard.press('Control+s');
  await expect.poll(() => disk(page)).toEqual(['# First launch saved', '# Second launch saved']);
});

test('launch ở cửa sổ chỉ đọc chờ phân xử lock và không đọc handle', async ({ page, context }) => {
  await openEditor(page);
  await editor(page).fill('# Writer');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('mdprev-md'))).toBe('# Writer');
  const reader = await context.newPage();
  await reader.addInitScript(() => {
    window.nativeOpenReads = 0;
    const files = [{ name: 'held.md', getFile: async () => { window.nativeOpenReads++; return new File(['# Held'], 'held.md'); } }];
    Object.defineProperty(window, 'launchQueue', { value: {
      setConsumer: (consume: (params: { files: typeof files }) => void) => consume({ files }),
    } });
  });
  await reader.goto('/app/');
  await expect(reader.getByText('Open in another window, so read-only here.')).toBeVisible();
  await expect(flash(reader)).toContainText(/could not open held\.md.*take over first/i);
  await expect(editor(reader)).toHaveValue('# Writer');
  expect(await reader.evaluate(() => window.nativeOpenReads)).toBe(0);
});

for (const outcome of ['permission', 'not-found', 'read-abort', 'cancel'] as const) {
  test(`Open picker phản hồi đúng khi ${outcome}`, async ({ page }) => {
    await page.addInitScript((outcome) => {
      window.nativeOpenReads = 0;
      Object.defineProperty(window, 'showOpenFilePicker', { value: async () => {
        window.nativeOpenReads++;
        if (outcome === 'cancel') throw new DOMException('Cancelled', 'AbortError');
        if (outcome === 'permission') throw new DOMException('Denied', 'NotAllowedError');
        return [{ name: 'gone.md', getFile: async () => {
          throw new DOMException('Read failed', outcome === 'read-abort' ? 'AbortError' : 'NotFoundError');
        } }];
      } });
    }, outcome);
    await openEditor(page);
    await editor(page).fill('# Keep');
    await page.getByRole('button', { name: 'Open menu', exact: true }).click();
    await page.getByRole('button', { name: 'Open…', exact: true }).click();
    await expect.poll(() => page.evaluate(() => window.nativeOpenReads)).toBe(1);
    if (outcome === 'cancel') await expect(flash(page)).toHaveCount(0);
    else await expect(flash(page)).toHaveText(outcome === 'permission' ? 'Could not open file' : 'Could not open gone.md');
    await expect(editor(page)).toHaveValue('# Keep');
  });
}
