import { expect, test } from '@playwright/test';
import { fileMenu, ready, seedNotes, viewTab } from './helpers';

for (const outcome of ['cancel', 'failure', 'success', 'edited', 'switched', 'handoff'] as const) {
  test(`Save as: ${outcome}`, async ({ page, context }) => {
    await seedNotes(context);
    await page.addInitScript((result) => {
      Object.assign(window, {
        showSaveFilePicker: async () => {
          document.body.dataset.picker = 'open';
          if (result === 'cancel') throw new DOMException('cancelled', 'AbortError');
          if (result === 'edited' || result === 'switched' || result === 'handoff') {
            await new Promise<void>((resolve) => window.addEventListener('finish-picker', () => resolve(), { once: true }));
          }
          return {
            name: 'saved-copy.md',
            createWritable: async () => ({
              write: async (text: string) => {
                document.body.dataset.written = text;
                if (result === 'failure') throw new DOMException('disk full', 'QuotaExceededError');
              },
              close: async () => { document.body.dataset.closed = 'yes'; },
            }),
          };
        },
      });
    }, outcome);
    await page.goto('/app/');
    await ready(page);
    const editor = page.locator('.ed-ta');
    const text = await editor.inputValue();
    const menu = fileMenu(page);
    const previousName = await page.evaluate(() => localStorage.getItem('mdprev-md-name'));
    await menu.click();
    await page.getByRole('button', { name: 'Save as…' }).click();
    await expect(page.locator('body')).toHaveAttribute('data-picker', 'open');
    if (outcome === 'edited' || outcome === 'switched' || outcome === 'handoff') {
      if (outcome === 'edited') await editor.fill('edited draft');
      else if (outcome === 'handoff') {
        const owner = await context.newPage();
        await owner.goto('/app/');
        await owner.getByRole('button', { name: 'Take over' }).click();
        await expect(editor).not.toBeEditable();
        await expect(owner.locator('.ed-ta')).toBeEditable();
      } else {
        await menu.click();
        await page.getByRole('button', { name: 'New from template' }).click();
        await page.getByRole('button', { name: 'README', exact: true }).click();
        await expect(editor).toHaveValue(/# Project name/);
      }
      await page.evaluate(() => window.dispatchEvent(new Event('finish-picker')));
    }
    const flash = page.locator('.pv-flash');
    if (outcome === 'failure') await expect(flash).toHaveText(/save failed.*download markdown/i);
    if (outcome === 'success') {
      await expect(flash).toHaveText(/saved saved-copy.md/i);
      await expect(page.locator('body')).toHaveAttribute('data-closed', 'yes');
    } else {
      await expect(flash.filter({ hasText: /saved saved-copy.md/i })).toHaveCount(0);
      await expect(page.locator('body')).not.toHaveAttribute('data-closed', 'yes');
    }
    expect(await page.locator('body').getAttribute('data-written')).toBe(['failure', 'success'].includes(outcome) ? text : null);
    if (outcome !== 'switched') await expect(editor).toHaveValue(outcome === 'edited' ? 'edited draft' : text);
    await menu.click();
    await expect(page.getByRole('button', { name: /^Save\s*⌘/ })).toHaveCount(outcome === 'success' ? 1 : 0);
    const name = page.locator('.pv-menu-doc b');
    if (outcome !== 'switched') {
      expect(await page.evaluate(() => localStorage.getItem('mdprev-md-name'))).toBe(outcome === 'success' ? 'saved-copy.md' : previousName);
    }
    if (outcome === 'success') await expect(name).toHaveText('saved-copy.md');
    else await expect(name).not.toHaveText('saved-copy.md');
  });
}

test('Save as: Undo trong close giữ bản trên đĩa làm mốc dirty', async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, { showSaveFilePicker: async () => ({
      name: 'undo-copy.md',
      createWritable: async () => ({
        write: async (text: string) => { document.body.dataset.written = text; },
        close: async () => {
          document.body.dataset.closing = 'yes';
          await new Promise<void>(resolve => window.addEventListener('finish-close', () => resolve(), { once: true }));
        },
      }),
    }) });
  });
  await page.goto('/app/');
  await ready(page);
  const editor = page.locator('.ed-ta');
  await editor.fill('A');
  await editor.press('End');
  await page.keyboard.type('B');
  await fileMenu(page).click();
  await page.getByRole('button', { name: 'Save as…' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-closing', 'yes');
  await editor.focus();
  await editor.press('Control+z');
  await expect(editor).toHaveValue('A');
  await page.evaluate(() => window.dispatchEvent(new Event('finish-close')));
  await expect(page.locator('.pv-flash')).toHaveText(/saved undo-copy.md/i);
  await expect(page.locator('body')).toHaveAttribute('data-written', 'AB');
  await expect(page.locator('.pv-svt-w')).toHaveText('Unsaved changes');
});

test('Save: đổi tab trong close cập nhật mốc lưu của tab nguồn', async ({ page, context }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedNotes(context);
  await page.addInitScript(() => {
    Object.assign(window, { showOpenFilePicker: async () => [{
      name: 'original.md',
      getFile: async () => new File(['A'], 'original.md'),
      createWritable: async () => {
        let pending = '';
        return {
          write: async (text: string) => { pending = text; },
          close: async () => {
            document.body.dataset.closing = 'yes';
            await new Promise<void>(resolve => window.addEventListener('finish-close', () => resolve(), { once: true }));
            document.body.dataset.onDisk = pending;
          },
        };
      },
    }] });
  });
  await page.goto('/app/');
  await ready(page);
  const editor = page.locator('.ed-ta');
  const otherText = await editor.inputValue();
  await page.getByRole('button', { name: 'Open menu', exact: true }).click();
  await page.getByRole('button', { name: 'Open…', exact: true }).click();
  await viewTab(page, 'Edit').click();
  await expect(editor).toHaveValue('A');
  await editor.fill('B');
  await fileMenu(page).click();
  await page.getByRole('button', { name: /^Save\s*⌘/ }).click();
  const body = page.locator('body');
  await expect(body).toHaveAttribute('data-closing', 'yes');
  const tabs = page.locator('.pv-tabgo');
  const original = tabs.filter({ hasText: 'original' });
  await tabs.filter({ hasText: 'project-notes' }).click();
  await expect(editor).toHaveValue(otherText);
  await page.evaluate(() => window.dispatchEvent(new Event('finish-close')));
  await expect(body).toHaveAttribute('data-on-disk', 'B');
  const unsaved = page.locator('.pv-svt-w');
  await expect(unsaved).toHaveCount(0);
  await original.click();
  await expect(editor).toHaveValue('B');
  await expect(unsaved).toHaveCount(0);
  await editor.fill('A');
  await expect(unsaved).toHaveText('Unsaved changes');
});
