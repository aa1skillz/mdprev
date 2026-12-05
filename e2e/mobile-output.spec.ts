import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { extractRawText } from 'mammoth';
import { expect, test, type Page } from '@playwright/test';
import { fileMenu, openPhoneOutput, phoneInspectorClose, ready, viewTab } from './helpers';

const draft = '# Better meetings\n\n## Agenda\n\nChữ tiếng Việt 🌱.\n';
test.use({ viewport: { width: 320, height: 568 }, reducedMotion: 'reduce', hasTouch: true });

const trigger = fileMenu;
const output = (page: Page) => page.getByRole('dialog', { name: 'Output', exact: true });
const more = (page: Page) => page.getByRole('dialog', { name: 'More formats', exact: true });

async function openApp(page: Page, text = draft) {
  await page.addInitScript((md) => {
    if (!localStorage.getItem('mdprev-md')) localStorage.setItem('mdprev-md', md);
  }, text);
  await page.goto('/app/');
  await ready(page);
}

async function download(page: Page, label: RegExp) {
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: 10_000 }), page.getByRole('dialog').getByRole('button', { name: label }).click()]);
  return { bytes: readFileSync((await file.path())!), name: file.suggestedFilename() };
}

test('Output: 15 lệnh ở 320px, modal, trap Tab và Back/Escape từng lớp', async ({ page }) => {
  test.slow(); // Quy trình đi qua cả resize, Back/Forward và một lần cold reload.
  await openApp(page);
  const url = page.url();
  await openPhoneOutput(page);
  await expect(output(page).getByRole('heading', { name: 'Output' })).toBeFocused();
  await expect(output(page).getByText('better-meetings.md', { exact: true })).toBeVisible();
  await expect(output(page).getByText('Edits are kept in this browser. Download to keep a copy in a file.')).toBeVisible();
  expect(await page.locator('dialog[open]').count()).toBe(1);
  expect(await page.locator('.pv-compact [aria-label="File menu"]').evaluate((el) => { (el as HTMLElement).focus(); return document.activeElement === el; })).toBe(false);
  const primary = [/^Word /, /^Markdown /, /^Print \/ Save PDF/, /^Copy Markdown/, /^Copy HTML/, /^Copy formatted text/, /^Share link/, /^Share with password/];
  const formats = [/^HTML /, /^EPUB /, /^LaTeX /, /^TextPack /, /^PDF with contents/, /^Slides PDF/, /^Open a vault for ZIP/];
  for (const [section, actions] of [[output(page), primary], [more(page), formats]] as const) {
    if (actions === formats) await output(page).getByRole('button', { name: /^More formats/ }).click();
    for (const label of actions) {
      const action = section.getByRole('button', { name: label });
      await expect(action).toHaveCount(1);
      await action.scrollIntoViewIfNeeded();
      const { width, height } = (await action.boundingBox())!;
      expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
    }
  }
  expect(primary.length + formats.length).toBe(15);
  await page.goBack();
  await expect(output(page).getByRole('button', { name: /^More formats/ })).toBeFocused();
  await page.goBack();
  await expect(trigger(page)).toBeFocused();
  expect(page.url()).toBe(url);
  await page.goForward();
  await expect(output(page)).toBeVisible();
  await page.setViewportSize({ width: 768, height: 1024 });
  await expect(output(page)).toBeHidden();
  await expect(page.getByRole('button', { name: 'Export', exact: true })).toHaveAttribute('aria-expanded', 'false');
  await page.setViewportSize({ width: 320, height: 568 });

  await openPhoneOutput(page);
  await page.keyboard.press('Shift+Tab');
  await expect(output(page).getByRole('button', { name: /^Publish vault/ })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(output(page).getByRole('button', { name: 'Close' })).toBeFocused();
  await output(page).getByRole('button', { name: /^More formats/ }).click();
  await more(page).getByRole('button', { name: 'Back', exact: true }).click();
  await expect(output(page).getByRole('button', { name: /^More formats/ })).toBeFocused();
  await output(page).getByRole('button', { name: /^More formats/ }).click();
  await page.keyboard.press('Escape');
  await expect(output(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(trigger(page)).toBeFocused();

  await fileMenu(page).click();
  await page.getByRole('dialog', { name: 'File', exact: true }).getByRole('button', { name: 'Output and share', exact: true }).click();
  await output(page).getByRole('button', { name: 'Close' }).click();
  await expect(trigger(page)).toBeFocused();

  await openPhoneOutput(page);
  await expect(output(page)).toBeVisible();
  const entries = await page.evaluate(() => history.length);
  await page.reload();
  await ready(page);
  await expect(output(page)).toBeVisible();
  expect(await page.evaluate(() => history.length)).toBe(entries);
  await page.goBack();
  await expect(trigger(page)).toBeFocused();
});

for (const fixture of ['draft', 'stress'] as const) {
  test(`Output: Markdown byte-exact · ${fixture}`, async ({ page }) => {
    const bytes = fixture === 'stress' ? readFileSync('docs/mobile-v2/handoff/fixtures/stress.md') : Buffer.from(draft);
    await openApp(page, bytes.toString());
    await openPhoneOutput(page);
    const saved = await download(page, /^Markdown /);
    expect(saved.bytes.equals(bytes)).toBe(true);
    await expect(page.locator('.pv-flash')).toContainText(`Download requested · ${saved.name}`);
  });
}

test('Output: Word tải bản A khi đổi sang tab B giữa lúc nạp exporter', async ({ page }) => {
  await openApp(page);
  let start!: () => void, resume!: () => void;
  const started = new Promise<void>(resolve => { start = resolve; });
  const held = new Promise<void>(resolve => { resume = resolve; });
  await page.route('**/studio-export-files.*.js', async route => { start(); await held; await route.continue(); });
  await openPhoneOutput(page);
  const saved = download(page, /^Word /);
  await started;
  await page.keyboard.press('Alt+n');
  await page.locator('.ed-ta').fill('# Document B\n\nDo not mix these tabs.');
  resume();
  const { bytes, name } = await saved;
  expect(name).toBe('better-meetings.docx');
  const files = unzipSync(bytes);
  expect(Object.keys(files)).toEqual(expect.arrayContaining(['[Content_Types].xml', '_rels/.rels', 'word/document.xml']));
  const word = await extractRawText({ buffer: bytes });
  expect(word.value).toContain('Chữ tiếng Việt 🌱.');
  expect(word.value).not.toContain('Document B');
  await expect(page.locator('.ed-ta')).toHaveValue(/Document B/);
  await expect(page.locator('.pv-flash')).toHaveText('Download requested · better-meetings.docx');
});

test('Output: Print / Save PDF in đúng tài liệu, hủy không báo đã tải', async ({ page }) => {
  await page.addInitScript(() => {
    window.print = () => {
      document.body.dataset.printed = document.querySelector('.md-doc h1')?.textContent ?? '';
      document.body.dataset.printTitle = document.title;
      document.body.dataset.slideCount = String(document.querySelectorAll('.slp-page').length);
      document.body.dataset.printCount = String(Number(document.body.dataset.printCount ?? '0') + 1);
      document.body.dataset.printToc = String(!!document.querySelector('.pv-ptoc'));
      dispatchEvent(new Event('afterprint'));
    };
  });
  await openApp(page);
  await openPhoneOutput(page);
  await output(page).getByRole('button', { name: /^Print \/ Save PDF/ }).click();
  await expect(page.locator('body')).toHaveAttribute('data-printed', 'Better meetings');
  await expect(page.locator('body')).toHaveAttribute('data-print-title', 'better-meetings');
  await expect(trigger(page)).toBeFocused();
  await expect(page.locator('.ed-ta')).toHaveValue(draft);
  await expect(page.getByText(/Download requested/)).toHaveCount(0);

  for (const [i, label] of ['PDF with contents', 'Slides PDF'].entries()) {
    await openPhoneOutput(page);
    await output(page).getByRole('button', { name: /^More formats/ }).click();
    await more(page).getByRole('button', { name: new RegExp('^' + label) }).click();
    await expect(page.locator('body')).toHaveAttribute('data-print-count', String(i + 2));
    await expect(page.locator('body')).toHaveAttribute('data-slide-count', label === 'Slides PDF' ? '2' : '0');
    await expect(page.locator('body')).toHaveAttribute('data-print-toc', String(label === 'PDF with contents'));
    await expect(trigger(page)).toBeFocused();
    await expect(page.locator('.ed-ta')).toHaveValue(draft);
  }
});

test('Output: HTML, EPUB, LaTeX và TextPack tải từ More formats', async ({ page }) => {
  await openApp(page);
  for (const [label, suffix] of [[/^HTML /, '.html'], [/^EPUB /, '.epub'], [/^LaTeX /, '.tex'], [/^TextPack /, '.textpack']] as const) {
    await openPhoneOutput(page);
    await output(page).getByRole('button', { name: /^More formats/ }).click();
    const saved = await download(page, label);
    expect(saved.name).toBe('better-meetings' + suffix);
    expect(saved.bytes.length).toBeGreaterThan(100);
  }
});

test('Output: copy và link mật khẩu dùng nội dung giả trên máy', async ({ page, context, browserName, baseURL }) => {
  test.skip(browserName !== 'chromium', 'Playwright chỉ cấp quyền clipboard trên Chromium');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const disallowed: string[] = [];
  await context.route(/^https?:/, async route => {
    const req = route.request();
    if (new URL(req.url()).origin === baseURL && req.method() === 'GET') return route.continue();
    disallowed.push(req.method());
    await route.abort();
  });
  await openApp(page);
  for (const [label, content] of [[/^Copy Markdown/, /^# Better meetings/], [/^Copy HTML/, /<h1/], [/^Copy formatted text/, /Better meetings/], [/^Share link/, /\/app\/#d=/]] as const) {
    await openPhoneOutput(page);
    await output(page).getByRole('button', { name: label }).click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toMatch(content);
    if (label.source.includes('formatted text')) {
      const rich = await page.evaluate(async () => {
        const [item] = await navigator.clipboard.read();
        return item?.types.includes('text/html') ? (await item.getType('text/html')).text() : '';
      });
      expect(rich).toContain('<h1');
    }
  }
  await openPhoneOutput(page);
  const protectedLink = output(page).getByRole('button', { name: /Share with password.*Soft expiry.*separately/ });
  await protectedLink.click();
  const dialog = page.getByRole('dialog', { name: 'Share with a password' });
  await expect(dialog.getByText(/Expiry is soft/)).toBeVisible();
  await page.goBack();
  await expect(dialog).toBeHidden();
  await expect(trigger(page)).toBeFocused();
  await page.goForward();
  await expect(output(page)).toBeVisible();
  await protectedLink.click();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(trigger(page)).toBeFocused();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/#d=/);
  await expect(page.getByText(/Copied protected link/)).toHaveCount(0);

  await openPhoneOutput(page);
  await protectedLink.click();
  const pass = 'synthetic test phrase';
  await dialog.locator('input[type=password]').fill(pass);
  await dialog.getByRole('combobox').selectOption({ label: '7 days' });
  await dialog.getByRole('button', { name: 'Copy link' }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText()), { timeout: 15000 }).toMatch(/\/app\/#e=[A-Za-z0-9_-]+$/);
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).not.toContain(pass);
  const recipient = await context.newPage();
  await recipient.goto(link);
  const unlock = recipient.getByRole('dialog', { name: 'Open protected document' });
  await unlock.locator('input[type=password]').fill(pass);
  await unlock.getByRole('button', { name: 'Open' }).click();
  await expect(recipient.locator('.ed-ta')).toHaveValue(draft);
  expect(disallowed).toEqual([]);
});

for (const label of ['Copy HTML', 'Copy formatted text']) {
  test(`Output: ${label} báo lỗi render qua live region trên phone`, async ({ page }) => {
    await page.route(/render\.worker[-.].+\.js$/, (route) => route.fulfill({
      contentType: 'text/javascript',
      body: 'self.onmessage = ({ data }) => self.postMessage({ id: data.id, ok: false });',
    }));
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await openApp(page);
    await openPhoneOutput(page);
    await output(page).getByRole('button', { name: new RegExp(`^${label}`) }).click();
    await expect(output(page)).toBeHidden();
    const flash = page.locator('.pv-phone-flash');
    await expect(flash).toHaveAttribute('role', 'status');
    await expect(flash).toHaveAttribute('aria-live', 'polite');
    await expect(flash).toBeVisible();
    await expect(flash).toHaveText('Copy failed');
    await expect(trigger(page)).toBeFocused();
    expect(errors).toEqual([]);
  });
}

test('Output: Save to file dùng handle, báo lỗi ghi và có đường tải Markdown', async ({ page }) => {
  await page.addInitScript((md) => {
    Object.assign(window, { showOpenFilePicker: async () => [{
      name: 'ORIGINAL FILE.md', getFile: async () => new File([md], 'ORIGINAL FILE.md'),
      queryPermission: async ({ mode }: { mode: string }) => {
        if (mode !== 'readwrite') throw new Error('Expected write permission check');
        const permission = document.body.dataset.writePermission ?? 'granted';
        document.body.dataset.checkedWritePermission = permission;
        return permission;
      },
      createWritable: async () => ({
        write: async () => { throw new DOMException('Disk full', 'QuotaExceededError'); },
        abort: async () => { document.body.dataset.aborted = 'true'; },
      }),
    }] });
  }, draft);
  await openApp(page);
  await page.getByRole('button', { name: /, Documents$/ }).click();
  await page.getByRole('button', { name: 'Open file…', exact: true }).click();
  await expect(page.locator('.pv-compact-title strong')).toHaveText('ORIGINAL FILE.md');
  await openPhoneOutput(page);
  await expect(output(page).getByText(/Saved to file/)).toBeVisible();
  await output(page).getByRole('button', { name: 'Save to file', exact: true }).click();
  const alert = page.locator('.pv-save-error');
  await expect(alert).toContainText('Save failed');
  await expect(page.locator('body')).toHaveAttribute('data-aborted', 'true');
  await page.locator('body').evaluate((body) => { body.dataset.writePermission = 'denied'; });
  await openPhoneOutput(page);
  await expect(page.locator('body')).toHaveAttribute('data-checked-write-permission', 'denied');
  await expect(output(page).getByRole('button', { name: 'Save to file', exact: true })).toHaveCount(0);
  await expect(output(page).getByText(/Couldn’t write to the original file.*Download a copy/)).toBeVisible();
  await output(page).getByRole('button', { name: 'Close', exact: true }).click();
  const [saved] = await Promise.all([page.waitForEvent('download'), alert.getByRole('button', { name: 'Export Markdown' }).click()]);
  // Linux WebKit normalizes spaces in suggested download filenames.
  expect(saved.suggestedFilename().replaceAll('_', ' ')).toBe('ORIGINAL FILE.md');
  expect(readFileSync((await saved.path())!, 'utf8')).toBe(draft);
  await expect(page.locator('.pv-flash')).toHaveText('Download requested · ORIGINAL FILE.md');
});

test('File Save as hủy picker trên phone, Output vẫn tải bản sao', async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, { showSaveFilePicker: async () => {
      document.body.dataset.picker = 'cancelled';
      throw new DOMException('Cancelled', 'AbortError');
    } });
  });
  await openApp(page);
  await fileMenu(page).click();
  await page.getByRole('button', { name: 'Save as…', exact: true }).click();
  await expect(page.locator('body')).toHaveAttribute('data-picker', 'cancelled');
  await expect(page.locator('.pv-flash').filter({ hasText: /saved|download requested/i })).toHaveCount(0);
  await openPhoneOutput(page);
  await expect(output(page).getByRole('button', { name: 'Save to file' })).toHaveCount(0);
  expect((await download(page, /^Markdown /)).bytes.toString()).toBe(draft);
});

