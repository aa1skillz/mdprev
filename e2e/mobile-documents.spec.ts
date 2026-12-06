import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { viewTab } from './helpers';

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

const editor = (page: Page) => page.locator('.ed-ta');
const opener = (page: Page) => page.locator('.pv-compact:not([data-phone-static])').getByRole('button', { name: /^Documents,/ });
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Documents' });
const row = (page: Page, name: string) => sheet(page).getByRole('listitem').filter({ has: page.getByText(name, { exact: true }) });
const open = async (page: Page) => {
  await opener(page).click();
  await expect(sheet(page)).toBeVisible();
};
const expectStatus = async (page: Page, label: string) => {
  const keys = page.locator('.pv-keys-done');
  const hadKeyboard = await editor(page).evaluate((el) => document.activeElement === el);
  if (hadKeyboard) await keys.click();
  await open(page);
  await expect(sheet(page).locator('.mds-status')).toHaveText(label);
  await sheet(page).getByRole('button', { name: 'Back to document' }).click();
  await expect(sheet(page)).toBeHidden();
  await expect(opener(page)).toBeFocused();
  if (hadKeyboard) await editor(page).focus();
};
const putFile = async (page: Page, name: string, source: string) => {
  await expect(editor(page)).toBeEditable();
  await page.locator('input[type=file][aria-label="Choose a Markdown file"]').setInputFiles({ name, mimeType: 'text/markdown', buffer: Buffer.from(source) });
  await expect(editor(page)).toHaveValue(source);
};
const actions = (page: Page, id: string) => row(page, id).getByRole('button', { name: /^Actions for / });

test('Documents locks the home page scroll and keeps its own list scrollable', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mdprev-md', '# Draft'));
  await page.goto('/');
  for (let n = 0; n < 10; n++) await putFile(page, `Draft ${n}.md`, `# Draft ${n}\n`);
  const before = await page.evaluate(() => { window.scrollTo({ top: 16, behavior: 'instant' }); return window.scrollY; });
  expect(before).toBeGreaterThan(0);
  await open(page);
  await page.keyboard.press('PageDown');
  await page.waitForTimeout(400); // cả native smooth scroll cũng có thời gian chạy
  expect(await page.evaluate(() => window.scrollY)).toBe(before);
  const list = sheet(page).locator('.mds-body');
  await expect(list).toHaveCSS('overflow-y', 'auto');
  await list.locator('summary').filter({ hasText: /^More$/ }).scrollIntoViewIfNeeded();
  await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await sheet(page).getByRole('button', { name: 'Back to document' }).tap();
  await expect(sheet(page)).toBeHidden();
  await expect.poll(() => page.evaluate(() => Boolean(history.state?.mdprevDocuments))).toBe(false);
  expect(await page.evaluate(() => window.scrollY)).toBe(before);
  await page.evaluate(() => window.scrollTo(0, 180));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before);
});

test('Open file reads, cancel keeps mode, status keeps the original source after reload', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'showOpenFilePicker', { value: async () => { throw new DOMException('Cancelled', 'AbortError'); } });
  });
  await page.goto('/app/');
  await page.getByRole('button', { name: 'Open a file…' }).click();
  await expect(page.getByRole('button', { name: 'Paste' })).toBeVisible();
  await expect(page.locator('.pv')).toHaveAttribute('data-sview', 'src');
  await putFile(page, 'original.md', '# Original\n');
  await expectStatus(page, 'Opened from file');
  await expect(page.locator('.pv')).toHaveAttribute('data-sview', 'pv');
  await viewTab(page, 'Edit').click();
  await editor(page).fill('# Edited\n');
  await page.locator('.pv-keys-done').click();
  await expectStatus(page, 'Edited · original file unchanged');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('mdprev-md'))).toBe('# Edited\n');
  await page.reload();
  await expectStatus(page, 'Edited · original file unchanged');
  await expect(editor(page)).toHaveValue('# Edited\n');
});

