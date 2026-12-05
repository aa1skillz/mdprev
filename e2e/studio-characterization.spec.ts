import { readFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { exportMenu, fileMenu, inspectorTab, openInspector, openPhoneKeySheet, ready, viewTab } from './helpers';

const first = '# Trail map\n\nFollow the river.';
const second = '# Packing list\n\nBring a compass.';
const editor = (page: Page) => page.locator('.ed-ta');
const preview = (page: Page) => page.locator('.pv-out');

async function open(page: Page, text = first, width = 1440) {
  await page.setViewportSize({ width, height: 850 });
  await page.addInitScript((initial) => {
    if (localStorage.getItem('mdprev-md') === null) localStorage.setItem('mdprev-md', initial);
  }, text);
  await page.goto('/app/');
  await ready(page);
}

test('global keys are literal in the editor, while Ctrl+/ opens the palette there', async ({ page }) => {
  await open(page);
  const source = editor(page);
  const palette = page.getByRole('dialog', { name: 'Command palette' });
  const help = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
  const theme = page.locator('html');
  const original = await theme.getAttribute('data-theme');
  await source.press('Control+End');
  await source.pressSequentially('/?dfhn');
  expect(await theme.getAttribute('data-theme')).toBe(original);
  await expect(source).toHaveValue(first + '/?dfhn');
  await source.press('Control+/');
  await expect(palette).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(palette).toBeHidden();

  await viewTab(page, 'Read').click();
  await page.keyboard.press('/');
  await expect(palette).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.press('?');
  await expect(help).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(help).toBeHidden();
  await page.keyboard.press('d');
  await expect(theme).toHaveAttribute('data-theme', original === 'dark' ? 'light' : 'dark');
});

test('Edit, Split and Read expose their panes and resume after a Zen session', async ({ page }) => {
  await open(page);
  for (const mode of ['Edit', 'Split', 'Read'] as const) {
    await viewTab(page, mode).click();
    await expect(editor(page)).toBeVisible({ visible: mode !== 'Read' });
    await expect(preview(page)).toBeVisible({ visible: mode !== 'Edit' });
    await viewTab(page, mode).focus();
    await page.keyboard.press('f');
    const face = page.locator('.zc-mode button[aria-pressed=true]');
    const writing = mode === 'Edit';
    await expect(face).toHaveText(writing ? 'Write' : 'Read');
    await expect(writing ? editor(page) : preview(page)).toBeFocused();
    await page.keyboard.press('Alt+v');
    await expect(face).toHaveText(writing ? 'Read' : 'Write');
    await page.keyboard.press('Escape');
    await expect(viewTab(page, mode)).toHaveAttribute('aria-pressed', 'true');
    await expect(editor(page)).toHaveValue(first);
  }
});

test('one Ctrl+Z undoes all typing immediately after jumping to the last line', { tag: '@serial' }, async ({ page }) => {
  await open(page);
  const source = editor(page);
  const gutter = page.locator('.ed-gutwin');
  const firstRow = await gutter.locator('.cur').elementHandle();
  await source.press('Control+End');
  await source.pressSequentially('North.');
  await expect(source).toHaveValue(first + 'North.');
  await source.press('Control+z');
  await expect(source).toHaveValue(first);
  await expect(gutter.locator('.cur')).toHaveText('3');
  // Depending on when selectionchange arrives, rebuilding the gutter can split native undo after the first key.
  expect(await firstRow.evaluate((row) => row.isConnected)).toBe(true);
});

test('typing a heading marker keeps the whole run in one native undo in Split', { tag: '@serial' }, async ({ page }) => {
  await open(page, 'Trail map');
  const source = editor(page);
  await expect(preview(page).locator('.md-doc p')).toHaveText('Trail map');
  await source.press('Control+Home');
  await source.pressSequentially('# ');
  await expect(preview(page).locator('.md-doc h1')).toHaveText('Trail map');
  await source.pressSequentially('New ');
  await expect(source).toHaveValue('# New Trail map');
  await source.press('Control+z');
  await expect(source).toHaveValue('Trail map');
  await source.press('Control+Shift+z');
  await expect(source).toHaveValue('# New Trail map');
});

test('Split preview rendering between keystrokes keeps them in one native undo', { tag: '@serial' }, async ({ page }) => {
  await open(page, 'Trail map');
  const source = editor(page);
  const paragraph = preview(page).locator('.md-doc p');
  await expect(viewTab(page, 'Split')).toHaveAttribute('aria-pressed', 'true');
  await expect(paragraph).toHaveText('Trail map');
  await source.press('Control+End');
  await page.keyboard.type(' N');
  await expect(paragraph).toHaveText('Trail map N');
  await page.keyboard.type('orth.');
  await expect(source).toHaveValue('Trail map North.');
  await page.keyboard.press('Control+z');
  await expect(source).toHaveValue('Trail map');
  await page.keyboard.press('Control+Shift+z');
  await expect(source).toHaveValue('Trail map North.');
});

const diagram = '```mermaid\ngraph TD; A[Start]-->B[End]\n```';
for (const block of [
  { name: 'broken image', markdown: '![Missing map](/missing-map.png)', selector: '.img-broken', count: 1 },
  { name: 'Mermaid diagram', markdown: diagram + '\n\n' + diagram, selector: 'figure.mermaid svg', count: 2 },
]) {
  test(`Split keeps an unchanged ${block.name} and preserves the native undo group`, { tag: '@serial' }, async ({ page }) => {
    if (block.name === 'broken image') await page.route('**/missing-map.png', (route) => route.fulfill({ status: 404 }));
    const text = block.markdown + '\n\nTrail map';
    await open(page, text);
    const source = editor(page);
    const rendered = preview(page).locator(block.selector);
    const paragraph = preview(page).locator('.md-doc p').last();
    await expect(rendered).toHaveCount(block.count, { timeout: 15_000 });
    const originals = await rendered.elementHandles();
    await source.press('Control+End');
    await page.keyboard.type(' N');
    await expect(paragraph).toHaveText('Trail map N');
    await page.keyboard.type('orth.');
    await expect(source).toHaveValue(text + ' North.');
    await page.keyboard.press('Control+z');
    await expect(source).toHaveValue(text);
    for (const original of originals) expect(await original.evaluate((node) => node.isConnected)).toBe(true);
    await page.keyboard.press('Control+Shift+z');
    await expect(source).toHaveValue(text + ' North.');
  });
}

test('redo survives leaving an undone tab inactive across reload', { tag: '@serial' }, async ({ page }) => {
  await open(page);
  const source = editor(page);
  await source.press('Control+End');
  await source.pressSequentially(' North.');
  await source.press('Control+z');
  await expect(source).toHaveValue(first);
  await source.press('Alt+n');
  await expect(source).toHaveValue('');
  await source.fill(second);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('mdprev-md'))).toBe(second);
  await page.reload();
  await ready(page);
  await expect(source).toHaveValue(second);
  await page.keyboard.press('Alt+1');
  await expect(source).toHaveValue(first);
  await source.press('Control+Shift+z');
  await expect(source).toHaveValue(first + ' North.');
  await source.press('Control+z');
  await expect(source).toHaveValue(first);
  await source.press('Alt+2');
  await expect(source).toHaveValue(second);
});

