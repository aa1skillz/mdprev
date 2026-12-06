import { expect, test, type Locator, type Page } from '@playwright/test';
import { fileMenu, openView, phoneFile, phoneFileAction, ready, viewTab } from './helpers';

test.use({ isMobile: true, hasTouch: true, reducedMotion: 'reduce' });

async function fits(sheet: Locator, scrollable = false) {
  await expect(sheet).toBeVisible();
  expect(await sheet.evaluate((box, canScroll) => {
    const viewport = visualViewport!;
    const panel = box.getBoundingClientRect();
    const body = box.querySelector('.pv-file-body')!;
    const content = body.getBoundingClientRect();
    return panel.top >= viewport.offsetTop - 1 && panel.bottom <= viewport.offsetTop + viewport.height + 1 &&
      (canScroll || body.scrollHeight <= body.clientHeight + 1) &&
      [...body.querySelectorAll('button, a')].every((item) => {
        const rect = item.getBoundingClientRect();
        return rect.height >= 44 && (canScroll || (rect.top >= content.top && rect.bottom <= content.bottom));
      });
  }, scrollable)).toBe(true);
}

for (const [width, height] of [[360, 740], [390, 844]] as const) {
  test(`File and both View faces fit at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(() => {
      localStorage.setItem('mdprev-md', '# Production database failover and incident response checklist\n\nA paragraph.\n\n## Second\n\nAnother paragraph.');
      localStorage.setItem('mdprev-md-nav-mode', 'always');
      localStorage.setItem('mdprev-theme', 'light');
    });
    await page.goto('/app/');
    const mode = viewTab(page, 'Read');
    await expect(mode).toBeVisible();
    const header = page.locator('.pv-compact');
    const bounds = await mode.boundingBox();
    await mode.tap();
    await expect(viewTab(page, 'Edit')).toBeVisible();
    expect(await viewTab(page, 'Edit').boundingBox()).toEqual(bounds);
    const buttons = header.getByRole('button');
    await expect(buttons).toHaveCount(6);
    const name = 'production-database-failover-and-incident-response-checklist.md';
    for (const [index, label] of [`Documents, ${name}, saved`, 'Edit', 'Find', 'Switch to dark theme', 'Zen mode', 'File and view'].entries()) {
      await expect(buttons.nth(index)).toHaveAccessibleName(label);
    }
    await expect(header).toHaveText('');
    await expect(buttons.first().locator('svg use')).toHaveAttribute('href', '#phone-brand-mark');
    await expect(buttons.first().locator('.pv-save-dot')).not.toHaveAttribute('data-unsaved');
    await expect(buttons.last().locator('svg path')).toHaveAttribute('d', /^M4 4h6v6/);
    await expect(buttons.last()).toHaveText('');
    const theme = buttons.nth(3);
    await expect(theme.locator('.ic-moon')).toBeVisible();
    await theme.tap();
    await expect(theme).toHaveAccessibleName('Switch to light theme');
    await expect(theme.locator('.ic-sun')).toBeVisible();
    await expect(theme.locator('.ic-moon')).toBeHidden();
    await theme.tap();
    await expect(theme).toHaveAccessibleName('Switch to dark theme');
    let right = 0;
    for (const button of await buttons.all()) {
      const rect = (await button.boundingBox())!;
      expect(Math.min(rect.width, rect.height)).toBeGreaterThanOrEqual(44);
      expect(rect.x).toBeGreaterThanOrEqual(right);
      right = rect.x + rect.width;
    }
    expect(right).toBeLessThanOrEqual(width);

    const zen = header.getByRole('button', { name: 'Zen mode', exact: true });
    const studio = page.locator('.pv[data-pv]');
    await zen.tap();
    await expect(studio).toHaveAttribute('data-zread', '1');
    await page.keyboard.press('Escape');
    await expect(studio).not.toHaveAttribute('data-zen');
    await viewTab(page, 'Edit').tap();
    await zen.tap();
    await expect(studio).toHaveAttribute('data-zen', '1');
    await expect(studio).not.toHaveAttribute('data-zread');
    await page.keyboard.press('Escape');
    await expect(studio).not.toHaveAttribute('data-zen');
    await page.getByRole('button', { name: 'Done editing' }).tap();
    await viewTab(page, 'Read').tap();

    const nav = page.locator('.pv-section-nav');
    const sheet = phoneFile(page);
    const opener = fileMenu(page);
    await expect(nav).toBeVisible();
    await opener.tap();
    await fits(sheet);
    await page.evaluate(() => document.fonts.ready);
    const filename = sheet.locator('.pv-phone-filename');
    await expect(filename).toHaveText(name);
    await expect(filename.locator('bdi')).toHaveText(/\.md$/);
    expect(await filename.locator('span').evaluate((stem) =>
      stem.scrollWidth > stem.clientWidth && getComputedStyle(stem).textOverflow === 'ellipsis'
    )).toBe(true);
    expect(await filename.evaluate((el) => el.querySelector('bdi')!.getBoundingClientRect().right <= el.getBoundingClientRect().right + 1)).toBe(true);
    await expect(sheet.getByRole('tabpanel', { name: 'File' }).locator('.pv-file-grid span')).toHaveText([
      'Present', 'Documents', 'New tab', 'Template', 'Save as', 'Output', 'Images', 'Paste', 'Clear', 'Outline', 'Commands', 'Inspect',
    ]);
    const replace = sheet.getByRole('button', { name: 'Paste (replace with clipboard)', exact: true });
    await expect(replace).toHaveText('Paste');
    await expect(nav).toBeHidden();
    await openView(page, { touch: true });
    await fits(sheet);
    await expect(nav).toBeHidden();
    await expect(sheet.getByRole('switch', { name: 'Spellcheck' })).toHaveCount(0);
    await expect(sheet.getByRole('button', { name: /^(Undo|Redo)$/ })).toHaveCount(0);
    const navigator = sheet.getByRole('group', { name: 'Section navigator' });
    await navigator.getByRole('button', { name: 'Hidden' }).tap();
    await expect.poll(() => page.evaluate(() => localStorage.getItem('mdprev-md-nav-mode'))).toBe('hidden');
    await navigator.getByRole('button', { name: 'Always' }).tap();
    await expect(page.locator(':modal')).toHaveCount(1);
    await page.keyboard.press('Control+/');
    await expect(page.locator('.pal')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(opener).toBeFocused();
    await expect(nav).toBeVisible();

    await viewTab(page, 'Edit').tap();
    const status = page.locator('.pv-phone-edit-status');
    await expect(status.locator('.pv-phone-filename')).toHaveText(name);
    await expect(status).toContainText(/Ln \d+, Col \d+ · Saved/);
    await openView(page, { touch: true });
    await fits(sheet, true);
    await expect(sheet.getByRole('switch', { name: 'Spellcheck' })).toBeVisible();
    await page.goBack();
    await expect(sheet).toBeHidden();
    await expect(opener).toBeFocused();

    await opener.tap();
    const fromTemplate = sheet.getByRole('button', { name: 'Template' });
    await fromTemplate.tap();
    await expect(sheet.getByRole('heading', { name: 'New from template' })).toBeFocused();
    await expect(sheet.locator('select')).toHaveCount(0);
    await expect(page.locator(':modal')).toHaveCount(1);
    await sheet.getByRole('button', { name: 'Back' }).tap();
    await expect(fromTemplate).toBeFocused();
    await fromTemplate.tap();
    await page.goBack();
    await expect(fromTemplate).toBeFocused();
    await fromTemplate.tap();
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(opener).toBeFocused();
    await opener.tap();
    await sheet.getByRole('button', { name: 'Close File and View' }).tap();
    await expect(opener).toBeFocused();
    await opener.tap();
    await sheet.getByRole('button', { name: 'Documents', exact: true }).tap();
    await expect(page.getByRole('dialog', { name: 'Documents', exact: true })).toBeVisible();
    await expect(page.locator(':modal')).toHaveCount(1);
    await page.goBack();
    await expect(page.locator(':modal')).toHaveCount(0);
    await expect(opener).toBeFocused();
    await opener.tap();
    await expect(sheet).toBeVisible();
    await page.setViewportSize({ width: 768, height });
    await expect(sheet).toBeHidden();
    await expect(page.locator('html')).toHaveCSS('overflow-y', 'visible');
    await page.setViewportSize({ width, height });
    await expect(header).toBeVisible();
    await expect(sheet).toBeHidden();
    await opener.tap();
    await sheet.getByRole('button', { name: 'Template' }).tap();
    await sheet.getByRole('button', { name: /^README\b/ }).tap();
    await expect(page.locator('.ed-ta')).toHaveValue(/^# Project name/);
    await expect(page.locator(':modal')).toHaveCount(0);
  });
}

test('the sample notice floats, Clear sample skips confirmation and one edit removes the label', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/app/');
  await page.getByRole('button', { name: 'Try a sample', exact: true }).tap();
  const label = page.locator('.pv-compact-sample');
  const notice = page.getByRole('status').filter({ hasText: 'Sample loaded. Edit it or choose Clear sample in File.' });
  await expect(label).toHaveText('Sample');
  await expect(notice).toBeVisible();
  await expect(notice).toHaveCSS('position', 'fixed');
  await expect(notice).not.toBeFocused();
  await expect(page.locator('.pv-samplebar')).toHaveCount(0);
  const heading = page.locator('.md-doc h1');
  await expect(heading).toHaveText('Better meetings');
  const before = await heading.boundingBox();
  await fileMenu(page).tap();
  await expect(notice).toHaveCount(0);
  await page.keyboard.press('Escape');
  expect(await heading.boundingBox()).toEqual(before);
  await fileMenu(page).tap();
  await phoneFile(page).getByRole('button', { name: 'Clear sample', exact: true }).tap();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await page.locator('.pv-empty').getByRole('button', { name: 'Load sample' }).tap();
  await expect(label).toBeVisible();
  await viewTab(page, 'Edit').tap();
  await page.locator('.ed-ta').press('End');
  await page.locator('.ed-ta').press('x');
  await expect(label).toHaveCount(0);
  await page.getByRole('button', { name: 'Done editing' }).tap();
  await fileMenu(page).tap();
  await expect(phoneFile(page).getByRole('button', { name: 'Clear', exact: true })).toBeVisible();
});

test('Escape cancels File while its chunk is loading', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.addInitScript(() => localStorage.setItem('mdprev-md', '# First\n\n## Second'));
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const asset = '**/MobileFileSheet.*.js';
  await page.route(asset, async (route) => {
    await gate;
    await route.continue();
  });
  await page.goto('/app/');
  await viewTab(page, 'Read').tap();
  const nav = page.locator('.pv-section-nav');
  await expect(nav).toBeVisible();
  const requested = page.waitForRequest(asset);
  await fileMenu(page).tap();
  const request = await requested;
  try {
    await expect(nav).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(nav).toBeVisible();
  } finally {
    release();
  }
  await page.evaluate(async (url) => { await import(url); }, request.url());
  await expect(phoneFile(page)).toBeHidden();
  await expect(page.locator(':modal')).toHaveCount(0);
  await expect(page.locator('html')).toHaveCSS('overflow-y', 'visible');
});

async function startWithPreviousPage(page: Page) {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.addInitScript(() => localStorage.setItem('mdprev-md', '# Notes'));
  await page.goto('/features/');
  await page.goto('/app/');
  await expect(fileMenu(page)).toBeVisible();
}

for (const [label, chunk, dialog] of [
  ['Output', 'MobileOutput', 'Output'],
  ['Documents', 'MobileDocuments', 'Documents'],
  ['Images', 'StudioAssets', 'Images'],
  ['New from template…', 'MobileFileSheet', 'File'],
] as const) {
  test(`Back cancels ${label} before its chunk loads`, async ({ page }) => {
    await startWithPreviousPage(page);
    const template = chunk === 'MobileFileSheet';
    const opener = template ? viewTab(page, 'Read') : fileMenu(page);
    if (template) await ready(page);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const asset = `**/${chunk}.*.js`;
    await page.route(asset, async (route) => {
      await gate;
      await route.continue();
    });
    const requested = page.waitForRequest(asset);
    if (template) {
      // File's template face is synchronous once File is open. The palette opens it cold.
      await opener.focus();
      await page.keyboard.press('Control+/');
      const palette = page.getByRole('dialog', { name: 'Command palette' });
      await palette.getByRole('textbox').fill('new from template');
      await palette.getByText(label, { exact: true }).tap();
    } else {
      await phoneFileAction(page, label, { touch: true });
    }
    const request = await requested;
    const destination = page.getByRole('dialog', { name: dialog, exact: true });
    try {
      await expect(phoneFile(page)).toBeHidden();
      await expect(destination).toBeHidden();
      await page.goBack();
      await expect(page).toHaveURL(/\/app\/$/);
      await expect(opener).toBeFocused();
    } finally {
      release();
    }
    await page.evaluate(async (url) => { await import(url); }, request.url());
    await expect(destination).toBeHidden();
    await page.goForward();
    await expect(page).toHaveURL(/\/app\/$/);
    await expect(phoneFile(page)).toBeHidden();
    await expect(destination).toBeHidden();
    await expect(page.locator(':modal')).toHaveCount(0);
    await expect(page.locator('html')).toHaveCSS('overflow-y', 'visible');
  });
}

test('Forward does not reopen File on top of Images', async ({ page }) => {
  await startWithPreviousPage(page);
  await phoneFileAction(page, 'Images', { touch: true });
  const images = page.getByRole('dialog', { name: 'Images', exact: true });
  await expect(images).toBeFocused();
  // Let the handoff finish before revisiting its forward entry.
  await expect.poll(() => page.evaluate(() => history.state?.mdprevSheet ?? null)).toBeNull();
  await page.goForward();
  await expect(phoneFile(page)).toBeHidden();
  await expect(images).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(images).toBeHidden();
  await expect(fileMenu(page)).toBeFocused();
});

test('File View undoes and redoes typing after Done editing', async ({ page }) => {
  await startWithPreviousPage(page);
  await viewTab(page, 'Read').tap();
  await viewTab(page, 'Edit').tap();
  const editor = page.locator('.ed-ta');
  const done = page.getByRole('button', { name: 'Done editing' });
  const sheet = phoneFile(page);
  const undo = sheet.getByRole('button', { name: 'Undo', exact: true });
  const redo = sheet.getByRole('button', { name: 'Redo', exact: true });
  await editor.tap();
  await editor.press('End');
  await editor.press('x');
  await expect(editor).toHaveValue('# Notesx');
  await done.tap();
  await openView(page, { touch: true });
  await expect(undo).toBeEnabled();
  await expect(redo).toBeDisabled();
  await undo.tap();
  await expect(sheet).toBeHidden();
  await expect(editor).toHaveValue('# Notes');

  await done.tap();
  await openView(page, { touch: true });
  await expect(undo).toBeDisabled();
  await expect(redo).toBeEnabled();
  await redo.tap();
  await expect(sheet).toBeHidden();
  await expect(editor).toHaveValue('# Notesx');
});

test('Welcome loads the requested phone action without starting a draft', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/');
  const welcome = page.getByRole('button', { name: 'Start writing', exact: true });
  await expect(welcome).toBeVisible();
  const mark = page.locator('.pv-compact .pv-documents-go');
  await expect(mark).toHaveAccessibleName('Documents, untitled.md, not saved');
  await expect(mark.locator('.pv-save-dot')).toHaveAttribute('data-unsaved', '');
  await page.locator('[data-phone-static]').getByRole('button', { name: 'File and view' }).tap();
  await expect(phoneFile(page).getByRole('link', { name: 'About', exact: true })).toBeVisible();
  await expect(phoneFile(page).getByRole('link', { name: 'Inspect', exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(fileMenu(page)).toBeFocused();
  await expect(welcome).toBeVisible();
});

test('View scrolls below the pinned controls on a short phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 520 });
  await page.addInitScript(() => localStorage.setItem('mdprev-md', '# Notes'));
  await page.goto('/app/');
  await openView(page, { touch: true });
  const sheet = phoneFile(page);
  const body = sheet.getByRole('tabpanel');
  const close = sheet.getByRole('button', { name: 'Close File and View' });
  const pinned = await close.boundingBox();
  await expect(body).toHaveAttribute('data-more', '');
  await body.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await expect(body).not.toHaveAttribute('data-more');
  await expect(body.getByRole('button', { name: 'Pop out' })).toBeInViewport();
  expect(await close.boundingBox()).toEqual(pinned);
});

test('Documents uses a rounded keyboard focus ring and Back closes one layer', async ({ page }) => {
  await startWithPreviousPage(page);
  const opener = page.locator('.pv-compact').getByRole('button', { name: /^Documents,/ });
  const documents = page.getByRole('dialog', { name: 'Documents', exact: true });
  const back = documents.getByRole('button', { name: 'Back to document' });
  await opener.tap();
  await expect(back).toBeFocused();
  await expect(back).toHaveCSS('outline-style', 'none');
  expect(parseFloat(await back.evaluate((button) => getComputedStyle(button).borderTopLeftRadius))).toBeGreaterThan(0);
  const filter = documents.getByRole('searchbox', { name: 'Filter documents' });
  await expect(filter).toHaveCSS('border-top-width', '0px');
  expect(parseFloat(await filter.evaluate((input) => getComputedStyle(input).borderTopLeftRadius))).toBeGreaterThan(0);
  await filter.fill('no match');
  await expect(documents.getByText('No matching documents.')).toBeVisible();
  await filter.clear();
  await expect(documents.locator('.mds-current')).toHaveText('Current');
  const actions = documents.getByRole('button', { name: /^Actions for / });
  await actions.tap();
  await expect(actions).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(actions).toHaveAttribute('aria-expanded', 'false');
  await expect(documents).toBeVisible();
  await actions.tap();
  await page.goBack();
  await expect(actions).toHaveAttribute('aria-expanded', 'false');
  await expect(documents).toBeVisible();
  await page.goBack();
  await expect(documents).toBeHidden();

  await opener.focus();
  await page.keyboard.press('Enter');
  await expect(back).toBeFocused();
  await expect(back).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Escape');
  await expect(opener).toBeFocused();
});

test('A newly opened file announces its name without taking focus', async ({ page }) => {
  await startWithPreviousPage(page);
  const name = 'Incident handoff.md';
  await page.getByLabel('Choose a Markdown file').setInputFiles({
    name, mimeType: 'text/markdown', buffer: Buffer.from('# Handoff'),
  });
  const toast = page.getByRole('status').filter({ hasText: `Opened ${name}` });
  await expect(toast).toBeVisible();
  await expect(toast).not.toBeFocused();
  await expect(page.locator('.pv-documents-go')).toHaveAccessibleName(`Documents, ${name}, saved`);
  await expect(toast).toBeHidden({ timeout: 4000 });
});

test('Theme has the dark-mode label before AppBar loads and keeps Tab focus when Studio hydrates', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.emulateMedia({ colorScheme: 'dark' });
  let releaseBar!: () => void;
  let releaseStudio!: () => void;
  const bar = new Promise<void>((resolve) => { releaseBar = resolve; });
  const studio = new Promise<void>((resolve) => { releaseStudio = resolve; });
  await page.route('**/AppBarScript*.js', async (route) => { await bar; await route.continue(); });
  await page.route('**/MarkdownStudio.*.js', async (route) => { await studio; await route.continue(); });
  const fallback = page.locator('[data-phone-static]');
  const theme = fallback.getByRole('button', { name: 'Switch to light theme' });
  try {
    await page.goto('/app/', { waitUntil: 'commit' });
    await expect(theme).toHaveAttribute('title', 'Switch to light theme');
    await expect(theme).toBeEnabled();
    await fallback.getByRole('button', { name: 'Find', exact: true }).focus();
    await page.keyboard.press('Tab');
    await expect(theme).toBeFocused();
    releaseBar();
  } finally {
    releaseBar();
    releaseStudio();
  }
  const liveTheme = page.locator('.pv-compact:not([data-phone-static])').getByRole('button', { name: 'Switch to light theme' });
  await expect(liveTheme).toBeFocused();
  await expect(fallback).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('Reopen through Documents keeps the dialog open without announcing an open', async ({ page }) => {
  await startWithPreviousPage(page);
  const opener = page.locator('.pv-compact').getByRole('button', { name: /^Documents,/ });
  const documents = page.getByRole('dialog', { name: 'Documents', exact: true });
  await opener.tap();
  await documents.getByRole('button', { name: /^Actions for notes\.md$/ }).tap();
  await documents.getByRole('button', { name: 'Close', exact: true }).tap();
  await documents.getByRole('button', { name: 'Reopen', exact: true }).tap();
  await expect(documents).toBeVisible();
  await expect(documents.locator('[aria-current=true]')).toContainText('notes.md');
  await expect(page.locator('.pv-phone-flash')).not.toHaveAttribute('data-opened');
});

test('The open toast disappears when typing brings up the Markdown keys', async ({ page }) => {
  await startWithPreviousPage(page);
  await page.getByLabel('Choose a Markdown file').setInputFiles({
    name: 'Typing.md', mimeType: 'text/markdown', buffer: Buffer.from('# Typing'),
  });
  const toast = page.locator('.pv-phone-flash[data-opened]');
  await expect(toast).toBeVisible();
  await viewTab(page, 'Edit').tap();
  await page.locator('.ed-ta').tap();
  await expect(page.locator('html')).toHaveAttribute('data-kb', '');
  await expect(toast).toHaveText('Opened Typing.md');
  await expect(toast).toBeHidden();
});

test('File opens the Skill inspector from the app slot', async ({ page }) => {
  await startWithPreviousPage(page);
  await fileMenu(page).tap();
  const sheet = phoneFile(page);
  await expect(sheet.getByRole('link', { name: 'About', exact: true })).toHaveCount(0);
  await sheet.getByRole('link', { name: 'Inspect', exact: true }).tap();
  await expect(page).toHaveURL(/\/app\/inspect\/$/);
});

test('Present leads the File grid and closes back to File at 360×640', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.addInitScript(() => localStorage.setItem('mdprev-md', '# Notes\n\nOne paragraph.'));
  await page.goto('/app/');
  await ready(page);
  const opener = fileMenu(page);
  await opener.tap();
  const sheet = phoneFile(page);
  await fits(sheet);
  const grid = sheet.locator('.pv-file-grid');
  const present = grid.getByRole('button', { name: 'Present', exact: true });
  await expect(grid.locator(':scope > :first-child')).toHaveText('Present');
  await expect(present.locator('svg')).toBeVisible();
  const tile = (await present.boundingBox())!;
  const next = (await grid.getByRole('button', { name: 'Documents' }).boundingBox())!;
  expect(tile.height).toBeGreaterThanOrEqual(56);
  expect(tile.width).toBeGreaterThan(2 * next.width);
  expect(tile.y + tile.height).toBeLessThanOrEqual(next.y);
  const slides = page.getByRole('dialog', { name: 'Slides', exact: true });
  await present.tap();
  await expect(slides).toBeVisible();
  await expect(sheet).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(slides).toBeHidden();
  await expect(opener).toBeFocused();

  await opener.tap();
  await present.tap();
  await expect(slides).toBeVisible();
  await slides.dispatchEvent('cancel', { cancelable: true });
  await expect(slides).toBeHidden();
  await expect(opener).toBeFocused();
});

for (const width of [360, 390]) test('header offers Present only for a deck and preserves icon positions at ' + width + 'px', async ({ page }) => {
  await page.setViewportSize({ width, height: 740 });
  await page.addInitScript(() => localStorage.setItem('mdprev-md', '# Notes\n\nOne paragraph.'));
  await page.goto('/app/');
  await ready(page);
  const header = page.locator('.pv-compact');
  const present = header.getByRole('button', { name: 'Present', exact: true });
  const icons = header.locator('[data-phone-action]:not([data-phone-action="documents"])');
  const editor = page.locator('.ed-ta');
  await expect(editor).toHaveValue('# Notes\n\nOne paragraph.');
  await expect(page.locator('.pv-modetag')).toHaveText('READY');
  await expect(present).toHaveCount(0);
  await expect(icons).toHaveCount(5);
  const positions = () => icons.evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().x));
  const before = await positions();
  await editor.fill(['# Opening\n\nFirst point.', '## Body\n\nSecond point.', '## End\n\nThird point.'].join('\n\n---\n\n'));
  await page.getByRole('button', { name: 'Done editing' }).tap();
  await expect(present).toBeVisible();
  await expect(icons).toHaveCount(5);
  expect(await positions()).toEqual(before);
  const chip = (await present.boundingBox())!;
  const logo = (await header.getByRole('button', { name: /^Documents,/ }).boundingBox())!;
  expect(chip.x).toBeGreaterThanOrEqual(logo.x + logo.width);
  expect(chip.x + chip.width).toBeLessThanOrEqual(before[0]!);
  expect(chip.height).toBeGreaterThanOrEqual(44);
  await present.tap();
  const slides = page.getByRole('dialog', { name: 'Slides', exact: true });
  await expect(slides).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(slides).toBeHidden();
  await expect(present).toBeFocused();
  await editor.fill('# Ordinary again\n\nOne paragraph.');
  await page.getByRole('button', { name: 'Done editing' }).tap();
  await expect(header).toBeVisible();
  await expect(header.locator('.pv-phone-present')).toHaveCount(0);
});