test('filter, distinguish matching filenames, rename, duplicate, close, undo and reopen by ID', async ({ page }) => {
  await page.goto('/app/');
  await putFile(page, 'README.md', '# Setup guide\n');
  await putFile(page, 'README.md', '# Meeting notes\n');
  await open(page);
  const filter = sheet(page).getByRole('searchbox', { name: 'Filter documents' });
  const openDocs = sheet(page).getByRole('heading', { name: 'Open documents' }).locator('..');
  await expect(openDocs.getByText('README.md', { exact: true })).toHaveCount(2);
  await expect(openDocs.getByText(/Setup guide · Edited/)).toBeVisible();
  await expect(openDocs.getByText(/Meeting notes · Edited/)).toBeVisible();
  await expect(openDocs.locator('[aria-current=true] .mds-current')).toHaveText('Current');
  await filter.fill('setup');
  await expect(openDocs.getByText('README.md', { exact: true })).toHaveCount(1);
  await openDocs.getByRole('button', { name: 'Actions for README.md' }).click();
  await sheet(page).getByRole('button', { name: 'Rename', exact: true }).click();
  await sheet(page).getByRole('textbox', { name: 'Document name' }).fill('Setup revised');
  await sheet(page).getByRole('button', { name: 'Rename', exact: true }).click();
  await expect(row(page, 'Setup revised.md')).toBeVisible();
  await actions(page, 'Setup revised.md').click();
  await sheet(page).getByRole('button', { name: 'Duplicate', exact: true }).click();
  await expect(row(page, 'Setup revised copy')).toContainText('Current');
  await actions(page, 'Setup revised copy').click();
  await sheet(page).getByRole('button', { name: 'Close', exact: true }).click();
  const closed = sheet(page).getByRole('heading', { name: 'Recently closed' }).locator('..');
  await expect(closed.getByText(/Setup guide · Edited/)).toBeVisible();
  await sheet(page).getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(closed).toBeHidden();
  await actions(page, 'Setup revised copy').click();
  await sheet(page).getByRole('button', { name: 'Close', exact: true }).click();
  await filter.clear();
  await actions(page, 'README.md').click();
  await sheet(page).getByRole('button', { name: 'Close', exact: true }).click();
  await expect(closed.getByRole('button', { name: 'Reopen', exact: true })).toHaveCount(2);
  await row(page, 'Setup revised copy').getByRole('button', { name: 'Reopen', exact: true }).click();
  await expect(openDocs.getByText('Setup revised copy', { exact: true })).toBeVisible();
  await expect(closed.getByText('README.md', { exact: true })).toBeVisible();
  await sheet(page).getByRole('button', { name: 'Back to document' }).click();
  await expect(editor(page)).toHaveValue('# Setup guide\n');
  await expect(opener(page)).toBeFocused();
});