async function holdUndoRead(page: Page) {
  await open(page);
  const source = editor(page);
  const tabId = await page.evaluate(() => localStorage.getItem('mdprev-md-tab'));
  expect(tabId).toBeTruthy();
  await source.press('Control+End');
  await source.pressSequentially(' North.');
  await source.press('Control+z');
  await expect(source).toHaveValue(first);
  await source.press('Alt+n');
  await expect(source).toHaveValue('');
  await source.fill(second);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('mdprev-md'))).toBe(second);
  await page.reload();
  await ready(page);
  await expect(source).toHaveValue(second);

  // Keep only the target tab's real IndexedDB completion pending until after the keystroke.
  await page.evaluate((id) => {
    const reads = new WeakSet<IDBTransaction>();
    const get = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get = function (key) {
      if (this.transaction.db.name === 'mdprev-md-undo' && key === id) reads.add(this.transaction);
      return get.call(this, key);
    };
    const complete = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, 'oncomplete')!;
    Object.defineProperty(IDBTransaction.prototype, 'oncomplete', {
      ...complete,
      set(this: IDBTransaction, fn: IDBTransaction['oncomplete']) {
        if (!reads.has(this) || !fn) { complete.set!.call(this, fn); return; }
        complete.set!.call(this, (ev: Event) => {
          document.addEventListener('release-undo-read', () => fn.call(this, ev), { once: true });
          document.documentElement.dataset['undoReadHeld'] = 'true';
        });
      },
    });
  }, tabId);
  await page.keyboard.press('Alt+1');
  await expect(source).toHaveValue(first);
  await expect(page.locator('html')).toHaveAttribute('data-undo-read-held', 'true');
  await source.press('Control+Shift+z');
  await expect(source).toHaveValue(first);
}

