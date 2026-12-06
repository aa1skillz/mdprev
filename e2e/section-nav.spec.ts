import { expect, test } from '@playwright/test';
import { fileMenu, phoneFileAction, phoneFind, viewTab } from './helpers';

test.use({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });

test('mobile Read follows sections, yields to overlays and saves its visibility preference', async ({ page }) => {
  const body = 'A paragraph long enough to fill several lines on a phone. '.repeat(4);
  const section = (name: string) => `# ${name}\n\n${Array(8).fill(body).join('\n\n')}`;
  await page.addInitScript((md) => {
    localStorage.setItem('mdprev-md', md);
    localStorage.setItem('mdprev-welcomed', '1');
  }, [section('First'), section('Second'), section('Third'), '# Final\n\nLast line.'].join('\n\n'));
  await page.goto('/app/');

  const nav = page.locator('.pv-section-nav');
  const outline = nav.locator('.pv-section-current');
  const prev = nav.getByRole('button', { name: 'Previous section' });
  const next = nav.getByRole('button', { name: 'Next section' });
  const preview = page.locator('.pv-out');
  const headingOffset = (id: string) => preview.evaluate((el, id) =>
    el.querySelector(`#${id}`)!.getBoundingClientRect().top - el.getBoundingClientRect().top, id);
  const scrollIntoSecond = () => preview.evaluate((el) => {
    el.scrollTop += el.querySelector('#second')!.getBoundingClientRect().top - el.getBoundingClientRect().top + 180;
  });
  await expect(nav).toHaveCount(0);
  await viewTab(page, 'Read').tap();
  await expect(nav).toBeVisible();

  // Use the next button immediately, including while Read may still be holding the old anchor.
  await expect(outline).toHaveText('First');
  await next.tap();
  await expect(outline).toHaveText('Second');
  await expect.poll(() => headingOffset('second')).toBeCloseTo(56, 0);
  await next.tap();
  await expect(outline).toHaveText('Third');
  await expect.poll(() => headingOffset('third')).toBeCloseTo(56, 0);
  await next.tap();
  await expect(outline).toHaveText('Final');
  await expect(next).toBeDisabled();
  const lastLine = (await preview.getByText('Last line.').boundingBox())!;
  expect(lastLine.y + lastLine.height).toBeLessThan((await nav.boundingBox())!.y);
  await prev.tap();
  await expect(outline).toHaveText('Third');

  await scrollIntoSecond();
  await expect(outline).toHaveText('Second');
  await prev.tap();
  await expect.poll(() => headingOffset('second')).toBeCloseTo(56, 0);
  await prev.tap();
  await expect(outline).toHaveText('First');
  await expect.poll(() => headingOffset('first')).toBeCloseTo(56, 0);

  await scrollIntoSecond();
  await expect(nav).toBeHidden();
  await expect(nav).toBeVisible();
  await expect(outline).toHaveText('Second');

  // The existing Read header reappears on reverse scroll, independently of Auto.
  await preview.evaluate((el) => { el.scrollTop -= 24; });
  await expect(page.locator('.pv')).not.toHaveAttribute('data-read-hidden');
  await fileMenu(page).tap();
  await expect(nav).toBeHidden();
  await page.keyboard.press('Escape');
  await phoneFind(page).tap();
  await expect(page.getByRole('textbox', { name: 'Find', exact: true })).toBeVisible();
  await expect(nav).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(nav).toBeVisible();

  await outline.tap();
  const inspector = page.getByRole('dialog', { name: 'Inspector', exact: true });
  await expect(inspector.getByRole('tab', { name: 'Outline' })).toHaveAttribute('aria-selected', 'true');
  await expect(nav).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(nav).toBeVisible();
  await page.evaluate(() => document.documentElement.setAttribute('data-kb', ''));
  await expect(nav).toBeHidden();
  await page.evaluate(() => document.documentElement.removeAttribute('data-kb'));
  await expect(nav).toBeVisible();

  await page.keyboard.press('Control+/');
  await page.getByRole('textbox', { name: 'Command palette' }).fill('section navigator hidden');
  await page.getByText('View: Section navigator · Hidden', { exact: true }).tap();
  await expect(nav).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('mdprev-md-nav-mode'))).toBe('hidden');

  await page.keyboard.press('Control+/');
  await page.getByRole('textbox', { name: 'Command palette' }).fill('section navigator always');
  await page.getByText('View: Section navigator · Always', { exact: true }).tap();
  await expect(nav).toBeVisible();
  await viewTab(page, 'Edit').tap();
  await expect(nav).toHaveCount(0);
});

test('headingless Read hides the navigator and File still opens Outline', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('mdprev-md', '# Temporary heading\n\nA document without headings.');
    localStorage.setItem('mdprev-md-nav-mode', 'always');
    localStorage.setItem('mdprev-welcomed', '1');
  });
  await page.goto('/app/');
  await viewTab(page, 'Read').tap();
  const navigator = page.locator('.pv-section-nav');
  await expect(navigator).toBeVisible();
  await viewTab(page, 'Edit').tap();
  await page.locator('.ed-ta').fill('A document without headings.');
  await page.getByRole('group', { name: 'Markdown keys' }).getByRole('button', { name: 'Read', exact: true }).tap();
  await expect(page.locator('.md-doc')).toHaveText('A document without headings.');
  await expect(navigator).toHaveCount(0);
  await phoneFileAction(page, 'Outline', { touch: true });
  const outline = page.getByRole('navigation', { name: 'Outline' });
  await expect(outline).toContainText('No headings');
  await page.keyboard.press('Escape');
  await expect(fileMenu(page)).toBeFocused();
});