test('Output: mở vault và tạo Static site ZIP trên máy', async ({ page }, info) => {
  await openApp(page);
  const requests: string[] = [];
  page.on('request', req => { if (req.method() !== 'GET') requests.push(req.method()); });
  const dir = info.outputPath('synthetic-vault');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'Home.md'), draft);
  await openPhoneOutput(page);
  await output(page).getByRole('button', { name: /^More formats/ }).click();
  const [picker] = await Promise.all([
    page.waitForEvent('filechooser'),
    more(page).getByRole('button', { name: /^Open a vault for ZIP/ }).click(),
  ]);
  await picker.setFiles(dir);
  await expect(page.locator('.pv')).toHaveAttribute('data-ws', '1');
  await openPhoneOutput(page);
  await output(page).getByRole('button', { name: /^Publish vault/ }).click();
  const site = page.getByRole('dialog', { name: 'Export static site' });
  await expect(site).toBeVisible();
  await page.goBack();
  await expect(site).toBeHidden();
  await expect(trigger(page)).toBeFocused();
  await openPhoneOutput(page);
  await output(page).getByRole('button', { name: /^More formats/ }).click();
  await more(page).getByRole('button', { name: /^Static site ZIP/ }).click();
  const [saved] = await Promise.all([
    page.waitForEvent('download'),
    site.getByRole('button', { name: 'Export zip' }).click(),
  ]);
  expect(saved.suggestedFilename()).toMatch(/-site\.zip$/);
  expect(Object.keys(unzipSync(readFileSync((await saved.path())!)))).toEqual(expect.arrayContaining(['index.html', 'home.html']));
  expect(requests).toEqual([]);
});

