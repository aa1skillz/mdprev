import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { openPhoneOutput, phoneFileAction, viewTab } from './helpers';

test.use({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });

const source = readFileSync('docs/mobile-v2/handoff/fixtures/stress.md', 'utf8')
  + '\n## ' + 'UnbrokenHeading'.repeat(14) + '\n\n'
  + Array.from({ length: 24 }, (_, i) => `## Section ${i}\n\n${'Paragraph. '.repeat(32)}`).join('\n\n');
const editor = (page: Page) => page.locator('.ed-ta');
const header = (page: Page) => page.locator('.pv-compact');
const mode = (page: Page, name: string) => header(page).getByRole('button', { name: name === 'Documents' ? /^Documents,/ : name, exact: true });
const documents = (page: Page) => page.getByRole('button', { name: /^Documents,/ }).first();
const output = (page: Page) => page.getByRole('dialog', { name: 'Output', exact: true });
const inspector = (page: Page) => page.getByRole('dialog', { name: 'Inspector', exact: true });

async function open(page: Page) {
  await page.addInitScript((md) => {
    localStorage.setItem('mdprev-md', md);
    localStorage.setItem('mdprev-welcomed', '1');
  }, source);
  await page.goto('/app/');
  await expect(editor(page)).toBeEditable();
  await expect(editor(page)).toHaveValue(source);
}

async function hitbox(control: Locator, label: string) {
  await expect(control).toBeVisible();
  await control.scrollIntoViewIfNeeded();
  const box = (await control.boundingBox())!;
  expect.soft(box.width, label).toBeGreaterThanOrEqual(44);
  expect.soft(box.height, label).toBeGreaterThanOrEqual(44);
  expect.soft(await control.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
  }), label).toBe(true);
  return [box.width, box.height];
}

