import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { enterZen, phoneFind, fileMenu, inspectorTab, openPhoneOutput, openPresent, openView, viewTab } from './helpers';

const draft = '# Round trip\n\nneedle needle\n\n![Logo](/favicon.svg)\n\n---\n\n# Second slide';
const docs = (page: Page) => page.getByRole('dialog', { name: 'Documents', exact: true });
const docsButton = (page: Page) => page.getByRole('button', { name: /^Documents,/ });
const file = (page: Page) => page.getByRole('dialog', { name: 'File', exact: true });
const edit = (page: Page) => page.locator('.ed-ta');
const find = (page: Page) => page.getByRole('textbox', { name: 'Find', exact: true });
const zen = (page: Page) => page.locator('.pv[data-zen]');
const offset = (page: Page) => page.evaluate(() => window.scrollY);
const outlet = (page: Page) => page.getByRole('dialog', { name: 'Output', exact: true });

async function seed(page: Page, source = draft) {
  await page.addInitScript((md) => {
    localStorage.setItem('mdprev-md', md);
    localStorage.setItem('mdprev-welcomed', '1');
  }, source);
  await page.goto('/');
  await expect(fileMenu(page)).toBeVisible();
}

async function viaFile(page: Page, name: string) {
  await fileMenu(page).click();
  await file(page).getByRole('button', { name, exact: true }).click();
}

async function openDocuments(page: Page) {
  await docsButton(page).click();
  await expect(docs(page)).toBeVisible();
}

async function moreDocuments(page: Page) {
  await openDocuments(page);
  await docs(page).locator('summary').filter({ hasText: /^More$/ }).click();
}

async function atEditor(page: Page) {
  await expect(page.locator(':modal')).toHaveCount(0);
  await expect(page.locator('html')).toHaveCSS('overflow-y', 'visible');
  await expect(page.locator('body')).toHaveCSS('overflow-y', 'visible');
  await expect(page.locator('.pv-find')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => {
    const active = document.activeElement;
    if (!active || active === document.body) return true;
    const rect = active.getBoundingClientRect(), x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
    if (!rect.width || !rect.height || active.closest('[inert]')) return false;
    if (x < 0 || x >= innerWidth || y < 0 || y >= innerHeight) return true;
    const hit = document.elementFromPoint(x, y);
    return active.contains(hit) || !!hit?.contains(active);
  })).toBe(true);
  await expect.poll(() => offset(page)).toBe(0);
  await expect(page.locator('#about')).not.toBeInViewport();
}

async function holdAsset(page: Page, asset: string, trigger: () => Promise<void>, beforeRelease?: () => Promise<void>) {
  let release!: () => void;
  const wait = new Promise<void>((resolve) => { release = resolve; });
  const pattern = '**/' + asset + '.*.js';
  await page.route(pattern, async (route) => {
    await wait;
    await route.continue();
  });
  try {
    await Promise.all([page.waitForRequest(pattern, { timeout: 10000 }), trigger()]);
    await beforeRelease?.();
  } finally {
    release();
  }
}

for (const [width, height] of [[844, 390], [1024, 480], [1280, 900]]) {
  test.describe('Zen Write ' + width + '×' + height, () => {
    test.use({ viewport: { width: width!, height: height! }, reducedMotion: 'reduce' });

    test('A · wheel và PageDown giữ editor trong viewport', async ({ page }) => {
      await seed(page, '# Short\n\nOne line');
      await viewTab(page, 'Edit').click();
      await expect(edit(page)).toBeVisible();
      await enterZen(page);
      await expect(zen(page)).toBeVisible();
      await expect(page.locator('#about')).toBeHidden();
      await page.mouse.move(15, 15);
      await page.mouse.wheel(0, 700);
      await page.waitForTimeout(320); // đợi wheel được browser xử lý
      expect(await offset(page)).toBe(0);
      const settings = page.getByRole('button', { name: 'Zen settings', exact: true });
      await settings.click();
      await settings.click();
      await settings.focus();
      await expect(settings).toBeFocused();
      await page.keyboard.press('PageDown');
      await page.waitForTimeout(420); // bao gồm cuộn native bằng phím
      expect(await offset(page)).toBe(0);
      expect((await zen(page).boundingBox())?.y).toBe(0);
      expect(await zen(page).evaluate((el) => el.contains(document.elementFromPoint(innerWidth / 2, innerHeight / 2)))).toBe(true);
      await page.keyboard.press('Escape');
      await expect(zen(page)).toHaveCount(0);
      await atEditor(page);
    });
  });
}