test('Inspector: skill copy giữ Overview, Findings và Outline trên phone', async ({ page }) => {
  await page.goto('/app/inspect/');
  await page.getByRole('button', { name: 'Try an example' }).click();
  await page.getByRole('button', { name: 'Edit a copy' }).click();
  await page.waitForURL('**/app/');
  await expect(page.locator('.pv')).toHaveAttribute('data-ws', '1');
  await page.locator('.pv-compact').getByRole('button', { name: 'Outline', exact: true }).click();
  const inspector = page.getByRole('dialog', { name: 'Inspector', exact: true });
  await expect(inspector.getByRole('tab')).toHaveCount(3);
  for (const tab of ['Overview', 'Findings', 'Outline']) {
    await inspector.getByRole('tab', { name: new RegExp('^' + tab) }).click();
    await expect(inspector.getByRole('tabpanel', { name: new RegExp('^' + tab) })).toBeVisible();
    if (tab === 'Findings') {
      await inspector.getByText('Document checks', { exact: true }).click();
      await expect(inspector.getByRole('heading', { name: 'Writing', exact: true })).toBeVisible();
    }
  }
  await inspector.getByRole('button', { name: 'Close Inspector' }).click();
  await expect(inspector).toBeHidden();

  await expect(viewTab(page, 'Read')).toBeVisible();
  await page.locator('.ed-ta').fill('# Skill with a cursor issue ');
  await page.locator('.pv-keys-done').click();
  await fileMenu(page).click();
  await page.getByRole('button', { name: 'Issue on this line: Trailing whitespace', exact: true }).click();
  await expect(inspector.getByRole('tab')).toHaveCount(3);
  await expect(inspector.getByRole('tab', { name: /^Findings/ })).toHaveAttribute('aria-selected', 'true');
  await expect(inspector.getByRole('button', { name: 'Line 1: Trailing whitespace', exact: true })).toBeFocused();
});

