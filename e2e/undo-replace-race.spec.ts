import { expect, test, type Page } from '@playwright/test';
import type { UndoRec } from '../src/lib/studio/undo-log';
import { fileMenu, openPhoneOutput, ready, viewTab } from './helpers';

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });

const editor = (page: Page) => page.locator('.ed-ta');
const title = (page: Page) => page.locator('.pv-documents-go');
const toastUndo = (page: Page) => page.locator('.pv-toast').getByRole('button', { name: 'Undo', exact: true });

async function dismissKeys(page: Page) {
  const done = page.locator('.pv-keys-done');
  if (await done.isVisible()) await done.tap();
}

async function documents(page: Page) {
  await dismissKeys(page);
  await page.getByRole('button', { name: /^Documents,/ }).tap();
  return page.getByRole('dialog', { name: 'Documents' });
}

async function switchTab(page: Page, name: string) {
  const sheet = await documents(page);
  await sheet.getByRole('button', { name: new RegExp('^' + name.replace('.', '\\.')) }).tap();
  await expect(title(page)).toHaveAttribute('aria-label', new RegExp('^Documents, ' + name.replace('.', '\\.') + ','));
  await expect(sheet).toBeHidden();
}

function readLog(holder: Page, id: string) {
  return holder.evaluate((key) => new Promise<UndoRec | undefined>((resolve, reject) => {
    const open = indexedDB.open('mdprev-md-undo');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('logs');
      const read = tx.objectStore('logs').get(key);
      tx.oncomplete = () => { db.close(); resolve(read.result); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  }), id);
}

async function holdLogWrites(holder: Page) {
  // A second page shares the origin's actual IndexedDB. Its readwrite transaction
  // blocks the editor's readonly transaction across reload without patching IDB.
  await holder.evaluate(() => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('mdprev-md-undo');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('logs', 'readwrite');
      const logs = tx.objectStore('logs');
      let held = true;
      window.addEventListener('release-undo-transaction', () => { held = false; }, { once: true });
      const keepAlive = () => {
        const read = logs.get('probe');
        read.onsuccess = () => {
          resolve();
          if (held) keepAlive();
        };
      };
      tx.oncomplete = () => db.close();
      tx.onabort = () => { db.close(); reject(tx.error); };
      keepAlive();
    };
  }));
  return () => holder.evaluate(() => window.dispatchEvent(new Event('release-undo-transaction')));
}

async function seedJournal(page: Page) {
  await page.addInitScript(() => {
    let writes = 0;
    const file = (name: string) => ({
      name,
      getFile: async () => new File(['A'], name),
      queryPermission: async () => 'granted',
      createWritable: async () => ({
        write: async (value: string) => {
          const shown = document.querySelector<HTMLTextAreaElement>('.ed-ta')?.value;
          document.body.dataset.lastWrite = JSON.stringify([++writes, name, value, shown]);
        },
        close: async () => {},
      }),
    });
    let next = 0;
    Object.assign(window, {
      showOpenFilePicker: async () => [file(['other.md', 'journal.md'][next++]!)],
      showSaveFilePicker: async () => file('journal.md'),
    });
    Object.defineProperty(navigator, 'clipboard', { value: {
      readText: async () => {
        setTimeout(() => { document.body.dataset.clipboardRead = 'true'; }, 0);
        return 'clipboard';
      },
    } });
  });
  await page.goto('/app/');
  await ready(page);
  await page.getByRole('button', { name: 'Open a file…', exact: true }).tap();
  await expect(title(page)).toHaveAttribute('aria-label', /^Documents, other\.md,/);
  await (await documents(page)).getByRole('button', { name: 'Open file…', exact: true }).tap();
  await expect(title(page)).toHaveAttribute('aria-label', /^Documents, journal\.md,/);
  await viewTab(page, 'Edit').tap();
  await expect(editor(page)).toHaveValue('A');
  await editor(page).selectText();
  await page.keyboard.insertText('B');
  await expect(editor(page)).toHaveValue('B');
  await dismissKeys(page);

  const holder = await page.context().newPage();
  await holder.goto('/privacy/');
  const id = await page.evaluate(() => localStorage.getItem('mdprev-md-tab')!);
  await expect.poll(async () => (await readLog(holder, id))?.idx).toBe(1);
  return { holder, id };
}