test('redo pressed while loading undo history for a restored tab runs after the read', { tag: '@serial' }, async ({ page }) => {
  await holdUndoRead(page);
  const source = editor(page);
  await page.evaluate(() => document.dispatchEvent(new Event('release-undo-read')));
  await expect(source).toHaveValue(first + ' North.');
  await source.press('Control+z');
  await expect(source).toHaveValue(first);
});

for (const expired of [false, true]) {
  test(`queued Redo ${expired ? 'expires before refocus' : 'runs on refocus after the undo read'}`, { tag: '@serial' }, async ({ page }) => {
    await holdUndoRead(page);
    const source = editor(page);
    const file = fileMenu(page);
    await file.focus();
    await page.evaluate(() => document.dispatchEvent(new Event('release-undo-read')));
    await expect(file).toBeFocused();
    await expect(source).toHaveValue(first);
    if (expired) await page.waitForTimeout(2100);
    await source.focus();
    if (expired) {
      await expect(source).toHaveValue(first);
      await source.press('Control+Shift+z');
    }
    await expect(source).toHaveValue(first + ' North.');
  });
}

test('queued Redo expires if IndexedDB stays pending while the editor is focused', { tag: '@serial' }, async ({ page }) => {
  await holdUndoRead(page);
  const source = editor(page);
  await expect(source).toBeFocused();
  await page.waitForTimeout(2100);
  await page.evaluate(() => document.dispatchEvent(new Event('release-undo-read')));
  await expect(source).toHaveValue(first);
  await source.press('Control+Shift+z');
  await expect(source).toHaveValue(first + ' North.');
});