for (const [width, height] of [[320, 568], [360, 800], [390, 844], [412, 915], [430, 932]] as const) {
  test(`Slice 5 · hitboxes at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    const sizes: Record<string, number[]> = {};
    for (const name of ['Read', 'Find', 'File and view', 'Documents']) sizes[name] = await hitbox(mode(page, name), name);
    await viewTab(page, 'Read').click();
    sizes.Edit = await hitbox(mode(page, 'Edit'), 'Edit');
    await viewTab(page, 'Edit').click();
    await documents(page).click();
    const docs = page.getByRole('dialog', { name: 'Documents' });
    await expect(docs.locator('.mds-name[aria-current=true]')).toContainText('Current');
    sizes.Current = await hitbox(docs.locator('.mds-name[aria-current=true]'), 'Current document row');
    const actions = docs.getByRole('button', { name: /^Actions for / }).first();
    sizes.Actions = await hitbox(actions, 'Actions');
    await actions.click();
    const close = docs.getByRole('button', { name: 'Close', exact: true });
    sizes.CloseTab = await hitbox(close, 'Close tab');
    await close.click();
    const reopen = docs.getByRole('button', { name: 'Reopen', exact: true }).first();
    sizes.Reopen = await hitbox(reopen, 'Reopen');
    await reopen.click();
    await docs.getByRole('button', { name: 'Back to document' }).click();

    await openPhoneOutput(page);
    sizes.CloseOutput = await hitbox(output(page).getByRole('button', { name: 'Close' }), 'Close Output');
    await page.keyboard.press('Escape');
    await phoneFileAction(page, 'Outline');
    sizes.CloseInspector = await hitbox(inspector(page).getByRole('button', { name: 'Close Inspector' }), 'Close Inspector');
    await page.keyboard.press('Escape');
    await editor(page).focus();
    await expect(page.locator('html')).toHaveAttribute('data-kb', '');
    for (const key of await page.locator('.pv-keys button').all()) {
      const name = (await key.getAttribute('aria-label'))!;
      sizes[`Key ${name}`] = await hitbox(key, name);
    }
    console.log(`${width}px ${JSON.stringify(sizes)}`);
  });
}

async function fits(surface: Locator) {
  await expect(surface).toBeVisible();
  expect.soft(await surface.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
}

async function scrolls(surface: Locator) {
  await expect.poll(() => surface.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
    return el.scrollTop;
  })).toBeGreaterThan(0);
}

test('Slice 5 · the first keystrokes keep the editor and key nodes', async ({ page }) => {
  await page.goto('/app/');
  await expect(page.getByRole('group', { name: 'Welcome to mdprev' })).toBeVisible();
  await expect(editor(page)).toBeEditable();
  const textNode = await editor(page).elementHandle();
  const keys = page.locator('.pv-keys');
  const keysNode = await keys.elementHandle();
  await page.keyboard.press('Shift+T');
  await page.keyboard.type('he first line');
  await expect(editor(page)).toHaveValue('The first line');
  expect(await editor(page).evaluate((el, before) => el === before, textNode)).toBe(true);
  expect(await keys.evaluate((el, before) => el === before, keysNode)).toBe(true);
});

test('Slice 5 · 200% text at 320px, local keyboard scrolling and no extra landmark', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await expect(page.getByRole('main')).toHaveCount(1);
  const root = page.locator('html');
  const read = mode(page, 'Read');
  await expect(mode(page, 'Edit')).toHaveCount(0);
  await expect(read).toBeVisible();
  const readOrder = await page.evaluate(() => {
    const order = ['.pv-compact', '.ed-ta', '.pv-keys'];
    return order.slice(1).every((sel, index) => Boolean(document.querySelector(order[index]!)!
      .compareDocumentPosition(document.querySelector(sel)!) & Node.DOCUMENT_POSITION_FOLLOWING));
  });
  expect.soft(readOrder).toBe(true);

  await read.click();
  const preview = page.locator('.pv-out');
  const prose = preview.locator('.md-doc');
  await expect(prose).toHaveCSS('font-size', '18px');
  await page.addStyleTag({ content: 'html { font-size: 200%; }' });
  await expect(prose).toHaveCSS('font-size', '36px');
  await mode(page, 'Edit').click();

  await editor(page).focus();
  await expect(page.locator('.pv-compact')).toBeHidden();
  await expect(page.locator('.pv-bar')).toHaveCount(0);
  for (const name of ['More formatting', 'Read', 'Done editing']) {
    const key = page.locator('.pv-keys').getByRole('button', { name, exact: true });
    await expect(key).toBeInViewport({ ratio: 1 });
    await expect(key.locator('svg')).toBeVisible();
    await expect(key).toHaveText('');
  }
  await fits(root);
  await page.getByRole('button', { name: 'Done editing' }).click();
  await documents(page).click();
  const docs = page.getByRole('dialog', { name: 'Documents' });
  await expect(docs.getByRole('searchbox', { name: 'Filter documents' })).toHaveCSS('font-size', '32px');
  await docs.getByText('More', { exact: true }).click();
  await fits(docs.locator('.mds-top'));
  await fits(docs.locator('.mds-body'));
  await scrolls(docs.locator('.mds-body'));
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  await openPhoneOutput(page);
  await fits(output(page));
  await scrolls(output(page));
  await output(page).getByRole('button', { name: 'More formats…' }).click();
  await fits(page.getByRole('dialog', { name: 'More formats', exact: true }).locator('header'));
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  await phoneFileAction(page, 'Outline');
  const body = inspector(page).locator('.pv-insp-body');
  await fits(body);
  await scrolls(body);
  const longHeading = body.getByRole('button', { name: /UnbrokenHeading/ });
  expect.soft(await longHeading.evaluate((el) => el.clientHeight)).toBeGreaterThan(44);
  await page.keyboard.press('Escape');

  await read.click();
  await expect(read).toHaveCount(0);
  await expect(mode(page, 'Edit')).toBeVisible();
  await fits(root);
  await fits(preview);
  await expect(prose).toHaveCSS('font-size', '36px');
  for (const selector of ['table', '.cb pre', 'figure.mermaid:has(svg)']) {
    const region = preview.locator(selector).first();
    await expect(region).toHaveAttribute('tabindex', '0', { timeout: 15_000 });
    await region.scrollIntoViewIfNeeded();
    expect.soft(await region.evaluate((el) => el.scrollWidth)).toBeGreaterThan(await region.evaluate((el) => el.clientWidth));
    await region.focus();
    await region.press('ArrowRight');
    await expect.poll(() => region.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  }
  await expect(header(page)).toHaveCSS('transition-duration', '0s');
});

test('Slice 5 · resize/rotation keeps content and releases phone modals', async ({ page }) => {
  await open(page);
  await expect(header(page)).toBeVisible();
  const node = await editor(page).elementHandle();
  await documents(page).click();
  await expect(page.locator('.mds:modal')).toBeVisible();
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator('dialog:modal, .pv-scrim')).toHaveCount(0);
  await expect(editor(page)).toBeEditable();
  await editor(page).focus();
  await expect(page.locator('.pv-keys-done')).toBeInViewport({ ratio: 1 });
  await page.locator('.pv-keys-done').click();

  await page.setViewportSize({ width: 640, height: 800 });
  await openPhoneOutput(page);
  await expect(output(page)).toBeVisible();
  await page.setViewportSize({ width: 641, height: 800 });
  await expect(page.locator('dialog:modal, .pv-scrim')).toHaveCount(0);
  await expect(header(page)).toHaveCount(0);

  await page.setViewportSize({ width: 640, height: 800 });
  await phoneFileAction(page, 'Outline');
  await expect(inspector(page)).toBeVisible();
  await page.setViewportSize({ width: 768, height: 1024 });
  await expect(page.locator('dialog:modal, .pv-scrim')).toHaveCount(0);
  await page.getByRole('button', { name: 'Close Inspector' }).click();
  await expect(editor(page)).toBeEditable();

  for (const [width, height] of [[899, 800], [900, 800], [959, 800], [960, 800], [1024, 768]] as const) {
    await page.setViewportSize({ width, height });
    await expect(page.locator('#appbar-slot-aa .pv-insp-btn')).toHaveCount(width >= 900 ? 1 : 0);
    await expect(viewTab(page, 'Split')).toHaveCount(width >= 960 ? 1 : 0);
    await fits(page.locator('html'));
  }
  expect(await editor(page).evaluate((el, before) => el === before, node)).toBe(true);
  await expect(editor(page)).toHaveValue(source);
});

test('Slice 5 · tablet document overflow stays stable with many tabs', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await open(page);
  const file = page.getByLabel('Choose a Markdown file');
  for (let i = 1; i <= 7; i++) {
    const content = `# Synthetic document ${i}\n\nTablet tab fixture.\n`;
    await file.setInputFiles({ name: `synthetic-document-${i}.md`, mimeType: 'text/markdown', buffer: Buffer.from(content) });
    await expect(editor(page)).toHaveValue(content);
  }
  const tabs = page.getByRole('group', { name: 'Open documents' });
  const more = tabs.getByRole('button', { name: /more documents/ });
  for (const [width, height] of [[768, 1024], [844, 390]] as const) {
    await page.setViewportSize({ width, height });
    await more.click({ timeout: 3_000 });
    const menu = page.getByRole('menu', { name: 'More documents' });
    await expect(menu.locator('..')).toBeInViewport({ ratio: 1 });
    const lastItem = menu.getByRole('menuitem').last();
    await lastItem.scrollIntoViewIfNeeded();
    await expect(lastItem).toBeInViewport({ ratio: 1 });
    await page.keyboard.press('Escape');
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await fits(page.locator('html'));
  }
  await expect(editor(page)).toHaveValue('# Synthetic document 7\n\nTablet tab fixture.\n');
});