test('closing the last tab creates one blank document and retains the closed tab for reload', async ({ page, browserName }) => {
  await page.goto('/app/');
  await putFile(page, 'only.md', '# Only\n');
  await open(page);
  await actions(page, 'only.md').click();
  await sheet(page).getByRole('button', { name: 'Close', exact: true }).click();
  await expect(editor(page)).toHaveValue('');
  await expect(sheet(page).getByRole('heading', { name: 'Recently closed' }).locator('..').getByText('only.md', { exact: true })).toBeVisible();
  await expect(sheet(page).getByRole('heading', { name: 'Open documents' }).locator('..').getByText('untitled.md', { exact: true })).toBeVisible();
  const length = await page.evaluate(() => history.length);
  let intercepted = false;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  // WebKit có thể dùng lại module trong bộ nhớ khi reload; Chromium cho giữ request qua lần khôi phục Read.
  if (browserName === 'chromium') await page.route('**/MobileDocuments.*.js', async (route) => {
    intercepted = true;
    await gate;
    await route.continue();
  });
  try {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('.pv')).toHaveAttribute('data-sview', 'pv');
    if (browserName === 'chromium') await expect.poll(() => intercepted).toBe(true);
  } finally {
    release();
  }
  await expect(sheet(page)).toBeVisible();
  expect(await page.evaluate(() => history.length)).toBe(length);
  await sheet(page).getByRole('button', { name: 'Reopen', exact: true }).click();
  await expect(editor(page)).toHaveValue('# Only\n');
  await expect(page.locator('.mds:modal')).toBeVisible();
  await editor(page).evaluate((el) => (el as HTMLElement).focus());
  await expect(editor(page)).not.toBeFocused();
  await expect(sheet(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.pv')).toHaveAttribute('data-sview', 'pv');
});

test('stress source and textarea identity survive Read, Edit, Documents, Back, Forward and a tab switch', async ({ page }) => {
  const stress = readFileSync('docs/mobile-v2/handoff/fixtures/stress.md', 'utf8');
  await page.goto('/app/');
  await putFile(page, 'stress.md', stress);
  await viewTab(page, 'Edit').click();
  const node = await editor(page).elementHandle();
  await viewTab(page, 'Read').click();
  await putFile(page, 'next.md', '# Next\n');
  await page.evaluate(() => history.replaceState(history.state, '', '#overview'));
  const url = page.url();
  await open(page);
  await actions(page, 'stress.md').click();
  await expect(sheet(page).getByRole('button', { name: 'Rename', exact: true })).toBeVisible();
  await page.goBack();
  await expect(sheet(page)).toBeVisible();
  await expect(sheet(page).getByRole('button', { name: 'Rename', exact: true })).toHaveCount(0);
  await page.goBack();
  await expect(sheet(page)).toBeHidden();
  await expect(opener(page)).toBeFocused();
  await page.goForward();
  await expect(sheet(page)).toBeVisible();
  await row(page, 'stress.md').getByRole('button', { name: /^stress.md / }).click();
  await expect(sheet(page)).toBeHidden();
  await expect(editor(page)).toHaveValue(stress);
  await expect(page.locator('.pv')).toHaveAttribute('data-sview', 'pv');
  await viewTab(page, 'Edit').click();
  expect(await editor(page).evaluate((el, old) => el.isSameNode(old), node)).toBe(true);
  expect(page.url()).toBe(url);
});

test('Documents handles twelve open tabs and ten closed tabs', async ({ page }) => {
  await page.goto('/app/');
  for (let n = 0; n < 12; n++) await putFile(page, `Draft ${n}.md`, `# Draft ${n}\n`);
  await open(page);
  const openDocs = sheet(page).getByRole('heading', { name: 'Open documents' }).locator('..');
  await expect(openDocs.getByRole('listitem')).toHaveCount(12);
  await actions(page, 'Draft 11.md').click();
  await sheet(page).getByRole('button', { name: 'Close others', exact: true }).click();
  await expect(openDocs.getByRole('listitem')).toHaveCount(1);
  await expect(sheet(page).getByRole('heading', { name: 'Recently closed' }).locator('..').getByRole('listitem')).toHaveCount(10);
  await expect(editor(page)).toHaveValue('# Draft 11\n');
  const toast = sheet(page).getByRole('status').filter({ hasText: 'Closed 11 tabs' });
  const reopen = toast.getByRole('button', { name: 'Reopen last tab', exact: true });
  await expect(reopen).toBeVisible();
  await reopen.click();
  await expect(openDocs.getByRole('listitem')).toHaveCount(2);
  await expect(editor(page)).toHaveValue('# Draft 10\n');
});

test('workspace read-only allows Files and blocks New until Take over', async ({ page, context }) => {
  await page.goto('/app/inspect/');
  await page.getByRole('button', { name: 'try an example' }).click();
  await page.getByRole('button', { name: 'Edit a copy' }).click();
  await expect(page.locator('.pv')).toHaveAttribute('data-ws', '1');
  const original = await editor(page).inputValue();
  const second = await context.newPage();
  await second.goto('/app/');
  await expect(second.locator('.pv-ro')).toBeVisible({ timeout: 10000 });
  await open(second);
  await expect(sheet(second).getByRole('button', { name: /New$/ })).toBeDisabled();
  await sheet(second).getByRole('button', { name: 'Files', exact: true }).click();
  await expect(second.locator('.wp')).toBeVisible();
  await expect(editor(second)).toHaveValue(original);
  await expect(editor(second)).toHaveAttribute('readonly', '');
  await second.getByRole('button', { name: 'Take over' }).click();
  await expect(second.locator('.pv-ro')).toHaveCount(0);
  await expect(editor(page)).toHaveValue(original);
  await open(second);
  await expect(sheet(second).getByRole('button', { name: /New$/ })).toBeEnabled();
  await sheet(second).getByRole('button', { name: /New$/ }).click();
  await expect(second.getByRole('textbox', { name: /New file path|Path/i })).toBeVisible();
});

test('File ở 360px rút gọn tên dài và giữ đuôi tệp', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/app/');
  const name = 'longer-notes-for-better-meetings-and-follow-up-actions.md';
  await putFile(page, name, '# Draft\n');
  await expect(opener(page)).toHaveAccessibleName(`Documents, ${name}, saved`);
  await page.getByRole('button', { name: 'File and view', exact: true }).click();
  const title = page.getByRole('dialog', { name: 'File', exact: true }).locator('.pv-phone-filename');
  await expect(title).toHaveText(name);
  await expect(title).toBeVisible();
  expect(await title.evaluate((el) => {
    const stem = el.querySelector('span')!;
    if (stem.scrollWidth <= stem.clientWidth || getComputedStyle(stem).textOverflow !== 'ellipsis') return false;
    const extension = document.createRange();
    extension.selectNode(el.lastChild!);
    return extension.getBoundingClientRect().right <= el.getBoundingClientRect().right + 1;
  })).toBe(true);
});

