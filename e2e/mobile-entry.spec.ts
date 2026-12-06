import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true });
const text = '# From the clipboard\n\n- [ ] Follow up\n';

for (const path of ['/', '/app/']) {
  for (const allow of [true, false]) {
    test(`${path} Paste ${allow ? 'reads the clipboard' : 'focuses the editor for native paste'}`, async ({ page }) => {
      // Exercise readText on the click path in both engines without an OS prompt.
      await page.addInitScript(({ allow, text }) => {
        Object.defineProperty(navigator, 'clipboard', { value: {
          readText: () => allow ? Promise.resolve(text) : Promise.reject(new DOMException('Denied', 'NotAllowedError')),
        } });
      }, { allow, text });
      await page.goto(path);
      await page.getByRole('button', { name: 'Paste', exact: true }).click();
      if (!allow) {
        await expect(page.locator('.pv-phone-flash')).toHaveText('Nhấn giữ trong ô soạn rồi chọn Dán');
        await expect(page.locator('.ed-ta')).toBeFocused();
        await page.keyboard.insertText(text);
      }
      await expect(page.locator('.ed-ta')).toHaveValue(text);
      await expect(page.locator('.pv')).toHaveAttribute('data-sview', 'src');
      await expect(page.getByRole('button', { name: 'Paste', exact: true })).toHaveCount(0);
    });
  }

  test(`${path} preserves the first keys while the studio chunk loads`, async ({ page }) => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    await page.route('**/MarkdownStudio.*.js', async (route) => { await gate; await route.continue(); });
    await page.goto(path, { waitUntil: 'commit' });
    await expect(page.locator('.studio-facade .welcome')).toBeAttached();
    await page.keyboard.type('First words');
    release();
    await expect(page.locator('.ed-ta')).toHaveValue('First words');
    await expect(page.locator('.ed-ta')).toBeFocused();
  });
}

test('Try a sample opens Read and the tab restores Read after reload', async ({ page }) => {
  await page.goto('/app/');
  await page.getByRole('button', { name: 'Try a sample' }).click();
  await expect(page.locator('.pv')).toHaveAttribute('data-sview', 'pv');
  const sample = page.locator('.pv-compact-sample');
  await expect(sample).toBeVisible();
  await expect(sample).toHaveText('Sample');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('mdprev-md-tabs'))).toContain('"view":"pv"');
  await page.reload();
  await expect(page.locator('.pv')).toHaveAttribute('data-sview', 'pv');
  await expect(page.locator('.ed-ta')).toHaveValue(/Better meetings/);
});

for (const allow of [true, false]) {
  test(`home handles a queued Paste click before HomeStudio loads (clipboard allowed: ${allow})`, async ({ page }) => {
    await page.addInitScript(({ allow, text }) => {
      Object.defineProperty(navigator, 'clipboard', { value: {
        readText: () => navigator.userActivation.isActive && allow
          ? Promise.resolve(text)
          : Promise.reject(new DOMException('Denied', 'NotAllowedError')),
      } });
    }, { allow, text });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    await page.route('**/HomeStudio.*.js', async (route) => { await gate; await route.continue(); });
    try {
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await page.locator('.studio-facade').getByRole('button', { name: 'Paste', exact: true }).click();
    } finally { release(); }
    if (!allow) {
      await expect(page.locator('.pv-phone-flash')).toHaveText('Nhấn giữ trong ô soạn rồi chọn Dán');
      await expect(page.locator('.ed-ta')).toBeFocused();
      await page.keyboard.insertText(text);
    }
    await expect(page.locator('.ed-ta')).toHaveValue(text);
  });
}