test('Split reconnects source and preview after scrolling them independently', async ({ page }) => {
  const doc = Array.from({ length: 100 }, (_, i) => '## Stop ' + i + '\n\nDirections for stop ' + i).join('\n\n');
  await open(page, doc);
  await viewTab(page, 'Split').click();
  const sync = page.getByRole('button', { name: 'Sync scroll' });
  await expect(sync).toHaveAttribute('aria-pressed', 'true');
  const source = editor(page);
  const out = preview(page);
  const initial = out.getByRole('heading', { name: 'Stop 20', exact: true });
  await initial.evaluate(el => el.scrollIntoView({ block: 'start' }));
  await expect.poll(() => source.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  const sourceTop = await source.evaluate(el => el.scrollTop);
  await sync.click();
  await expect(sync).toHaveAttribute('aria-pressed', 'false');
  const stop = out.getByRole('heading', { name: 'Stop 65', exact: true });
  await stop.evaluate(el => el.scrollIntoView({ block: 'start' }));
  await expect(stop).toBeInViewport();
  // Let the 150 ms feedback guard from the preview-driven scroll expire before reversing direction.
  await page.waitForTimeout(200);
  await expect(source).toHaveJSProperty('scrollTop', sourceTop);
  await sync.click();
  await expect(sync).toHaveAttribute('aria-pressed', 'true');
  await expect(initial).toBeInViewport();
  await expect(stop).not.toBeInViewport();
});

test('Inspector Outline tracks the active document when switching tabs and reloading', async ({ page }) => {
  await open(page);
  const panel = await openInspector(page, 'Outline');
  const items = panel.getByRole('tabpanel').locator('.pv-ol');
  await expect(items).toHaveText([/Trail map/]);
  await page.keyboard.press('Alt+n');
  await editor(page).fill(second);
  await expect(items).toHaveText([/Packing list/]);
  await page.keyboard.press('Alt+1');
  await expect(items).toHaveText([/Trail map/]);
  await inspectorTab(page, 'Properties').click();
  await page.reload();
  await expect(inspectorTab(page, 'Properties')).toHaveAttribute('aria-selected', 'true');
  await inspectorTab(page, 'Outline').click();
  await expect(items).toHaveText([/Trail map/]);
});

test('File clear and toast Undo restore the active tab, Recent exports the saved source', async ({ page }) => {
  await open(page);
  const source = editor(page);
  await source.press('Control+s');
  await source.press('Alt+n');
  await source.fill(second);
  await fileMenu(page).click();
  await page.getByRole('button', { name: 'Clear document', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Clear document' }).click();
  await expect(source).toHaveValue('');
  const toast = page.getByRole('status').filter({ hasText: 'Cleared the document' });
  await toast.getByRole('button', { name: 'Undo' }).click();
  await expect(source).toHaveValue(second);
  await expect(toast).toBeHidden();
  await page.getByRole('button', { name: 'Open menu' }).click();
  await page.getByRole('button', { name: /^Trail map/ }).click();
  await expect(source).toHaveValue(first);
  await exportMenu(page).click();
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: /Download Markdown/ }).click();
  const file = await downloaded;
  expect(file.suggestedFilename()).toBe('trail-map.md');
  expect(await readFile((await file.path())!, 'utf8')).toBe(first);
});

for (const key of ['h', 'n']) {
  test('Read replays ' + key + ' once when Notes finishes loading', async ({ page }) => {
    await open(page);
    await viewTab(page, 'Read').click();
    const notesChunk = /\/ReadNotes\.[^/]+\.js$/;
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    await page.route(notesChunk, async route => {
      await gate;
      await route.continue();
    });
    const request = page.waitForRequest(notesChunk);
    const quote = 'Follow the river.';
    await preview(page).getByText(quote, { exact: true }).evaluate(el => {
      const range = document.createRange();
      range.selectNodeContents(el);
      getSelection()!.removeAllRanges();
      getSelection()!.addRange(range);
    });
    try {
      await request;
      await page.keyboard.press(key);
      await expect(page.getByRole('toolbar', { name: 'Highlight selection' })).toBeHidden();
    } finally {
      release();
    }
    const dialog = page.getByRole('dialog', { name: 'Note' });
    if (key === 'n') {
      await expect(dialog.getByRole('textbox')).toBeFocused();
      await dialog.getByRole('textbox').fill('Check the bridge');
      await dialog.getByRole('button', { name: 'Done' }).click();
    }
    await expect.poll(() => page.evaluate(() =>
      [...(CSS.highlights.get('mdprev-note-1') ?? [])].map(range => range.toString())
    )).toEqual([quote]);
    await expect(dialog).toBeHidden();
    const panel = await openInspector(page, 'Notes');
    await expect(panel.locator('.pv-note q')).toHaveText([quote]);
    if (key === 'n') await expect(panel.locator('.pv-note')).toContainText('Check the bridge');
  });
}

test('640px Markdown keys format the selection, Done blurs, and 641px uses the toolbar', async ({ page }) => {
  await open(page, 'compass', 640);
  const source = editor(page);
  await source.press('Control+a');
  const keys = page.locator('.pv-keys');
  const sheet = await openPhoneKeySheet(page, 'Markdown');
  await sheet.getByRole('button', { name: 'Bold', exact: true }).click();
  await expect(source).toHaveValue('**compass**');
  await expect(source).toBeFocused();
  await keys.getByRole('button', { name: 'Done editing' }).click();
  await expect(source).not.toBeFocused();
  await expect(keys).toBeHidden();
  await page.setViewportSize({ width: 641, height: 850 });
  await source.focus();
  await expect(page.getByRole('toolbar', { name: 'Formatting' })).toBeVisible();
  await expect(keys).toBeHidden();
});

const center = (locator: Locator) => locator.evaluate(el => {
  const box = el.getBoundingClientRect();
  return box.left + box.width / 2;
});

test('900px centers the mode group, then Split aligns with the divider on desktop', async ({ page }) => {
  await open(page, first, 900);
  await viewTab(page, 'Read').click();
  const group = page.getByRole('group', { name: 'View mode' });
  await expect(viewTab(page, 'Split')).toBeHidden();
  await expect.poll(async () => Math.abs(await center(group) - await center(preview(page)))).toBeLessThanOrEqual(8);
  await page.setViewportSize({ width: 1280, height: 850 });
  await openInspector(page, 'Outline');
  await viewTab(page, 'Split').click();
  await expect.poll(async () => Math.abs(await center(viewTab(page, 'Split')) - await center(page.locator('.pv-sep')))).toBeLessThanOrEqual(8);
});