test.describe('xoay viewport điện thoại trong phiên Zen', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });

  test('A · Zen Write qua xoay, vuốt hoặc PageDown, rồi trở lại offset ban đầu', async ({ page, browserName }) => {
    await seed(page, '# Short\n\nOne line');
    await page.evaluate(() => window.scrollTo({ top: 16, behavior: 'instant' }));
    await expect.poll(() => offset(page)).toBe(16);
    // Tap the part of the header still on screen without a locator’s automatic scroll.
    const trigger = (await fileMenu(page).boundingBox())!;
    await page.touchscreen.tap(trigger.x + trigger.width / 2, trigger.y + trigger.height / 2);
    await file(page).getByRole('tab', { name: 'View', exact: true }).tap();
    await file(page).getByRole('button', { name: 'Zen', exact: true }).tap();
    await expect(zen(page)).toBeVisible();
    await page.setViewportSize({ width: 844, height: 390 });
    await expect.poll(() => offset(page)).toBe(16);
    if (browserName === 'chromium') {
      const session = await page.context().newCDPSession(page);
      try {
        for (let n = 0; n <= 10; n++) {
          await session.send('Input.dispatchTouchEvent', {
            type: n ? 'touchMove' : 'touchStart', touchPoints: [{ x: 12, y: 345 - 29 * n }],
          });
          await page.waitForTimeout(20);
        }
        await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      } finally { await session.detach(); }
    } else {
      const settings = page.getByRole('button', { name: 'Zen settings', exact: true });
      await settings.click();
      await settings.click();
      await settings.focus();
      await expect(settings).toBeFocused();
      await page.keyboard.press('PageDown');
    }
    await page.waitForTimeout(420);
    expect(await offset(page)).toBe(16);
    expect((await zen(page).boundingBox())?.y).toBe(0);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.keyboard.press('Escape');
    await expect(zen(page)).toHaveCount(0);
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    await expect.poll(() => offset(page)).toBe(16);
    await expect(page.locator('html')).toHaveCSS('overflow-y', 'visible');
  });
});