for (const width of [640, 641, 899, 900]) {
  test(`header placement at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.addInitScript(() => localStorage.setItem('mdprev-md', '# Boundary\n'));
    await page.goto('/app/');
    const compact = width === 640;
    const header = page.locator('.appbar');
    await expect(header).toHaveCount(1);
    await expect(header.locator('.pv-compact-title')).toHaveCount(compact ? 1 : 0);
    if (compact) {
      await expect(page.locator('.pv-bar')).toHaveCount(0);
      expect((await header.boundingBox())!.height).toBe(48);
    } else {
      await expect(page.locator('.pv-bar .pv-title')).toBeVisible();
      const file = page.getByRole('button', { name: 'File menu', exact: true });
      const inside = await file.evaluate((el) => Boolean(el.closest('.appbar')));
      expect(inside).toBe(width >= 900);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

async function seedTabs(page: Page, documents: Record<string, string>, names: Record<string, string> = {}) {
  await page.goto('/privacy/');
  await page.evaluate(async ({ documents, names }) => {
    const tabs = Object.entries(documents).map(([id, text]) => ({
      id, name: names[id] ?? id + '.md', text, baseline: text, savedFile: null,
      base: null, sel: { s: 0, e: 0 }, top: 0, updatedAt: Date.now(), hasFile: false, view: 'src',
    }));
    const first = tabs[0]!;
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('mdprev-md-tabs', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('tabs', { keyPath: 'id' });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('tabs', 'readwrite');
      for (const tab of tabs) tx.objectStore('tabs').put(tab);
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
    db.close();
    const order = tabs.map(({ id, name, hasFile, base, view }) => ({ id, name, hasFile, base, view }));
    localStorage.setItem('mdprev-md-tabs', JSON.stringify({ v: 1, order, active: first.id, closed: [] }));
    localStorage.setItem('mdprev-md', first.text);
    localStorage.setItem('mdprev-md-name', first.name);
    localStorage.setItem('mdprev-md-tab', first.id);
  }, { documents, names });
}

async function delayTabRead(page: Page, id: string) {
  await page.addInitScript((id) => {
    const get = IDBObjectStore.prototype.get;
    let held = 0;
    let released = false;
    window.addEventListener('release-tab-read', () => { released = true; });
    IDBObjectStore.prototype.get = function (key) {
      const request = get.call(this, key);
      if (this.transaction.db.name !== 'mdprev-md-tabs' || key !== id || released) return request;
      const tx = this.transaction;
      Object.defineProperty(tx, 'oncomplete', {
        set(callback: (event: Event) => void) {
          tx.addEventListener('complete', (event) => {
            if (released) callback(event);
            else {
              document.documentElement.dataset['tabReadsHeld'] = String(++held);
              window.addEventListener('release-tab-read', () => callback(event), { once: true });
            }
          }, { once: true });
        },
      });
      return request;
    };
  }, id);
}

test('closing a second tab during hydration preserves the new active successor', async ({ page }) => {
  await seedTabs(page, { a: '# Alpha', b: '# Bravo', c: '# Charlie' });
  await delayTabRead(page, 'b');
  await page.goto('/app/');
  await open(page);
  await actions(page, 'a.md').click();
  await sheet(page).getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-tab-reads-held', '2');
  await actions(page, 'b.md').click();
  await sheet(page).getByRole('button', { name: 'Close', exact: true }).click();
  await page.evaluate(() => window.dispatchEvent(new Event('release-tab-read')));
  await expect(row(page, 'c.md').getByRole('button', { name: /^c.md / })).toHaveAttribute('aria-current', 'true');
  await expect(editor(page)).toHaveValue('# Charlie');
  await page.reload();
  await expect(editor(page)).toHaveValue('# Charlie');
});

test('a slow tab selection cannot override the latest selection', async ({ page }) => {
  await seedTabs(page, { a: '# Alpha', b: '# Bravo', c: '# Charlie' });
  await delayTabRead(page, 'b');
  await page.goto('/app/');
  await open(page);
  await row(page, 'b.md').getByRole('button', { name: /^b.md$/ }).click();
  await expect(page.locator('html')).toHaveAttribute('data-tab-reads-held', '2');
  await row(page, 'c.md').getByRole('button', { name: /^c.md$/ }).click();
  await expect(editor(page)).toHaveValue('# Charlie');
  await page.evaluate(async () => {
    window.dispatchEvent(new Event('release-tab-read'));
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
  });
  await expect(editor(page)).toHaveValue('# Charlie');
});

for (const storage of ['metadata', 'IndexedDB']) {
  test(`failed ${storage} write is reported and the draft can be downloaded and retried`, async ({ page }) => {
    await seedTabs(page, { a: '# Alpha', b: '# Bravo' });
    await page.goto('/app/');
    await expect(editor(page)).toBeEditable();
    const status = page.locator('.pv-documents-go');
    await expectStatus(page, 'In this browser only');
    await page.evaluate((storage) => {
      let blocked = true;
      window.addEventListener('allow-tab-save', () => { blocked = false; });
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (blocked && storage === 'metadata' && key === 'mdprev-md-tabs') throw new DOMException('full', 'QuotaExceededError');
        setItem.call(this, key, value);
      };
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value, key) {
        const request = put.call(this, value, key);
        if (blocked && storage === 'IndexedDB' && this.transaction.db.name === 'mdprev-md-tabs' && value.text === '# Edited Alpha') {
          this.transaction.abort();
        }
        return request;
      };
    }, storage);
    await editor(page).fill('# Edited Alpha');
    const warning = page.getByRole('alert').filter({ hasText: /Not saved.*browser storage/i });
    await expect(warning).toBeVisible();
    await expect(editor(page)).toBeFocused();
    const downloadEvent = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download copy' }).click();
    const download = await downloadEvent;
    expect(readFileSync((await download.path())!, 'utf8')).toBe('# Edited Alpha');
    await expect.poll(() => page.evaluate(() => localStorage.getItem('mdprev-md'))).toBe('# Edited Alpha');
    await page.locator('.pv-keys-done').click();
    await expect(status).toHaveAccessibleName(/, not saved$/);
    await expect(status.locator('.pv-save-dot')).toHaveAttribute('data-unsaved', '');
    if (storage === 'metadata') await page.evaluate(() => window.dispatchEvent(new Event('allow-tab-save')));
    await open(page);
    await row(page, 'b.md').getByRole('button', { name: /^b.md / }).click();
    await expect(editor(page)).toHaveValue('# Bravo');
    await expectStatus(page, 'In this browser only');
    if (storage === 'IndexedDB') {
      await page.locator('.pv-keys-done').click();
      await open(page);
      await row(page, 'a.md').getByRole('button', { name: /^a.md / }).click();
      await expect(status).toHaveAttribute('aria-label', /, not saved$/);
      await expect(status.locator('.pv-save-dot')).toHaveAttribute('data-unsaved', '');
      await expect(editor(page)).toHaveValue('# Edited Alpha');
      await page.evaluate(() => window.dispatchEvent(new Event('allow-tab-save')));
      await page.locator('.pv-keys-done').click();
      await open(page);
      await row(page, 'b.md').getByRole('button', { name: /^b.md / }).click();
    }
    await expect.poll(() => page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('mdprev-md-tabs', 1);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        return await new Promise<string>((resolve, reject) => {
          const request = db.transaction('tabs').objectStore('tabs').get('a');
          request.onsuccess = () => resolve(request.result?.text);
          request.onerror = () => reject(request.error);
        });
      } finally { db.close(); }
    })).toBe('# Edited Alpha');
    await page.reload();
    await expect(editor(page)).toHaveValue('# Bravo');
    await open(page);
    await row(page, 'a.md').getByRole('button', { name: /^a.md / }).click();
    await expect(editor(page)).toHaveValue('# Edited Alpha');
    await expectStatus(page, 'In this browser only');
  });
}

for (const allow of [true, false]) {
  test(`clipboard completion after switching to a blank tab is ignored (allowed: ${allow})`, async ({ page }) => {
    await seedTabs(page, { a: '', b: '' });
    await page.addInitScript((allow) => {
      Object.defineProperty(navigator, 'clipboard', { value: {
        readText: () => new Promise<string>((resolve, reject) => {
          window.addEventListener('finish-clipboard', () => {
            if (allow) resolve('# Wrong tab');
            else reject(new DOMException('Denied', 'NotAllowedError'));
          }, { once: true });
        }),
      } });
    }, allow);
    await page.goto('/app/');
    await page.getByRole('button', { name: 'Paste', exact: true }).click();
    // The keyboard shortcut switches documents while both are still empty.
    await page.keyboard.press('Alt+PageDown');
    await expect.poll(() => page.evaluate(() => localStorage.getItem('mdprev-md-tab'))).toBe('b');
    await expect(page.getByRole('button', { name: 'Paste', exact: true })).toBeVisible();
    await page.evaluate(async () => {
      window.dispatchEvent(new Event('finish-clipboard'));
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
    });
    await expect(editor(page)).toHaveValue('');
    await expect(page.locator('.pv-phone-flash')).not.toHaveText('Nhấn giữ trong ô soạn rồi chọn Dán');
  });
}

test('an edited URL copy retains its source label through reload and reversion', async ({ page }) => {
  const url = 'https://raw.githubusercontent.com/owner/repo/main/remote.md';
  await page.route(url, (route) => route.fulfill({ contentType: 'text/plain', body: '# Remote' }));
  await seedTabs(page, { a: '# Alpha' });
  await page.goto('/app/');
  await open(page);
  await sheet(page).getByText('More', { exact: true }).click();
  await sheet(page).getByRole('button', { name: 'Open URL…' }).click();
  await page.locator('.pv-urldlg input').fill(url);
  await page.locator('.pv-urldlg input').press('Enter');
  await expect(editor(page)).toHaveValue('# Remote');
  await expectStatus(page, 'From URL');
  await editor(page).fill('# Edited remote');
  await page.locator('.pv-keys-done').click();
  await expectStatus(page, 'From URL · edited copy here');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('mdprev-md'))).toBe('# Edited remote');
  await page.reload();
  await expectStatus(page, 'From URL · edited copy here');
  await editor(page).fill('# Remote');
  await page.locator('.pv-keys-done').click();
  await expectStatus(page, 'From URL');
});