async function reloadWithHeldLog(page: Page, holder: Page) {
  const release = await holdLogWrites(holder);
  await page.reload();
  await ready(page);
  await expect(editor(page)).toHaveValue('B');
  return release;
}

async function beginReplace(page: Page) {
  await dismissKeys(page);
  await fileMenu(page).tap();
  await page.getByRole('button', { name: 'Paste (replace with clipboard)', exact: true }).tap();
  await expect(page.locator('body')).toHaveAttribute('data-clipboard-read', 'true');
}

async function replaySequence(page: Page) {
  const states = [];
  for (const [key, value] of [['Control+z', 'A'], ['Control+z', 'A'], ['Control+Shift+z', 'B'], ['Control+Shift+z', 'B']]) {
    await editor(page).press(key);
    await expect(editor(page)).toHaveValue(value);
    states.push(await editor(page).inputValue());
  }
  return states;
}

test('Replace toast matches tab switch undo and redo while IndexedDB is busy after reload', async ({ page }) => {
  const { holder, id } = await seedJournal(page);
  const releaseSwitch = await reloadWithHeldLog(page, holder);
  await switchTab(page, 'other.md');
  await switchTab(page, 'journal.md');
  await releaseSwitch();
  const switched = await replaySequence(page);
  await dismissKeys(page);
  await expect.poll(async () => (await readLog(holder, id))?.idx).toBe(1);

  const releaseReplace = await reloadWithHeldLog(page, holder);
  await beginReplace(page);
  await releaseReplace();
  await expect(editor(page)).toHaveValue('clipboard');
  await toastUndo(page).tap();
  await expect(editor(page)).toHaveValue('B');
  expect(await replaySequence(page)).toEqual(switched);
});

test('Replace timeout restores the file with a fresh native stack and preserves the stored log', async ({ page }) => {
  const { holder, id } = await seedJournal(page);
  const persisted = await readLog(holder, id);
  const release = await reloadWithHeldLog(page, holder);
  // File handles are session-only. Reattach a writable handle while the log is blocked.
  await fileMenu(page).tap();
  await page.getByRole('button', { name: 'Save as', exact: true }).tap();
  await expect(page.locator('body')).toHaveAttribute('data-last-write', '[1,"journal.md","B","B"]');
  await beginReplace(page);
  await expect(editor(page)).toHaveValue('clipboard');
  await release();
  expect(await readLog(holder, id)).toEqual(persisted);

  await toastUndo(page).tap();
  await expect(editor(page)).toHaveValue('B');
  await expect(title(page)).toHaveAttribute('aria-label', /^Documents, journal\.md,/);
  for (const key of ['Control+z', 'Control+Shift+z']) {
    await editor(page).press(key);
    await expect(editor(page)).toHaveValue('B');
  }
  await dismissKeys(page);
  await openPhoneOutput(page);
  const output = page.getByRole('dialog', { name: 'Output' });
  await expect(output.getByText(/Saved to file/)).toBeVisible();
  await output.getByRole('button', { name: 'Save to file', exact: true }).tap();
  await expect(page.locator('body')).toHaveAttribute('data-last-write', '[2,"journal.md","B","B"]');
  await switchTab(page, 'other.md');
  await switchTab(page, 'journal.md');
  expect(await readLog(holder, id)).toEqual(persisted);
});

test('Replace is cancelled if the editor changes while waiting for the stored log', async ({ page }) => {
  const { holder } = await seedJournal(page);
  const release = await reloadWithHeldLog(page, holder);
  await page.clock.install();
  await beginReplace(page);
  await editor(page).selectText();
  await page.keyboard.insertText('C');
  await release();
  await page.clock.runFor(1501);
  await expect(editor(page)).toHaveValue('C');
  await expect(toastUndo(page)).toHaveCount(0);
});