for (const [width, height] of [[390, 844], [360, 740]]) {
  test.describe('Popup qua nút thật ' + width + '×' + height, () => {
    test.use({ viewport: { width: width!, height: height! }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    test.beforeEach(async ({ page }) => { await seed(page); });

    for (const delayed of [false, true]) {
      test('B · Documents → More → Images (' + (delayed ? 'giữ chunk qua Back' : 'mạng thường') + ')', async ({ page }) => {
        const state = await page.evaluate(() => history.length);
        const trigger = async () => {
          await moreDocuments(page);
          await docs(page).getByRole('button', { name: 'Images…', exact: true }).click();
          await expect(docs(page)).toBeHidden();
        };
        if (delayed) await holdAsset(page, 'StudioAssets', trigger, async () => {
          await expect.poll(() => page.evaluate(() => history.state?.mdprevDocuments ?? null)).toBeNull();
        });
        else await trigger();
        const images = page.getByRole('dialog', { name: 'Images', exact: true });
        await expect(images).toBeVisible();
        await expect(images).toBeFocused();
        if (delayed) await images.getByRole('button', { name: /^close$/i }).click();
        else await page.keyboard.press('Escape');
        await expect(images).toBeHidden();
        await expect(docsButton(page)).toBeFocused();
        await expect.poll(() => page.evaluate(() => history.length)).toBe(state + 1);
        await atEditor(page);
      });

      test('C · Output → Share chặn File và Find (' + (delayed ? 'giữ chunk' : 'mạng thường') + ')', async ({ page }) => {
        const trigger = async () => {
          await openPhoneOutput(page);
          await outlet(page).getByRole('button', { name: /^Share with password/ }).click();
        };
        if (delayed) await holdAsset(page, 'ShareDialog', trigger);
        else await trigger();
        const share = page.getByRole('dialog', { name: 'Share with a password', exact: true });
        await expect(share).toBeVisible();
        await fileMenu(page).click();
        await expect(file(page)).toBeHidden();
        await expect(find(page)).toHaveCount(0);
        await page.keyboard.press('Control+f');
        expect(await share.evaluate((el) => el.contains(document.activeElement))).toBe(true);
        await page.keyboard.press('Escape');
        await expect(share).toBeHidden();
        await expect(fileMenu(page)).toBeFocused();
        await phoneFind(page).click();
        await expect(find(page)).toBeFocused();
        await page.keyboard.press('Escape');
        await atEditor(page);
      });

      test('File → View → Theme, File → Present → Grid và Shortcuts (' + (delayed ? 'giữ chunk' : 'mạng thường') + ')', async ({ page }) => {
        const theme = async () => {
          await openView(page);
          await page.getByRole('button', { name: 'Document theme', exact: true }).click();
        };
        if (delayed) await holdAsset(page, 'ThemeDialog', theme);
        else await theme();
        const dialog = page.getByRole('dialog', { name: 'Document theme' });
        const done = dialog.getByRole('button', { name: 'Done' });
        await expect(done).toBeFocused();
        await dialog.getByRole('combobox', { name: 'Size', exact: true }).selectOption('18px');
        await expect(dialog.getByRole('combobox', { name: 'Size', exact: true })).toHaveValue('18px');
        await done.click();
        await expect(fileMenu(page)).toBeFocused();
        const present = () => viaFile(page, 'Present');
        if (delayed) await holdAsset(page, 'StudioSlides', present);
        else await present();
        const slides = page.getByRole('dialog', { name: 'Slides', exact: true });
        await slides.getByRole('button', { name: 'Grid' }).click();
        await expect(slides.getByRole('listbox', { name: 'All slides' })).toBeVisible();
        await page.keyboard.press('Escape');
        await slides.getByRole('button', { name: 'Slide shortcuts' }).click();
        await slides.getByRole('button', { name: 'Close shortcuts' }).click();
        await slides.getByRole('button', { name: 'Close', exact: true }).click();
        await expect(slides).toBeHidden();
        await expect(fileMenu(page)).toBeFocused();
        await atEditor(page);
      });

      test('Inspector và các tab, Edit/Read Find, Lightbox (' + (delayed ? 'giữ chunk' : 'mạng thường') + ')', async ({ page }) => {
        const outline = () => viaFile(page, 'Outline');
        if (delayed) await holdAsset(page, 'InspectorPanel', outline);
        else await outline();
        const inspector = page.getByRole('dialog', { name: 'Inspector', exact: true });
        for (const tab of ['Outline', 'Properties', 'Checks', 'History', 'Notes'] as const) {
          const step = () => inspectorTab(page, tab).click();
          if (delayed && tab === 'Notes') await holdAsset(page, 'ReadNotes', step);
          else await step();
          await expect(inspectorTab(page, tab)).toHaveAttribute('aria-selected', 'true');
          await expect(inspector.getByRole('tabpanel')).toBeVisible();
        }
        await inspector.getByRole('button', { name: 'Close Inspector' }).click();
        await expect(fileMenu(page)).toBeFocused();
        const openFind = () => phoneFind(page).click();
        if (delayed) await holdAsset(page, 'StudioFind', openFind);
        else await openFind();
        await expect(find(page)).toBeFocused();
        await find(page).fill('needle');
        await expect(page.getByRole('textbox', { name: 'Replace with' })).toBeVisible();
        await page.keyboard.press('Escape');
        await viewTab(page, 'Read').click();
        if (delayed) await holdAsset(page, 'ReadFind', openFind);
        else await openFind();
        await expect(find(page)).toBeFocused();
        await expect(page.getByRole('textbox', { name: 'Replace with' })).toHaveCount(0);
        await page.keyboard.press('Escape');
        const zoom = () => page.getByRole('img', { name: 'Logo' }).click();
        if (delayed) await holdAsset(page, 'ImageLightbox', zoom);
        else await zoom();
        const viewer = page.getByRole('dialog', { name: 'Image viewer' });
        await viewer.getByRole('button', { name: 'Close image' }).click();
        await expect(viewer).toBeHidden();
        await atEditor(page);
      });
    }

    test('Documents → Open URL, Open file, vault picker, template, New và Clear', async ({ page }) => {
      for (const cancelWithEscape of [false, true]) {
        await moreDocuments(page);
        await docs(page).getByRole('button', { name: 'Open URL…', exact: true }).click();
        const url = page.getByRole('dialog', { name: 'Open from URL' });
        await expect(url.getByRole('textbox')).toBeFocused();
        await expect.poll(() => page.evaluate(() => history.state?.mdprevDocuments ?? null)).toBeNull();
        if (cancelWithEscape) {
          await page.keyboard.press('Escape');
        } else {
          await url.getByRole('button', { name: 'Open', exact: true }).click();
          await expect(url.getByRole('alert')).toHaveText('Paste a link to a Markdown file.');
          await url.getByRole('button', { name: 'Cancel' }).click();
        }
        await expect(url).toBeHidden();
        await expect(docsButton(page)).toBeFocused();
      }

      // Playwright bắt được file input. Trình duyệt hỗ trợ FSA đi qua API picker riêng.
      await page.evaluate(() => Object.defineProperty(window, 'showOpenFilePicker', { value: undefined }));
      for (const [label, fromMore] of [
        ['Open file…', false], ['Open folder as vault…', true], ['Open zip as vault…', true],
      ] as const) {
        if (fromMore) await moreDocuments(page);
        else await openDocuments(page);
        const [chooser] = await Promise.all([
          page.waitForEvent('filechooser', { timeout: 5000 }), docs(page).getByRole('button', { name: label, exact: true }).click(),
        ]);
        await expect(docs(page)).toBeHidden();
        if (label === 'Open file…') {
          await chooser.setFiles({ name: 'draft.md', mimeType: 'text/markdown', buffer: Buffer.from('# Loaded via picker') });
        } else if (label === 'Open folder as vault…') {
          expect(await chooser.element().getAttribute('webkitdirectory')).not.toBeNull();
        } else {
          expect(await chooser.element().getAttribute('accept')).toContain('.zip');
        }
      }
      await expect(edit(page)).toHaveValue('# Loaded via picker');
      await viewTab(page, 'Edit').click();
      await viaFile(page, 'Clear');
      await page.getByRole('alertdialog', { name: 'Clear this document' })
        .getByRole('button', { name: 'Clear document', exact: true }).click();
      await expect(edit(page)).toHaveValue('');
      await page.getByRole('button', { name: 'Done editing', exact: true }).click();
      await openDocuments(page);
      await docs(page).locator('summary').filter({ hasText: /^New from template/ }).click();
      await docs(page).getByRole('button', { name: 'README', exact: true }).click();
      await expect(docs(page)).toBeHidden();
      await expect(edit(page)).toHaveValue(/^# Project name/);
      await openDocuments(page);
      const recent = docs(page).getByRole('heading', { name: 'Recent', exact: true }).locator('..');
      await recent.getByRole('button', { name: /^Loaded via picker/ }).click();
      await expect(edit(page)).toHaveValue('# Loaded via picker');
      await openDocuments(page);
      await docs(page).getByRole('button', { name: 'New', exact: true }).click();
      await expect(edit(page)).toHaveValue('');
      await edit(page).fill('# Clearable');
      const done = page.getByRole('button', { name: 'Done editing', exact: true });
      if (await done.isVisible()) await done.click();
      await viaFile(page, 'Clear');
      const clear = page.getByRole('alertdialog', { name: 'Clear this document' });
      await clear.getByRole('button', { name: 'Clear document' }).click();
      await expect(edit(page)).toHaveValue('');
      await done.click();
      await moreDocuments(page);
      await docs(page).getByRole('button', { name: 'Restore previous', exact: true }).click();
      await expect(edit(page)).toHaveValue('# Clearable');
      await moreDocuments(page);
      await docs(page).getByRole('button', { name: 'Install app', exact: true }).click();
      await expect(page.locator('.pv-flash')).toContainText(/install.*browser menu/i);
      await moreDocuments(page);
      await docs(page).getByRole('button', { name: 'Load sample', exact: true }).click();
      await expect(page.locator('.pv-out').getByRole('heading', { name: 'Better meetings', exact: true })).toBeVisible();
      await atEditor(page);
      const remote = 'https://example.test/fixture.md';
      await page.route(remote, (route) => route.fulfill({
        contentType: 'text/markdown', headers: { 'access-control-allow-origin': '*' }, body: '# Opened from URL',
      }));
      await moreDocuments(page);
      await docs(page).getByRole('button', { name: 'Open URL…', exact: true }).click();
      const url = page.getByRole('dialog', { name: 'Open from URL' });
      await url.getByRole('textbox').fill(remote);
      await url.getByRole('button', { name: 'Open', exact: true }).click();
      await expect(url).toBeHidden();
      await expect(edit(page)).toHaveValue('# Opened from URL');
      await atEditor(page);
    });

    test('Output → tải Markdown, Output → More formats → Vault → Site', async ({ page }, info) => {
      await openPhoneOutput(page);
      await expect(page.locator('html')).toHaveCSS('overflow-y', 'hidden');
      await page.mouse.click(12, 12);
      await expect(outlet(page)).toBeHidden();
      await expect(fileMenu(page)).toBeFocused();
      await openPhoneOutput(page);
      const [download] = await Promise.all([
        page.waitForEvent('download'), outlet(page).getByRole('button', { name: /^Markdown / }).click(),
      ]);
      expect(download.suggestedFilename()).toMatch(/\.md$/);
      await expect(outlet(page)).toBeHidden();
      const vault = info.outputPath('vault');
      mkdirSync(vault, { recursive: true });
      writeFileSync(join(vault, 'Home.md'), '# Home\n');
      await openPhoneOutput(page);
      await outlet(page).getByRole('button', { name: /^More formats/ }).click();
      const [chooser] = await Promise.all([
        page.waitForEvent('filechooser'), page.getByRole('button', { name: /^Open a vault for ZIP/ }).click(),
      ]);
      await chooser.setFiles(vault);
      await expect(page.locator('.pv')).toHaveAttribute('data-ws', '1');
      await holdAsset(page, 'SiteDialog', async () => {
        await openPhoneOutput(page);
        await outlet(page).getByRole('button', { name: /^Publish vault/ }).click();
      });
      const site = page.getByRole('dialog', { name: 'Export static site' });
      const title = site.getByLabel('Site title');
      await expect(title).toBeFocused();
      await title.fill('Round trip');
      const [zip] = await Promise.all([
        page.waitForEvent('download'), site.getByRole('button', { name: 'Export zip', exact: true }).click(),
      ]);
      expect(zip.suggestedFilename()).toMatch(/\.zip$/);
      await expect(site).toBeHidden();
      await atEditor(page);
    });

    test('File → Palette → Help, Tab, Esc và Back qua Documents', async ({ page }) => {
      await viaFile(page, 'Commands');
      const palette = page.getByRole('dialog', { name: 'Command palette' });
      const input = palette.getByRole('textbox', { name: 'Command palette' });
      await expect(input).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(palette).toBeHidden();
      await expect(fileMenu(page)).toBeFocused();
      await viaFile(page, 'Commands');
      await expect(input).toBeFocused();
      await page.keyboard.press('Shift+Tab');
      await expect(palette.getByRole('button', { name: 'Close' })).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(input).toBeFocused();
      await input.fill('Keyboard shortcuts');
      await holdAsset(page, 'ShellDialogs', () => palette.getByRole('link', { name: /Keyboard shortcuts/ }).click());
      const help = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
      await expect(help.getByRole('button', { name: 'Close' })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(help).toBeHidden();
      await expect(fileMenu(page)).toBeFocused();
      await viaFile(page, 'Outline');
      const inspector = page.getByRole('dialog', { name: 'Inspector', exact: true });
      await holdAsset(page, 'MobileDocuments', () => inspector.getByRole('button', { name: 'Documents', exact: true }).click());
      await expect(inspector).toBeHidden();
      await expect(docs(page)).toBeVisible();
      await page.goBack();
      await expect(docs(page)).toBeHidden();
      await expect(docsButton(page)).toBeFocused();
      await atEditor(page);
    });

    test('Inspector → Notes → Edit note mở ô ghi chú sau khi sheet đóng', async ({ page }) => {
      await viewTab(page, 'Read').click();
      const paragraph = page.locator('.md-doc p').first();
      await expect(paragraph).toBeVisible();
      await paragraph.evaluate((el) => {
        const range = new Range();
        range.selectNodeContents(el);
        const selection = getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
      });
      const toolbar = page.getByRole('toolbar', { name: 'Highlight selection' });
      await toolbar.getByRole('button', { name: 'Highlight: Yellow' }).click();
      const outline = () => viaFile(page, 'Outline');
      await outline();
      await inspectorTab(page, 'Notes').click();
      const inspector = page.getByRole('dialog', { name: 'Inspector', exact: true });
      await inspector.getByRole('button', { name: 'Edit note', exact: true }).click();
      await expect(inspector).toBeHidden();
      const note = page.getByRole('dialog', { name: 'Note', exact: true });
      await expect(note.getByRole('textbox')).toBeFocused();
      await note.getByRole('textbox').fill('A note from Inspector');
      await note.getByRole('button', { name: 'Done', exact: true }).click();
      await expect(note).toBeHidden();
      await outline();
      await inspectorTab(page, 'Notes').click();
      await expect(inspector.getByText('A note from Inspector')).toBeVisible();
      await inspector.getByRole('button', { name: 'Close Inspector' }).click();
      await expect(fileMenu(page)).toBeFocused();
      await atEditor(page);
    });

    test('Take over bàn giao quyền sửa cho tab chọn Documents', async ({ page, context }) => {
      const second = await context.newPage();
      await second.goto('/');
      await expect(second.getByRole('button', { name: 'Take over', exact: true })).toBeVisible();
      await second.getByRole('button', { name: 'Take over', exact: true }).click();
      await expect(edit(second)).toBeEditable();
      await openDocuments(second);
      await docs(second).getByRole('button', { name: 'Back to document', exact: true }).click();
      await expect(docsButton(second)).toBeFocused();
      await expect(edit(page)).toHaveValue(draft);
      await second.close();
    });
  });
}

test.describe('Share sau khi xoay từ tablet', () => {
  test.use({ viewport: { width: 1024, height: 480 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });

  test('C · seed 890213, chuỗi 18: Read → xoay → Edit → Share → File/Find', async ({ page }) => {
    await seed(page);
    await viewTab(page, 'Read').click();
    await expect(page.locator('.md-doc p').first()).toBeVisible();
    await page.setViewportSize({ width: 480, height: 1024 });
    await expect(docsButton(page)).toBeVisible();
    await page.locator('.md-doc p').first().evaluate((p) => {
      const range = new Range();
      range.selectNodeContents(p);
      getSelection()?.removeAllRanges();
      getSelection()?.addRange(range);
    });
    const highlight = page.getByRole('toolbar', { name: 'Highlight selection' });
    await highlight.getByRole('button', { name: 'Highlight: Yellow' }).click();
    await viewTab(page, 'Edit').click();
    await viaFile(page, 'Commands');
    const palette = page.getByRole('textbox', { name: 'Command palette' });
    await palette.fill('Share with password');
    await holdAsset(page, 'ShareDialog', () => palette.press('Enter'));
    const share = page.getByRole('dialog', { name: 'Share with a password', exact: true });
    const password = share.getByLabel('Password', { exact: true });
    await expect(password).toBeFocused();
    await fileMenu(page).click();
    await expect(file(page)).toBeHidden();
    await expect(password).toBeFocused();
    await expect(find(page)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(share).toBeHidden();
    await phoneFind(page).click();
    await expect(find(page)).toBeFocused();
    await page.keyboard.press('Escape');
    await atEditor(page);
  });
});

test.describe('popup ở landscape', () => {
  test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });

  test('View, Inspector, Zen settings/outline và Present qua các nút hiện hành', async ({ page }) => {
    await holdAsset(page, 'ZenCards', async () => {
      await seed(page);
      await openView(page);
      await expect(page.getByRole('dialog', { name: 'View options' })).toBeVisible();
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'Inspector', exact: true }).click();
      await inspectorTab(page, 'Properties').click();
      await expect(inspectorTab(page, 'Properties')).toHaveAttribute('aria-selected', 'true');
      await page.getByRole('button', { name: 'Close Inspector', exact: true }).click();
      await viewTab(page, 'Read').click();
      await enterZen(page);
    });
    const settings = page.getByRole('button', { name: 'Zen settings', exact: true });
    await settings.click();
    const menu = page.getByRole('group', { name: 'Zen settings', exact: true });
    await expect(menu).toBeVisible();
    await menu.getByRole('button', { name: /^Outline/ }).click();
    await expect(menu.getByRole('group', { name: 'Outline', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(zen(page)).toBeVisible();
    await page.keyboard.press('Escape');
    const slides = await openPresent(page);
    await slides.getByRole('button', { name: 'Grid' }).click();
    await expect(slides.getByRole('listbox')).toBeVisible();
    await page.keyboard.press('Escape');
    await slides.getByRole('button', { name: 'Close', exact: true }).click();
    await atEditor(page);
  });
});
