import { expect, test, type Page } from '@playwright/test';
import { fileMenu, openView, phoneFile, phoneFileAction, phoneFind, viewTab } from './helpers';

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });

async function homePosition(page: Page) {
  return page.evaluate(() => {
    const studio = document.querySelector('.pv')!.getBoundingClientRect();
    const about = document.querySelector('#about')!.getBoundingClientRect();
    const viewport = window.visualViewport;
    return {
      scroll: scrollY, studioTop: studio.top, studioHeight: studio.height, studioBottom: studio.bottom,
      aboutTop: about.top, documentHeight: document.documentElement.scrollHeight,
      layoutHeight: innerHeight, visualHeight: viewport?.height, visualTop: viewport?.offsetTop,
      viewportBottom: (viewport?.offsetTop ?? 0) + (viewport?.height ?? innerHeight),
    };
  });
}

test('home Read keeps About below the viewport after closing overlays', async ({ page, browserName }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try a sample', exact: true }).tap();
  await expect(page.getByRole('heading', { name: 'Better meetings' })).toBeVisible();
  const checkPosition = async (after: string) => {
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    const position = await homePosition(page);
    expect(position.scroll, after + ' ' + JSON.stringify(position)).toBe(0);
    expect(position.aboutTop, after + ' ' + JSON.stringify(position)).toBeGreaterThanOrEqual(position.viewportBottom);
  };
  await checkPosition('sample');

  await fileMenu(page).tap();
  await phoneFile(page).getByRole('button', { name: 'Close File and View' }).tap();
  await expect(fileMenu(page)).toBeFocused();
  await checkPosition('File');

  await phoneFileAction(page, 'Documents', { touch: true });
  const documents = page.getByRole('dialog', { name: 'Documents', exact: true });
  await documents.getByRole('button', { name: 'Back to document' }).tap();
  await expect(fileMenu(page)).toBeFocused();
  await checkPosition('Documents');

  await phoneFileAction(page, 'Output', { touch: true });
  const output = page.getByRole('dialog', { name: 'Output', exact: true });
  await output.getByRole('button', { name: 'Close', exact: true }).tap();
  await expect(fileMenu(page)).toBeFocused();
  await checkPosition('Output');

  await phoneFind(page).tap();
  await page.getByRole('textbox', { name: 'Find', exact: true }).fill('meetings');
  await page.getByRole('button', { name: /Close find/i }).tap();
  await expect(phoneFind(page)).toBeFocused();
  await checkPosition('Find');

  await openView(page, { touch: true });
  await phoneFile(page).getByRole('button', { name: 'Document theme', exact: true }).tap();
  await page.getByRole('dialog', { name: 'Document theme' }).getByRole('button', { name: 'Done' }).tap();
  await expect(fileMenu(page)).toBeFocused();
  await checkPosition('Theme');

  await phoneFileAction(page, 'Output', { touch: true });
  await output.getByRole('button', { name: /^Share with password/ }).tap();
  await page.getByRole('dialog', { name: 'Share with a password' }).getByRole('button', { name: 'Cancel' }).tap();
  await expect(fileMenu(page)).toBeFocused();
  await checkPosition('Share');

  await viewTab(page, 'Edit').tap();
  await expect(page.locator('.ed-ta')).toBeVisible();
  await checkPosition('Edit');
  await page.locator('.ed-ta').tap();
  await page.locator('.pv-keys').getByRole('button', { name: 'Read', exact: true }).tap();
  await expect(page.locator('.pv')).toHaveAttribute('data-sview', 'pv');
  await checkPosition('Read');

  await fileMenu(page).tap();
  await expect(phoneFile(page)).toBeVisible();
  await page.goBack();
  await expect(phoneFile(page)).toBeHidden();
  await expect(fileMenu(page)).toBeFocused();
  await checkPosition('Back');

  // Focus is on the File button, outside the inner Read scroller.
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(250); // Native keyboard scrolling can be animated.
  await checkPosition('ArrowDown after Back');
  await page.keyboard.press('Home');

  await fileMenu(page).tap();
  await phoneFile(page).getByRole('link', { name: 'About', exact: true }).tap();
  await expect(page).toHaveURL(/#about$/);
  await expect(page.locator('#about')).toBeInViewport();
  await page.goBack();
  await expect(page).not.toHaveURL(/#about$/);
  await expect.poll(async () => (await homePosition(page)).scroll).toBe(0);
  await checkPosition('Back from About');
  if (browserName === 'chromium') {
    const nav = (await page.locator('.pv-section-nav').boundingBox())!;
    const x = Math.round(nav.x + nav.width / 2);
    const y = Math.round(nav.y + nav.height / 2);
    const cdp = await page.context().newCDPSession(page);
    try {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (const distance of [20, 40, 60, 80]) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - distance }] });
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } finally { await cdp.detach(); }
    await checkPosition('Swipe over Section navigator');

    await page.mouse.move(x, y);
    await page.mouse.wheel(0, 68);
    await checkPosition('Wheel over Section navigator');
  }

});