test('Inspector: một sheet, đổi đủ tab, History và Notes thật', async ({ page }) => {
  await openApp(page, '---\ntitle: Notes\n---\n' + draft);
  await viewTab(page, 'Read').click();
  await page.locator('.pv-out .md-doc p').first().evaluate((paragraph) => {
    const range = document.createRange();
    range.selectNodeContents(paragraph);
    getSelection()?.removeAllRanges();
    getSelection()?.addRange(range);
  });
  await page.getByRole('toolbar', { name: 'Highlight selection' }).getByRole('button', { name: 'Highlight: yellow' }).click();
  await page.locator('.pv-compact').getByRole('button', { name: 'Outline', exact: true }).click();
  const inspector = page.getByRole('dialog', { name: 'Inspector', exact: true });
  await expect(inspector.getByRole('heading', { name: 'Inspector' })).toBeVisible();
  await expect(phoneInspectorClose(page)).toBeFocused();
  for (const section of ['Properties', 'Checks', 'History', 'Notes', 'Outline']) {
    const tab = inspector.getByRole('tab', { name: new RegExp('^' + section) });
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('.pv-insp')).toHaveCount(1);
    if (section === 'History') {
      await inspector.getByRole('button', { name: 'HISTORY', exact: true }).click();
      await expect(inspector.getByRole('button', { name: /Snapshot now/i })).toBeEnabled();
    }
    if (section === 'Notes') await expect(inspector.getByText('1 highlight', { exact: true })).toBeVisible();
  }
  await page.goBack();
  await expect(inspector).toBeHidden();
  await expect(page.locator('.pv-compact').getByRole('button', { name: 'Outline', exact: true })).toBeFocused();
  await page.goForward();
  await expect(phoneInspectorClose(page)).toBeFocused();
  await expect(inspector.getByRole('tab', { name: 'Outline', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Escape');
  await expect(inspector).toBeHidden();
  await expect(page.locator('.pv-compact').getByRole('button', { name: 'Outline', exact: true })).toBeFocused();
  await openPhoneOutput(page);
  await expect(output(page).getByText(/Notes stay in this browser/)).toBeVisible();
});
