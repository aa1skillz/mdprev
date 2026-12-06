import { expect, test } from '@playwright/test';
import { enterZen, fileMenu, openPhoneKeySheet, openPhoneOutput, ready, viewTab } from './helpers';

const clip = '  # Nhật ký\n\n- một dòng 🌱\n';
const draft = '# Reader\n\n' + 'A line in the field notebook.\n\n'.repeat(120);

for (const [width, height] of [[360, 740], [390, 844]] as const) test.describe(`${width}×${height}`, () => {
  test.use({ viewport: { width, height }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });

  test('Welcome Paste reads once on the static click and creates one native Undo', async ({ page }) => {
    await page.addInitScript((text) => {
      let calls = 0;
      Object.defineProperty(navigator, 'clipboard', { value: { readText: () => {
        document.documentElement.dataset.reads = String(++calls);
        if (!navigator.userActivation.isActive) throw new DOMException('No activation', 'NotAllowedError');
        return new Promise<string>((resolve) => {
          window.addEventListener('finish-paste', () => resolve(text), { once: true });
        });
      } } });
    }, clip);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    await page.route('**/HomeStudio.*.js', async (route) => { await gate; await route.continue(); });
    const root = page.locator('html');
    try {
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      const welcome = page.locator('.studio-facade .welcome');
      const paste = welcome.getByRole('button', { name: 'Paste', exact: true });
      const start = welcome.getByRole('button', { name: 'Start writing', exact: true });
      const a = (await start.boundingBox())!, b = (await paste.boundingBox())!;
      expect(a.y).toBe(b.y);
      expect(a.x + a.width).toBeLessThanOrEqual(b.x);
      expect(a.height).toBeGreaterThanOrEqual(50);
      expect(b.height).toBeGreaterThanOrEqual(50);
      await paste.tap();
      await paste.tap({ force: true });
      await expect(root).toHaveAttribute('data-reads', '1');
      await page.evaluate(() => window.dispatchEvent(new Event('finish-paste')));
    } finally { release(); }
    const editor = page.locator('.ed-ta');
    await expect(editor).toHaveValue(clip);
    await expect(editor).toBeFocused();
    expect(await editor.evaluate((el: HTMLTextAreaElement) => el.selectionStart)).toBe(clip.length);
    await editor.press('Control+z');
    await expect(editor).toHaveValue('');
    await editor.press('Control+Shift+z');
    await expect(editor).toHaveValue(clip);
    await expect(root).toHaveAttribute('data-reads', '1');
    expect(await page.evaluate(() => '__mdPaste' in window)).toBe(false);
  });

  test('empty clipboard retains Welcome and unsupported clipboard focuses the editor', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
      value: { readText: () => Promise.resolve('') }, configurable: true,
    }));
    await page.goto('/app/');
    await ready(page);
    const welcome = page.locator('.pv .welcome');
    const paste = welcome.getByRole('button', { name: 'Paste', exact: true });
    await paste.tap();
    await expect(welcome.getByRole('status')).toHaveText('No text on the clipboard.');
    await expect(paste).toBeFocused();
    expect(await page.evaluate(() => localStorage.getItem('mdprev-welcomed'))).toBeNull();
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
    await paste.tap();
    await expect(page.locator('.pv-phone-flash')).toHaveText('Nhấn giữ trong ô soạn rồi chọn Dán');
    await expect(page.locator('.ed-ta')).toBeFocused();
    await expect(welcome).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('group', { name: 'Welcome to mdprev' })).toHaveCount(0);
  });

  test('the first key on live Welcome participates in native Undo', async ({ page }) => {
    await page.goto('/app/');
    await ready(page);
    const editor = page.locator('.ed-ta');
    await page.keyboard.type('hello');
    await expect(editor).toHaveValue('hello');
    await editor.press('Control+z');
    // Engines may keep a separate native group for the key forwarded from the page.
    if (await editor.inputValue() === 'h') await editor.press('Control+z');
    await expect(editor).toHaveValue('');
  });

  test('Cut is away from Copy and only Cut removes the native selection', async ({ page }) => {
    await page.addInitScript(() => {
      let clipboard = '';
      Object.defineProperty(navigator, 'clipboard', { value: {
        writeText: async (text: string) => { clipboard = text; },
        readText: async () => clipboard,
      } });
    });
    await page.goto('/app/');
    await ready(page);
    const editor = page.locator('.ed-ta');
    await editor.fill('one two');
    await editor.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(4, 7, 'backward'));
    const sheet = await openPhoneKeySheet(page);
    expect((await page.locator('.pv-keys').boundingBox())!.height).toBe(48);
    const copy = sheet.getByRole('button', { name: 'Copy', exact: true });
    const cut = sheet.getByRole('button', { name: 'Cut', exact: true });
    const a = (await copy.boundingBox())!, b = (await cut.boundingBox())!;
    expect(b.y).toBeGreaterThan(a.y + a.height);
    const neighbor = (await sheet.getByRole('button', { name: 'Next word', exact: true }).boundingBox())!;
    expect(b.y).toBe(neighbor.y);
    expect(b.x).toBeGreaterThan(neighbor.x + neighbor.width);
    expect(b.width).toBeGreaterThanOrEqual(44);
    await expect(cut).toHaveCSS('border-inline-start-width', '1px');
    await copy.tap();
    await expect(editor).toHaveValue('one two');
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('two');
    await openPhoneKeySheet(page);
    await cut.tap();
    await expect(editor).toHaveValue('one ');
    await editor.press('Control+z');
    await expect(editor).toHaveValue('one two');
  });

  test('Read header returns after a small upward scroll without moving the reading surface', async ({ page }) => {
    await page.addInitScript((text) => localStorage.setItem('mdprev-md', text), draft);
    await page.goto('/app/');
    await ready(page);
    await viewTab(page, 'Read').tap();
    const out = page.locator('.pv-out');
    await expect(out.getByRole('heading', { name: 'Reader' })).toBeVisible();
    const root = page.locator('.pv');
    const initial = await out.boundingBox();
    const scroll = (y: number) => out.evaluate((el, top) => { el.scrollTop = top; }, y);
    await scroll(700);
    await expect(root).toHaveAttribute('data-read-hidden', '');
    await out.locator('p').nth(15).evaluate((el) => el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientY: 330 })));
    await expect(root).toHaveAttribute('data-read-hidden', '');
    await scroll(684);
    await expect(root).not.toHaveAttribute('data-read-hidden');
    expect(await out.boundingBox()).toEqual(initial);
    expect(await out.evaluate((el) => el.scrollTop)).toBe(684);
    await viewTab(page, 'Edit').tap();
    await expect(page.locator('.ed-ta')).toBeVisible();
  });

  test('a real long press on the header mode button leaves the editor in Edit', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Real touch hold uses Chromium input dispatch');
    await page.addInitScript((text) => localStorage.setItem('mdprev-md', text), draft);
    await page.goto('/app/');
    await ready(page);
    const button = viewTab(page, 'Read');
    const bounds = (await button.boundingBox())!;
    const session = await page.context().newCDPSession(page);
    try {
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [
        { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 },
      ] });
      await expect(page.getByRole('tooltip')).toHaveText('Read');
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } finally { await session.detach(); }
    await expect(page.getByRole('tooltip')).toBeHidden();
    await expect(page.locator('.pv')).toHaveAttribute('data-sview', 'src');
    await button.tap();
    await expect(page.locator('.pv')).toHaveAttribute('data-sview', 'pv');
  });

  for (const chunks of ['ready while held', 'gated until after release']) test(`holding the Markdown Read key never changes mode when the tooltip chunk is ${chunks}`, async ({ page }) => {
    let requested = false;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    await page.route('**/chrome-tooltip.*.js', async (route) => {
      requested = true;
      await gate;
      await route.continue();
    });
    await page.addInitScript((text) => localStorage.setItem('mdprev-md', text), draft);
    await page.goto('/app/');
    await ready(page);
    await page.locator('.ed-ta').focus();
    const button = page.getByRole('group', { name: 'Markdown keys' }).getByRole('button', { name: 'Read', exact: true });
    await expect(button).toBeVisible();
    expect(requested).toBe(false);
    const endPress = async () => {
      await button.dispatchEvent('pointerup', { pointerId: 82, pointerType: 'touch' });
      await button.dispatchEvent('click', { detail: 1 });
    };
    try {
      await button.dispatchEvent('pointerdown', { pointerId: 82, pointerType: 'touch' });
      await expect.poll(() => requested).toBe(true);
      if (chunks === 'gated until after release') {
        await page.waitForTimeout(850);
        await endPress();
        await expect(page.locator('.pv')).toHaveAttribute('data-sview', 'src');
      }
    } finally { release(); }
    if (chunks === 'ready while held') {
      await expect(page.getByRole('main').getByRole('tooltip')).toHaveText('Read');
      await endPress();
    }
    await expect(page.getByRole('tooltip')).toBeHidden();
    await expect(page.locator('.pv')).toHaveAttribute('data-sview', 'src');
    await button.tap();
    await expect(page.locator('.pv')).toHaveAttribute('data-sview', 'pv');
  });

  test('mode tips auto-dismiss and are shown once across reloads', async ({ page }) => {
    await page.addInitScript((text) => localStorage.setItem('mdprev-md', text), draft);
    await page.goto('/app/');
    await ready(page);
    const tip = page.locator('.pv-mode-hint');
    const editor = page.locator('.ed-ta');
    const keys = page.getByRole('group', { name: 'Markdown keys' });
    const previous = keys.getByRole('button', { name: 'Previous character' });
    await expect(tip).toBeHidden();
    await editor.tap();
    await expect(tip).toBeHidden();
    await previous.tap();
    await expect(tip).toHaveText('Book icon opens Read');
    await expect(tip).toHaveAttribute('role', 'status');
    await expect(tip).toHaveCSS('pointer-events', 'none');
    await expect(tip.getByRole('button')).toHaveCount(0);
    const [note, bar] = await Promise.all([tip.boundingBox(), keys.boundingBox()]);
    expect(note!.y + note!.height).toBeLessThan(bar!.y);
    await page.keyboard.insertText('A');
    await expect(tip).toBeHidden({ timeout: 1000 });
    await previous.tap();
    await expect(tip).toBeHidden();

    await keys.getByRole('button', { name: 'Read', exact: true }).tap();
    await expect(tip).toHaveText('Pencil opens Edit · File has Outline and Output');
    await expect(tip).toBeHidden({ timeout: 5500 });

    const docs = page.getByRole('dialog', { name: 'Documents', exact: true });
    await page.touchscreen.tap(2, height - 2); // Chạm mép dưới để gọi lại header Read đã tự thu.
    await page.getByRole('button', { name: /^Documents,/ }).tap();
    await expect(docs.locator('.pv-mode-hint')).toHaveText('Plus icon starts a new document');
    await docs.getByRole('searchbox', { name: 'Filter documents' }).tap();
    await expect(tip).toBeHidden({ timeout: 1000 });
    await docs.getByRole('button', { name: 'Back to document' }).tap();
    await page.reload();
    await ready(page);
    await expect(tip).toBeHidden();
    await page.touchscreen.tap(2, height - 2);
    await viewTab(page, 'Edit').tap();
    await editor.tap();
    await previous.tap();
    await expect(tip).toBeHidden();
  });

  test('scrolling the Read pane clears its tip', async ({ page }) => {
    await page.addInitScript((text) => localStorage.setItem('mdprev-md', text), draft);
    await page.goto('/app/');
    await ready(page);
    await viewTab(page, 'Read').tap();
    const tip = page.locator('.pv-mode-hint');
    await expect(tip).toBeVisible();
    const preview = page.locator('.pv-out');
    await preview.focus();
    await page.keyboard.press('PageDown');
    await expect(tip).toBeHidden({ timeout: 1000 });
    await expect.poll(() => preview.evaluate((pane) => pane.scrollTop)).toBeGreaterThan(0);
  });

  test('explicit clipboard replacement saves the previous draft and expires its Undo', async ({ page }) => {
    await page.addInitScript(({ draft, clip }) => {
      localStorage.setItem('mdprev-md', draft);
      Object.defineProperty(navigator, 'clipboard', { value: { readText: () => Promise.resolve(clip) } });
    }, { draft, clip });
    await page.goto('/app/');
    await ready(page);
    await page.clock.install();
    const replace = async () => {
      await fileMenu(page).tap();
      await page.getByRole('button', { name: 'Paste (replace with clipboard)', exact: true }).tap();
      await expect(page.locator('.ed-ta')).toHaveValue(clip);
      return page.getByRole('button', { name: 'Undo', exact: true }).filter({ visible: true });
    };
    await (await replace()).tap();
    await expect(page.locator('.ed-ta')).toHaveValue(draft);
    const undo = await replace();
    await expect(undo).toBeVisible();
    await page.clock.fastForward(8001);
    await expect(undo).toHaveCount(0);
  });

  for (const input of ['single input', 'IME commit']) test(`Undo clipboard replacement restores native history and the writable handle after ${input}`, async ({ page, browserName }) => {
    await page.addInitScript((text) => {
      Object.defineProperty(navigator, 'clipboard', { value: { readText: () => Promise.resolve(text) } });
      Object.assign(window, {
        showOpenFilePicker: async () => [{
          name: 'journal.md',
          getFile: async () => new File(['# On disk'], 'journal.md'),
          queryPermission: async () => 'granted',
          createWritable: async () => ({
            write: async (value: string) => { document.body.dataset.journalWritten = value; },
            close: async () => {},
          }),
        }],
      });
    }, clip);
    await page.goto('/app/');
    await ready(page);
    await page.getByRole('button', { name: 'Open a file…', exact: true }).tap();
    const editor = page.locator('.ed-ta');
    await expect(editor).toHaveValue('# On disk');
    await viewTab(page, 'Edit').tap();
    await editor.selectText();
    if (input === 'single input') await page.keyboard.insertText('# Edited journal');
    else if (browserName === 'chromium') {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Input.imeSetComposition', { text: '# Edited journa', selectionStart: 15, selectionEnd: 15 });
      await cdp.send('Input.insertText', { text: '# Edited journal' });
      await cdp.detach();
    } else {
      // Playwright WebKit has no native IME endpoint. Keep a native textarea edit between composition events.
      await editor.dispatchEvent('compositionstart');
      await page.keyboard.insertText('# Edited journal');
      await editor.dispatchEvent('compositionend', { data: '# Edited journal' });
    }
    await expect(editor).toHaveValue('# Edited journal');
    await page.locator('.pv-keys-done').tap();
    await fileMenu(page).tap();
    await page.getByRole('button', { name: 'Paste (replace with clipboard)', exact: true }).tap();
    await expect(editor).toHaveValue(clip);
    await page.getByRole('button', { name: 'Undo', exact: true }).filter({ visible: true }).tap();
    await expect(editor).toHaveValue('# Edited journal');
    await expect(page.locator('.pv-documents-go')).toHaveAccessibleName(/^Documents, journal\.md,/);
    await editor.press('Control+z');
    await expect(editor).toHaveValue('# On disk');
    await editor.press('Control+z');
    await expect(editor).toHaveValue('# On disk');
    await editor.press('Control+Shift+z');
    await expect(editor).toHaveValue('# Edited journal');
    await page.locator('.pv-keys-done').tap();
    await openPhoneOutput(page);
    const output = page.getByRole('dialog', { name: 'Output' });
    await expect(output.getByText(/Unsaved changes to file/)).toBeVisible();
    await output.getByRole('button', { name: 'Save to file', exact: true }).tap();
    await expect(page.locator('body')).toHaveAttribute('data-journal-written', '# Edited journal');
    await openPhoneOutput(page);
    await expect(output.getByText(/Saved to file/)).toBeVisible();
  });

  for (const undoWith of ['shortcut', 'button']) test(`Replace toast and tab restore replay the same native Undo and Redo sequence with ${undoWith}`, async ({ page }) => {
    await page.addInitScript((text) => {
      Object.defineProperty(navigator, 'clipboard', { value: { readText: async () => text } });
      let file = 0;
      Object.assign(window, { showOpenFilePicker: async () => {
        const name = ['other.md', 'journal.md'][file++];
        return [{
          name,
          getFile: async () => new File(['# Original'], name),
          queryPermission: async () => 'granted',
          createWritable: async () => ({
            write: async (value: string) => { document.body.dataset.written = value; },
            close: async () => {},
          }),
        }];
      } });
    }, clip);
    await page.goto('/app/');
    await ready(page);
    const editor = page.locator('.ed-ta');
    const docs = page.getByRole('dialog', { name: 'Documents' });
    const openDocs = () => page.getByRole('button', { name: /^Documents,/ }).tap();
    const switchTab = async (name: string) => {
      await openDocs();
      await docs.getByRole('button', { name: new RegExp('^' + name) }).tap();
      await expect(docs).toBeHidden();
    };
    const original = '# Original', edited = '# Edited';
    await page.getByRole('button', { name: 'Open a file…', exact: true }).tap();
    await expect(editor).toHaveValue(original);
    await openDocs();
    await docs.getByRole('button', { name: 'Open file…', exact: true }).tap();
    await expect(page.locator('.pv-documents-go')).toHaveAccessibleName(/^Documents, journal\.md,/);
    await viewTab(page, 'Edit').tap();
    for (const value of [edited, original]) {
      await editor.selectText();
      await page.keyboard.insertText(value);
      await expect(editor).toHaveValue(value);
    }
    await page.locator('.pv-keys-done').tap();

    const sequence = async (button: boolean) => {
      const states = [];
      await editor.focus();
      const undo = page.getByRole('group', { name: 'Markdown keys' }).getByRole('button', { name: 'Undo', exact: true });
      for (let i = 0; i < 3; i++) {
        if (button && i < 2) await undo.tap();
        else await editor.press('Control+z');
        states.push(await editor.inputValue());
      }
      if (button) await expect(undo).toBeDisabled();
      await editor.press('Control+Shift+z');
      states.push(await editor.inputValue());
      return states;
    };
    const expected = [edited, original, original, edited];
    await switchTab('other.md');
    await switchTab('journal.md');
    const switched = await sequence(false);
    expect(switched).toEqual(expected);
    await editor.press('Control+Shift+z'); // giữ nguyên lịch sử A → B → A để so với toast
    await expect(editor).toHaveValue(original);
    await page.locator('.pv-keys-done').tap();
    await fileMenu(page).tap();
    await page.getByRole('button', { name: 'Paste (replace with clipboard)', exact: true }).tap();
    await expect(editor).toHaveValue(clip);
    await page.locator('.pv-toast').getByRole('button', { name: 'Undo', exact: true }).tap();
    await expect(editor).toHaveValue(original);
    expect(await sequence(undoWith === 'button')).toEqual(switched);
    await editor.press('Control+Shift+z');
    await expect(editor).toHaveValue(original);
    await page.locator('.pv-keys-done').tap();
    await switchTab('other.md');
    await switchTab('journal.md');
    expect(await sequence(false)).toEqual(switched);
    await page.locator('.pv-keys-done').tap();
    await fileMenu(page).tap();
    await page.getByRole('button', { name: 'Paste (replace with clipboard)', exact: true }).tap();
    await expect(editor).toHaveValue(clip);
    await page.locator('.pv-toast').getByRole('button', { name: 'Undo', exact: true }).tap();
    await expect(editor).toHaveValue(edited);
    await editor.press('Control+Shift+z'); // toast khôi phục cả nhánh redo khi con trỏ nằm giữa lịch sử
    await expect(editor).toHaveValue(original);
    await editor.press('Control+z');
    await expect(editor).toHaveValue(edited);
    const payload = await editor.inputValue();
    await page.locator('.pv-keys-done').tap();
    await openPhoneOutput(page);
    await page.getByRole('dialog', { name: 'Output' }).getByRole('button', { name: 'Save to file', exact: true }).tap();
    expect(payload).toBe(edited);
    await expect(page.locator('body')).toHaveAttribute('data-written', payload);
    await editor.press('Control+Shift+z');
    await expect(editor).toHaveValue(original);
    await expect.poll(() => page.evaluate(() => new Promise((resolve) => {
      const request = indexedDB.open('mdprev-md-undo');
      request.onsuccess = () => {
        const db = request.result;
        const read = db.transaction('logs').objectStore('logs').get(localStorage.getItem('mdprev-md-tab')!);
        read.onsuccess = () => { db.close(); resolve([read.result?.floor, read.result?.idx]); };
      };
    }))).toEqual([0, 2]);
    await page.reload();
    await expect(editor).toHaveValue(original);
    expect(await sequence(false)).toEqual(switched);
  });

  for (const action of ['Outline', 'Read']) test(`Zen Write defers ${action} and preserves caret and scroll during composition`, async ({ page }) => {
    const text = 'Tiếng Việt ở đây.\n\n## Jump target\n\n' + 'Paragraph in the notebook.\n\n'.repeat(80);
    await page.addInitScript((md) => {
      localStorage.setItem('mdprev-md', md);
      localStorage.setItem('mdprev-md-zen', JSON.stringify({ tw: 'free' }));
    }, text);
    await page.goto('/app/');
    await ready(page);
    await enterZen(page, { touch: true });
    const editor = page.locator('.ed-ta');
    const node = await editor.elementHandle();
    await expect(editor).toBeFocused();
    await expect(page.getByRole('button', { name: 'Read in Zen', exact: true })).toBeVisible();
    await editor.evaluate((el: HTMLTextAreaElement) => {
      el.setSelectionRange(2, 4, 'backward');
      el.scrollTop = 88;
    });
    const caret = () => editor.evaluate((el: HTMLTextAreaElement) => [
      el.selectionStart, el.selectionEnd, el.selectionDirection, el.scrollTop,
    ]);
    await expect.poll(caret).toEqual([2, 4, 'backward', 88]);
    await editor.dispatchEvent('compositionstart');
    if (action === 'Outline') {
      await page.getByRole('button', { name: 'Open outline', exact: true }).tap();
      await page.getByRole('button', { name: 'Jump target', exact: true }).tap();
      await expect(page.locator('.zc-phone-outline-list')).toBeVisible();
    } else {
      await page.getByRole('button', { name: 'Read in Zen', exact: true }).tap();
    }
    await expect(editor).toBeFocused();
    expect(await caret()).toEqual([2, 4, 'backward', 88]);
    expect(await node!.evaluate((el) => el === document.querySelector('.ed-ta'))).toBe(true);
    await editor.dispatchEvent('compositionend', { data: 'Việt' });
    if (action === 'Outline') {
      const headingStart = text.indexOf('## Jump target');
      await expect.poll(async () => (await caret()).slice(0, 2)).toEqual([headingStart, headingStart]);
      await expect(page.locator('.zc-phone-outline-list')).toBeHidden();
    } else {
      await expect(page.locator('.pv')).toHaveAttribute('data-zread', '1');
    }
  });

  test('Zen keeps the storage warning and Markdown download reachable', async ({ page }) => {
    await page.addInitScript((text) => localStorage.setItem('mdprev-md', text), draft);
    await page.goto('/app/');
    await ready(page);
    await enterZen(page, { touch: true });
    await page.evaluate(() => {
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'mdprev-md') throw new DOMException('Full', 'QuotaExceededError');
        setItem.call(this, key, value);
      };
    });
    await page.locator('.ed-ta').fill(clip);
    await expect(page.getByRole('alert').filter({ hasText: 'Not saved' })).toBeVisible();
    const getCopy = page.getByRole('button', { name: 'Export Markdown', exact: true });
    const download = page.waitForEvent('download');
    await getCopy.tap();
    expect((await download).suggestedFilename()).toMatch(/\.md$/);
    await expect(page.locator('.ed-ta')).toHaveValue(clip);
  });

  test('keyboard focus on the folded Zen pill reveals the controls and moves focus', async ({ page }) => {
    await page.addInitScript((text) => localStorage.setItem('mdprev-md', text), draft);
    await page.goto('/app/');
    await ready(page);
    await viewTab(page, 'Read').tap();
    await enterZen(page, { touch: true });
    const out = page.locator('.pv-out');
    const recall = page.getByRole('button', { name: 'Show Zen controls', exact: true });
    await expect(page.getByRole('button', { name: 'Write in Zen' })).toBeVisible();
    await out.evaluate((el) => { el.scrollTop = 400; });
    await expect(page.getByRole('button', { name: 'Write in Zen' })).toBeHidden();
    await out.focus();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Write in Zen' })).toBeFocused();
    await expect(page.getByRole('button', { name: 'Exit Zen', exact: true })).toBeVisible();
    await expect(recall).toBeHidden();
  });

  test('Zen pill recalls and exits, Documents and Output use icon controls', async ({ page }) => {
    await page.addInitScript((text) => localStorage.setItem('mdprev-md', text), draft);
    await page.goto('/app/');
    await ready(page);
    await viewTab(page, 'Read').tap();
    await enterZen(page, { touch: true });
    const pill = page.locator('.zc-top');
    await expect(pill.getByRole('button', { name: 'Write in Zen' })).toBeVisible();
    await page.locator('.pv-out').evaluate((el) => { el.scrollTop = 400; });
    await page.locator('.pv-out').tap({ position: { x: 30, y: 200 } });
    await pill.getByRole('button', { name: 'Exit Zen', exact: true }).tap();
    await expect(page.locator('.pv')).toHaveAttribute('data-sview', 'pv');
    await page.getByRole('button', { name: /^Documents,/ }).tap();
    const documents = page.getByRole('dialog', { name: 'Documents' });
    for (const name of ['Back to document', 'Open file…', 'New']) {
      const button = documents.getByRole('button', { name, exact: true });
      await expect(button.locator('svg')).toBeVisible();
      const rect = (await button.boundingBox())!;
      expect(Math.min(rect.width, rect.height)).toBeGreaterThanOrEqual(44);
    }
    await documents.getByRole('button', { name: 'Back to document' }).tap();
    await openPhoneOutput(page);
    const output = page.getByRole('dialog', { name: 'Output' });
    await expect(output.locator('section').first().getByRole('button').first()).toHaveAccessibleName(/Markdown/);
    const close = output.getByRole('button', { name: 'Close', exact: true });
    await expect(close.locator('svg')).toBeVisible();
    await close.tap();
    await expect(fileMenu(page)).toBeFocused();
  });
});
