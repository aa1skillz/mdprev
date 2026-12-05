import { readFileSync } from 'node:fs';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { expect, test, type Page } from '@playwright/test';
import type { Workspace } from '../src/lib/workspace/model';

/** M2: "Edit a copy" ở Inspector → editor có panel file: sửa, thấy Modified, diff, thêm/đổi tên/xoá, tải zip, giữ sau khi tải lại. */
const ta = (p: Page) => p.locator('.ed-ta');
const row = (p: Page, name: string) => p.locator('.wp-f', { hasText: name });

async function editCopy(page: Page) {
  await page.goto('/app/inspect/');
  await page.getByRole('button', { name: 'try an example' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('example-skill');
  await page.getByRole('button', { name: 'Edit a copy' }).click();
  await page.waitForURL('**/app/');
  await expect(page.locator('.wp')).toBeVisible();
  await expect(ta(page)).not.toHaveAttribute('readonly', '');
}

function readCopy(page: Page, id?: string) {
  return page.evaluate((id) => new Promise<Workspace | undefined>((resolve, reject) => {
    const db = indexedDB.open('mdprev', 1);
    db.onerror = () => reject(db.error);
    db.onsuccess = () => {
      const copy = db.result.transaction('workspaces').objectStore('workspaces').get(id ?? localStorage.getItem('mdprev-ws')!);
      copy.onsuccess = () => resolve(copy.result);
      copy.onerror = () => reject(copy.error);
      db.result.close();
    };
  }), id);
}

const vaultZip = { name: 'notes.zip', mimeType: 'application/zip', buffer: Buffer.from(zipSync({ 'note.md': strToU8('# Vault note') })) };

/** Đổi active ID trong lúc transaction tạo workspace vẫn đang chạy. */
function interruptCreation(page: Page) {
  return page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      const request = put.call(this, value, key);
      if (this.transaction.db.name === 'mdprev' && this.name === 'workspaces') {
        request.addEventListener('success', () => {
          sessionStorage.setItem('interrupted-copy', value.id);
          localStorage.setItem('mdprev-ws', 'another-copy');
        });
      }
      return request;
    };
  });
}

test.describe('bản sao có thể sửa', () => {
  test('Inspector → Edit a copy mở editor với cây file, SKILL.md đang mở, chưa có thay đổi', async ({ page }) => {
    await editCopy(page);
    await expect(page.locator('.pv')).toHaveAttribute('data-ws', '1');
    await expect(page.locator('.wp-name')).toHaveText('example-skill');
    await expect(page.locator('.wp-sub')).toContainText('no changes');
    await expect(row(page, 'SKILL.md')).toHaveAttribute('aria-current', 'true');
    await expect(ta(page)).toHaveValue(/^---\nname: example-skill/);
  });

  test('đổi sang bản sao không lộ bài cũ và không báo sai "No SKILL.md" ở lúc nạp', async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __bad: string[] };
      w.__bad = [];
      const tick = () => {
        const pv = document.querySelector('.pv'), ta = document.querySelector<HTMLTextAreaElement>('.ed-ta');
        if (pv && ta && ta.value.includes('Better meetings') && !pv.hasAttribute('data-wsbusy') && !pv.hasAttribute('data-ws')) w.__bad.push('old doc visible');
        if (document.body?.textContent?.includes('No SKILL.md in this copy')) w.__bad.push('false no-skill');
        if (pv?.hasAttribute('data-wsbusy') && /better.meetings/i.test(document.body.innerText + ' ' + document.title)) w.__bad.push('old doc leaks while busy: ' + document.title + ' | ' + document.body.innerText.match(/.{0,20}better.meetings.{0,20}/i)?.[0]);
        requestAnimationFrame(tick);
      };
      if (location.pathname.startsWith('/app/') && !location.pathname.startsWith('/app/inspect')) { localStorage.setItem('mdprev-md', '# Better meetings\n\nold draft\n'); requestAnimationFrame(tick); }
    });
    await editCopy(page);
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => (window as unknown as { __bad: string[] }).__bad)).toEqual([]);
  });

  test('sửa một file: huy hiệu M, diff với bản gốc, tải lại vẫn còn', async ({ page }) => {
    await editCopy(page);
    await ta(page).click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type('\nAdded by the test.\n');
    await expect(row(page, 'SKILL.md').getByRole('img', { name: 'modified' })).toBeVisible();
    await expect(page.locator('.wp-sub')).toContainText('1 changed');
    await page.getByRole('button', { name: 'Diff' }).click();
    await expect(page.getByRole('dialog', { name: /Changes in SKILL.md/ })).toContainText('+Added by the test.');
    await page.keyboard.press('Escape');
    await page.reload();
    await expect(page.locator('.wp')).toBeVisible();
    await expect(ta(page)).toHaveValue(/Added by the test\./);
    await expect(row(page, 'SKILL.md').getByRole('img', { name: 'modified' })).toBeVisible();
  });

  test('thêm, đổi tên, xoá và khôi phục file; đường dẫn xấu bị từ chối', async ({ page }) => {
    await editCopy(page);
    await page.getByRole('button', { name: 'New file' }).click();
    await page.getByLabel('New file path').fill('../escape.md');
    await page.getByRole('button', { name: 'Create' }).click();
    await expect(page.getByRole('alert')).toContainText('not allowed');
    await page.getByLabel('New file path').fill('notes/todo.md');
    await page.getByRole('button', { name: 'Create' }).click();
    await expect(row(page, 'todo.md')).toHaveAttribute('aria-current', 'true');
    await expect(row(page, 'todo.md').getByRole('img', { name: 'new' })).toBeVisible();
    await page.getByRole('button', { name: 'Rename' }).click();
    await page.getByLabel('Rename to').fill('notes/done.md');
    await page.getByRole('button', { name: 'Rename', exact: true }).last().click();
    await expect(row(page, 'done.md')).toBeVisible();
    await expect(row(page, 'todo.md')).toHaveCount(0);
    // xoá file gốc rồi khôi phục
    await row(page, 'SKILL.md').click();
    await page.getByRole('button', { name: 'Delete', exact: true }).first().click();
    await page.getByRole('alert').getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByRole('region', { name: 'Deleted files' })).toContainText('SKILL.md');
    await page.getByRole('button', { name: 'Restore' }).click();
    await expect(row(page, 'SKILL.md')).toBeVisible();
  });

  test('Download zip chứa đúng các file đã sửa', async ({ page }) => {
    await editCopy(page);
    await ta(page).click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type('\nZIPPED\n');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download zip' }).click()]);
    expect(dl.suggestedFilename()).toBe('example-skill.zip');
    const path = test.info().outputPath('copy.zip');
    await dl.saveAs(path);
    const files = unzipSync(new Uint8Array(readFileSync(path)));
    const names = Object.keys(files);
    expect(names.some((n) => n === 'example-skill/SKILL.md')).toBe(true);
    expect(new TextDecoder().decode(files['example-skill/SKILL.md'])).toContain('ZIPPED');
  });

  test('Close copy trả lại tài liệu nháp cũ nguyên vẹn', async ({ page }) => {
    await page.goto('/app/');
    await expect(page.locator('.pv .ed-ta')).toBeVisible();
    await ta(page).fill('# my scratch note\n');
    await page.waitForTimeout(500);
    await page.goto('/app/inspect/');
    await page.getByRole('button', { name: 'try an example' }).click();
    await page.getByRole('button', { name: 'Edit a copy' }).click();
    await page.waitForURL('**/app/');
    await expect(page.locator('.wp')).toBeVisible();
    await expect(ta(page)).not.toHaveValue(/my scratch note/);
    await page.getByRole('button', { name: 'Close copy' }).click();
    await page.getByRole('button', { name: 'Close and remove' }).click();
    await expect(page.locator('.wp')).toHaveCount(0);
    await expect(ta(page)).toHaveValue('# my scratch note\n');
    await page.reload();
    await expect(ta(page)).toHaveValue('# my scratch note\n');
    await expect(page.locator('.pv')).not.toHaveAttribute('data-ws', '1');
  });

  test('tài liệu nháp cũ không bị đụng khi mở bản sao (khoá mdprev-md giữ nguyên)', async ({ page }) => {
    await page.goto('/app/inspect/'); // trang không có editor nên không tự ghi lại khoá nháp sau khi đặt giá trị
    await page.evaluate(() => localStorage.setItem('mdprev-md', '# legacy doc\n'));
    await page.getByRole('button', { name: 'try an example' }).click();
    await page.getByRole('button', { name: 'Edit a copy' }).click();
    await page.waitForURL('**/app/');
    await expect(page.locator('.wp')).toBeVisible();
    await ta(page).click();
    await page.keyboard.type('edit in copy ');
    await page.waitForTimeout(700);
    expect(await page.evaluate(() => localStorage.getItem('mdprev-md'))).toBe('# legacy doc\n');
  });
});

test.describe('bản sao: các trường hợp biên', () => {
  test('file CRLF: mở ra không tự thành Modified, zip giữ nguyên byte khi chưa sửa', async ({ page }) => {
    const md = '---\r\nname: crlf-skill\r\ndescription: Does crlf. Use when you need crlf.\r\n---\r\n# crlf\r\n';
    const buffer = Buffer.from(zipSync({ 'crlf-skill/SKILL.md': strToU8(md) }));
    await page.goto('/app/inspect/');
    await page.getByLabel('Choose a zip file').setInputFiles({ name: 'c.zip', mimeType: 'application/zip', buffer });
    await page.getByRole('button', { name: 'Edit a copy' }).click();
    await page.waitForURL('**/app/');
    await expect(page.locator('.wp')).toBeVisible();
    await page.waitForTimeout(900);
    await expect(page.locator('.wp-sub')).toContainText('no changes');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download zip' }).click()]);
    const path = test.info().outputPath('crlf.zip');
    await dl.saveAs(path);
    const files = unzipSync(new Uint8Array(readFileSync(path)));
    expect(new TextDecoder().decode(files['crlf-skill/SKILL.md'])).toBe(md);
  });

  test('tab thứ hai trên cùng bản sao chỉ đọc, không đè lên tab đầu', async ({ page, context }) => {
    await editCopy(page);
    const second = await context.newPage();
    await second.goto('/app/');
    await expect(second.locator('.wp')).toBeVisible();
    await expect(second.locator('.ed-ta')).toHaveAttribute('readonly', '');
    await expect(ta(page)).not.toHaveAttribute('readonly', '');
  });

  test('tab chỉ đọc không mở picker hoặc tạo vault mới', async ({ page, context }) => {
    await editCopy(page);
    const before = await readCopy(page);
    const second = await context.newPage();
    await second.goto('/app/');
    await expect(second.getByRole('button', { name: 'Take over' })).toBeEnabled();
    let openedPicker = false;
    second.on('filechooser', async (chooser) => { openedPicker = true; await chooser.setFiles(vaultZip); });
    await second.getByRole('button', { name: 'Open menu' }).click();
    await second.getByRole('button', { name: 'Open zip as vault…' }).click();
    await expect(second.getByText(/read-only here · take over first/i)).toBeVisible();
    expect(openedPicker).toBe(false);
    expect(await readCopy(page)).toEqual(before);
    await expect(ta(page)).toBeEditable();
  });

  test('picker vault trả về sau Take over không tạo vault mới', async ({ page, context }) => {
    await editCopy(page);
    const before = await readCopy(page);
    const second = await context.newPage();
    await second.goto('/app/');
    await page.getByRole('button', { name: 'Open menu' }).click();
    const [picker] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Open zip as vault…' }).click()]);
    await second.getByRole('button', { name: 'Take over' }).click();
    await expect(ta(second)).toBeEditable();
    await picker.setFiles(vaultZip);
    await expect(page.getByText(/read-only here · take over first/i)).toBeVisible();
    expect(await readCopy(second)).toEqual(before);
    await expect(ta(second)).toBeEditable();
  });

  test('Take over chờ edit chưa qua debounce rồi mở quyền ghi ở tab mới', async ({ page, context }) => {
    await editCopy(page);
    const second = await context.newPage();
    await second.goto('/app/');
    const takeover = second.getByRole('button', { name: 'Take over' });
    await expect(takeover).toBeVisible();
    await expect(ta(second)).toHaveAttribute('readonly', '');
    const latest = '# Edit trước Take over\n';
    await ta(page).fill(latest);
    await takeover.evaluate((button: HTMLButtonElement) => button.click());
    await expect(ta(second)).toBeEditable({ timeout: 8000 });
    await expect(ta(second)).toHaveValue(latest);
    await expect(ta(page)).not.toBeEditable();
    await ta(second).fill(latest + 'Tiếp tục ở tab mới\n');
    await expect.poll(async () => (await readCopy(page))?.files[0]?.text).toBe(latest + 'Tiếp tục ở tab mới\n');
  });

  test('chuyển giao hết hạn thì Take over giành khoá; storage event đến muộn không tạo hai bên cùng ghi', async ({ page, context }) => {
    test.setTimeout(45_000);
    await page.addInitScript(() => {
      window.addEventListener('storage', (event) => {
        const { key, newValue } = event;
        if (key !== 'mdprev-take-over' || !newValue || !event.isTrusted) return;
        event.stopImmediatePropagation();
        window.addEventListener('deliver-handoff', () => {
          // Mô phỏng yêu cầu quá hạn vẫn còn trong storage khi event được giao.
          localStorage.setItem(key, newValue);
          window.dispatchEvent(new StorageEvent('storage', event));
        }, { once: true });
      }, { capture: true });
    });
    await editCopy(page);
    const second = await context.newPage();
    await second.goto('/app/');
    const takeover = second.getByRole('button', { name: 'Take over' });
    await takeover.click();
    // Tab giữ khoá không trả lời trong hạn (như khi treo hay bị đóng băng ở nền): tab mới giành khoá như bản trước.
    await expect(ta(second)).toBeEditable({ timeout: 12000 });
    await page.evaluate(() => window.dispatchEvent(new Event('deliver-handoff')));
    await expect(ta(page)).not.toBeEditable();
    await ta(second).fill('# Tab mới giữ khoá\n');
    await expect.poll(async () => (await readCopy(second))?.files[0]?.text).toBe('# Tab mới giữ khoá\n');
    await expect(ta(second)).toBeEditable();
    await expect(ta(page)).not.toBeEditable();
  });

  test('copy bị xoá trong khi chờ lock thì hiện lại tài liệu nháp', async ({ page, context }) => {
    const scratch = '# Nháp cũ\n';
    await page.addInitScript((text) => localStorage.setItem('mdprev-md', text), scratch);
    await editCopy(page);
    const second = await context.newPage();
    await second.addInitScript(() => {
      const request = navigator.locks.request.bind(navigator.locks);
      const wait = new Promise<void>((resolve) => window.addEventListener('allow-lock', () => resolve(), { once: true }));
      navigator.locks.request = (...args: Parameters<typeof request>) => wait.then(() => request(...args));
    });
    await second.goto('/app/');
    await expect(second.locator('.pv')).toHaveAttribute('data-wsbusy', '1');
    await page.getByRole('button', { name: 'Close copy' }).click();
    await page.getByRole('button', { name: 'Close and remove' }).click();
    await expect(page.locator('.wp')).toHaveCount(0);
    await second.evaluate(() => window.dispatchEvent(new Event('allow-lock')));
    await expect(second.locator('.pv')).not.toHaveAttribute('data-wsbusy', '1');
    await expect(ta(second)).toHaveValue(scratch);
    await expect(second.getByRole('button', { name: 'Take over' })).toBeEnabled();
  });

  test('không có Web Locks: snapshot cũ bị từ chối và có thể nạp lại', async ({ page, context }) => {
    await context.addInitScript(() => Object.defineProperty(navigator, 'locks', { value: undefined }));
    await editCopy(page);
    const second = await context.newPage();
    await second.goto('/app/');
    await expect(ta(second)).toHaveValue(/^---\nname: example-skill/);
    const latest = '# Edit đã lưu ở tab đầu\n';
    await ta(page).fill(latest);
    await expect.poll(async () => (await readCopy(page))?.files[0]?.text).toBe(latest);
    await second.getByRole('button', { name: 'New file' }).click();
    await second.getByLabel('New file path').fill('stale.md');
    await second.getByRole('button', { name: 'Create' }).click();
    const reload = second.getByRole('button', { name: 'Reload' });
    await expect(reload).toBeVisible();
    const stored = await readCopy(second);
    expect(stored?.files[0]?.text).toBe(latest);
    expect(stored?.files.map((file) => file.path)).not.toContain('stale.md');
    await reload.click();
    await expect(ta(second)).toHaveValue(latest);
    await expect(ta(second)).toBeEditable();
    await ta(second).fill(latest + 'Edit sau khi nạp lại\n');
    await expect.poll(async () => (await readCopy(second))?.files[0]?.text).toBe(latest + 'Edit sau khi nạp lại\n');
  });

  test('revision conflict cho tải bản sửa cục bộ trước khi Reload', async ({ page, context }) => {
    await context.addInitScript(() => Object.defineProperty(navigator, 'locks', { value: undefined }));
    await editCopy(page);
    const second = await context.newPage();
    await second.goto('/app/');
    await expect(ta(second)).toHaveValue(/^---\nname: example-skill/);
    await ta(page).fill('AAA');
    await expect.poll(async () => (await readCopy(page))?.files[0]?.text).toBe('AAA');
    await ta(second).fill('BBB');
    const issue = second.getByRole('status').filter({ hasText: 'This copy changed in another tab.' });
    await expect(issue).toContainText('Reload discards unsaved edits in this tab.');
    // Kiểm cả phần sửa ở file vừa mở, vốn bị thay thế nếu chỉ xuất từ textarea.
    await row(second, 'format.md').click();
    const [dl] = await Promise.all([second.waitForEvent('download'), issue.getByRole('button', { name: 'Download local copy' }).click()]);
    const path = test.info().outputPath('local.zip');
    await dl.saveAs(path);
    expect(new TextDecoder().decode(unzipSync(readFileSync(path))['example-skill/SKILL.md'])).toBe('BBB');
    await issue.getByRole('button', { name: 'Reload' }).click();
    await expect(ta(second)).toHaveValue('AAA');
    await expect(ta(second)).toBeEditable();
  });

  test('reload ngay sau khi gõ vẫn lưu file đang sửa', async ({ page }) => {
    await editCopy(page);
    const latest = '# Edit trước reload\n';
    await ta(page).fill(latest);
    await page.reload();
    await expect(ta(page)).toHaveValue(latest);
    await expect.poll(async () => (await readCopy(page))?.files[0]?.text).toBe(latest);
  });

  test('mở tab mới khôi phục bản nháp khi đóng tab trước khi IndexedDB ghi xong', async ({ page, context }) => {
    await editCopy(page);
    const latest = '# Edit trước khi đóng tab';
    await ta(page).evaluate((editor: HTMLTextAreaElement, text) => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value, key) {
        if (this.transaction.db.name === 'mdprev') throw new DOMException('Simulated pending write that never commits', 'AbortError');
        return put.call(this, value, key);
      };
      editor.value = text;
      editor.dispatchEvent(new Event('input', { bubbles: true }));
      // Playwright đóng trang trực tiếp, không chạy pagehide trên Chromium.
      dispatchEvent(new PageTransitionEvent('pagehide'));
    }, latest);
    await page.close();

    const next = await context.newPage();
    await next.goto('/app/');
    await expect(ta(next)).toHaveValue(latest);
    await expect.poll(async () => (await readCopy(next))?.files[0]?.text).toBe(latest);
  });

  for (const raw of ['{truncated', '{"files":[{"path":"../bad.md","text":"unsafe"}]}']) {
    test(`giữ và cho tải nguyên văn recovery draft hỏng (${raw})`, async ({ page }) => {
      await editCopy(page);
      const key = 'mdprev-ws-draft:' + (await readCopy(page))!.id;
      await page.evaluate(({ key, raw }) => sessionStorage.setItem(key, raw), { key, raw });
      await page.reload();

      const issue = page.getByRole('status').filter({ hasText: 'The recovery draft is damaged.' });
      const download = issue.getByRole('button', { name: 'Download recovery draft' });
      await expect(download).toBeVisible();
      await expect(ta(page)).not.toBeEditable();
      await page.reload();
      const [file] = await Promise.all([page.waitForEvent('download'), download.click()]);
      expect(readFileSync((await file.path())!, 'utf8')).toBe(raw);
      expect(await page.evaluate((key) => sessionStorage.getItem(key), key)).toBe(raw);
      await issue.getByRole('button', { name: 'Discard' }).click();
      await expect(ta(page)).toBeEditable();
      expect(await page.evaluate((key) => sessionStorage.getItem(key), key)).toBeNull();
    });
  }

  test('Inspector hỏi trước khi bỏ recovery draft chưa được lưu', async ({ page }) => {
    await editCopy(page);
    const before = (await readCopy(page))!;
    const key = 'mdprev-ws-draft:' + before.id;
    await ta(page).evaluate((editor: HTMLTextAreaElement) => {
      IDBObjectStore.prototype.put = function () { throw new DOMException('Simulated storage failure', 'QuotaExceededError'); };
      editor.value = '# Edits only in recovery draft';
      editor.dispatchEvent(new Event('input', { bubbles: true }));
      location.assign('/app/inspect/');
    });
    await page.waitForURL('**/app/inspect/');
    const draft = await page.evaluate((key) => sessionStorage.getItem(key), key);
    expect(draft).toContain('# Edits only in recovery draft');
    expect(await readCopy(page)).toEqual(before);
    await page.getByRole('button', { name: 'try an example' }).click();
    const edit = page.getByRole('button', { name: 'Edit a copy' });
    await edit.click();
    const keep = page.getByRole('button', { name: 'Keep copy' });
    await expect(keep).toBeVisible({ timeout: 5000 });
    await keep.click();
    expect(await page.evaluate((key) => sessionStorage.getItem(key), key)).toBe(draft);
    expect(await readCopy(page)).toEqual(before);
    await edit.click();
    await page.getByRole('button', { name: 'Replace copy' }).click();
    await page.waitForURL('**/app/');
    expect(await readCopy(page, before.id)).toBeUndefined();
    expect(await page.evaluate((key) => sessionStorage.getItem(key), key)).toBeNull();
  });

  test('recovery draft xung đột qua reload có thể tải ZIP hoặc bỏ', async ({ page, context }) => {
    await context.addInitScript(() => Object.defineProperty(navigator, 'locks', { value: undefined }));
    await editCopy(page);
    const second = await context.newPage();
    await second.goto('/app/');
    await expect(ta(second)).toHaveValue(/^---\nname: example-skill/);
    await ta(page).fill('AAA');
    await expect.poll(async () => (await readCopy(page))?.files[0]?.text).toBe('AAA');
    await ta(second).evaluate((editor: HTMLTextAreaElement) => {
      editor.value = 'BBB';
      editor.dispatchEvent(new Event('input', { bubbles: true }));
      location.reload();
    });
    const issue = second.getByRole('status').filter({ hasText: 'This copy changed in another tab.' });
    const zip = issue.getByRole('button', { name: 'Download local copy' });
    await expect(zip).toBeVisible({ timeout: 5000 });
    await expect(ta(second)).toHaveValue('AAA');
    await expect(ta(second)).not.toBeEditable();
    const readDraft = () => second.evaluate(() => sessionStorage.getItem('mdprev-ws-draft:' + localStorage.getItem('mdprev-ws')));
    const draft = await readDraft();
    expect(draft).toContain('BBB');
    await second.reload();
    await expect(zip).toBeVisible();
    const [dl] = await Promise.all([second.waitForEvent('download'), zip.click()]);
    const path = test.info().outputPath('recovery.zip');
    await dl.saveAs(path);
    expect(new TextDecoder().decode(unzipSync(readFileSync(path))['example-skill/SKILL.md'])).toBe('BBB');
    expect(await readDraft()).toBe(draft);
    await issue.getByRole('button', { name: 'Discard' }).click();
    await expect(ta(second)).toHaveValue('AAA');
    await expect(ta(second)).toBeEditable();
    expect(await readDraft()).toBeNull();
  });

  test('tab giữ khoá mở được vault sau Close copy', async ({ page }) => {
    await editCopy(page);
    await page.getByRole('button', { name: 'Close copy' }).click();
    await page.getByRole('button', { name: 'Close and remove' }).click();
    await expect(page.locator('.wp')).toHaveCount(0);
    await page.getByRole('button', { name: 'Open menu' }).click();
    const [picker] = await Promise.all([
      page.waitForEvent('filechooser', { timeout: 5000 }),
      page.getByRole('button', { name: 'Open zip as vault…' }).click(),
    ]);
    await picker.setFiles(vaultZip);
    await expect(page.locator('.wp-name')).toHaveText('notes');
    await expect(ta(page)).toHaveValue('# Vault note');
    await expect(ta(page)).toBeEditable();
  });

  test('rollback Inspector xoá record vừa tạo mà không đổi active ID', async ({ page }) => {
    await page.goto('/app/inspect/');
    await page.getByRole('button', { name: 'try an example' }).click();
    await interruptCreation(page);
    await page.getByRole('button', { name: 'Edit a copy' }).click();
    await expect(page.getByRole('alert')).toContainText('The open copy changed.');
    const id = await page.evaluate(() => sessionStorage.getItem('interrupted-copy'));
    expect(id).toBeTruthy();
    expect(await readCopy(page, id!)).toBeUndefined();
    expect(await page.evaluate(() => localStorage.getItem('mdprev-ws'))).toBe('another-copy');
  });

  test('rollback vault xoá record và ảnh vừa nhập', async ({ page }) => {
    await editCopy(page);
    await interruptCreation(page);
    await page.getByRole('button', { name: 'Open menu' }).click();
    const [picker] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: 'Open zip as vault…' }).click(),
    ]);
    const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/n7sAAAAASUVORK5CYII=', 'base64');
    await picker.setFiles({ ...vaultZip, buffer: Buffer.from(zipSync({ 'note.md': strToU8('# Note'), 'image.png': image })) });
    const interruptedId = () => page.evaluate(() => sessionStorage.getItem('interrupted-copy'));
    await expect.poll(interruptedId).toBeTruthy();
    const id = (await interruptedId())!;
    await expect.poll(() => readCopy(page, id), { timeout: 5000 }).toBeUndefined();
    await expect.poll(() => page.evaluate(() => new Promise((resolve, reject) => {
      const db = indexedDB.open('mdprev-md-assets', 1);
      db.onerror = () => reject(db.error);
      db.onsuccess = () => {
        const assets = db.result.transaction('files').objectStore('files').count();
        assets.onsuccess = () => resolve(assets.result);
        assets.onerror = () => reject(assets.error);
        db.result.close();
      };
    }))).toBe(0);
  });

  for (const close of ['pagehide', 'abrupt close'] as const) {
    test(`Take over: tab giữ khoá vẫn sửa được sau ${close} của tab yêu cầu`, async ({ page, context }) => {
      await page.addInitScript(() => {
        window.addEventListener('storage', (event) => {
          if (event.key !== 'mdprev-take-over' || !event.newValue || !event.isTrusted) return;
          event.stopImmediatePropagation();
          window.addEventListener('deliver-handoff', () => window.dispatchEvent(new StorageEvent('storage', event)), { once: true });
        }, { capture: true });
      });
      await editCopy(page);
      const second = await context.newPage();
      if (close === 'abrupt close') await second.addInitScript(() => {
        window.addEventListener('pagehide', (event) => event.stopImmediatePropagation(), { capture: true });
      });
      await second.goto('/app/');
      await second.getByRole('button', { name: 'Take over' }).click();
      const key = 'mdprev-take-over';
      await expect.poll(() => second.evaluate((key) => localStorage.getItem(key), key)).toBeTruthy();
      if (close === 'pagehide') {
        await second.evaluate(() => window.dispatchEvent(new Event('pagehide')));
        expect(await second.evaluate((key) => localStorage.getItem(key), key)).toBeNull();
      }
      await second.close();
      await page.evaluate(() => window.dispatchEvent(new Event('deliver-handoff')));
      await expect(ta(page)).toBeEditable({ timeout: 5000 });
      await ta(page).fill('# Editor remains writable');
      await expect.poll(async () => (await readCopy(page))?.files[0]?.text).toBe('# Editor remains writable');
    });
  }

  test('hộp Replace copy hỗ trợ focus, Esc và Keep copy', async ({ page }) => {
    await editCopy(page);
    await ta(page).fill('# Edited copy');
    await expect.poll(async () => (await readCopy(page))?.files[0]?.text).toBe('# Edited copy');
    await page.goto('/app/inspect/');
    await page.getByRole('button', { name: 'try an example' }).click();
    const edit = page.getByRole('button', { name: 'Edit a copy' });
    await edit.click();
    const keep = page.getByRole('button', { name: 'Keep copy' });
    await expect(keep).toBeFocused({ timeout: 5000 });
    const dialog = page.getByRole('alertdialog', { name: 'Replace the edited copy?' });
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(edit).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(keep).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(dialog).toHaveCount(0);
    await expect(edit).toBeFocused();
    expect((await readCopy(page))?.files[0]?.text).toBe('# Edited copy');
  });

  test('lỗi put khi thay copy giữ nguyên bản ghi và ID đang mở', async ({ page }) => {
    await editCopy(page);
    const before = await readCopy(page);
    expect(before).toBeDefined();
    await page.goto('/app/inspect/');
    await page.evaluate(() => {
      IDBObjectStore.prototype.put = function () {
        throw new DOMException('Simulated quota error', 'QuotaExceededError');
      };
    });
    await page.getByRole('button', { name: 'try an example' }).click();
    await page.getByRole('button', { name: 'Edit a copy' }).click();
    await expect(page.getByRole('alert')).toContainText('storage may be blocked or full');
    expect(await page.evaluate(() => localStorage.getItem('mdprev-ws'))).toBe(before?.id);
    expect(await readCopy(page)).toEqual(before);
  });

  test('Files ở tab chỉ đọc không ghi đè bản sao vừa được tab giữ khoá lưu', async ({ page, context }) => {
    await editCopy(page);
    await row(page, 'format.md').click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await page.getByRole('alert').getByRole('button', { name: 'Delete' }).click();
    await expect.poll(async () => (await readCopy(page))?.files.map((f) => f.path)).not.toContain('references/format.md');

    const second = await context.newPage();
    await second.goto('/app/');
    await expect(ta(second)).toHaveAttribute('readonly', '');
    await expect(ta(second)).toHaveValue(/^---\nname: example-skill/);
    await expect(second.getByRole('region', { name: 'Deleted files' })).toContainText('format.md');

    const latest = '# Nội dung mới từ tab giữ khoá\n';
    await ta(page).fill(latest);
    await expect.poll(async () => (await readCopy(page))?.files.find((f) => f.path === 'SKILL.md')?.text).toBe(latest);

    const add = second.getByRole('button', { name: 'New file' });
    // Nếu thao tác vẫn mở được, đi hết đường ghi để phát hiện mất dữ liệu trong IndexedDB.
    await add.evaluate((button: HTMLButtonElement) => button.click());
    const path = second.getByLabel('New file path');
    if (await path.isVisible()) {
      await path.fill('stale.md');
      await second.getByRole('button', { name: 'Create' }).click();
      await expect(row(second, 'stale.md')).toBeVisible();
    }

    const stored = await readCopy(second);
    expect(stored?.files.find((f) => f.path === 'SKILL.md')?.text).toBe(latest);
    expect(stored?.files.map((f) => f.path)).not.toContain('stale.md');
    for (const name of ['New file', 'Rename', 'Delete', 'Restore', 'Close copy']) {
      await expect(second.getByRole('button', { name, exact: true })).toBeDisabled();
    }
    await expect(second.getByRole('button', { name: 'Download zip' })).toBeEnabled();
    await row(second, 'outline.py').click();
    await expect(ta(second)).toHaveValue(/import subprocess/);
    await expect(ta(second)).toHaveAttribute('readonly', '');
  });

  test('Edit a copy không xoá bản sao đang được tab khác giữ khoá', async ({ page, context }) => {
    await editCopy(page);
    const before = await readCopy(page);
    expect(before).toBeDefined();

    const inspector = await context.newPage();
    await inspector.goto('/app/inspect/');
    await inspector.getByRole('button', { name: 'try an example' }).click();
    await inspector.getByRole('button', { name: 'Edit a copy' }).click();
    await expect(inspector.getByRole('alert')).toContainText('open for editing in another tab');
    expect(await readCopy(page)).toEqual(before);

    await page.close();
    await inspector.getByRole('button', { name: 'Edit a copy' }).click();
    await inspector.waitForURL('**/app/');
    await expect(inspector.locator('.wp')).toBeVisible();
    await expect(ta(inspector)).not.toHaveAttribute('readonly', '');
    const activeId = await inspector.evaluate(() => localStorage.getItem('mdprev-ws'));
    const replacement = await readCopy(inspector);
    expect(replacement).toMatchObject({ id: activeId });
    expect(replacement?.id).not.toBe(before?.id);
    expect(await readCopy(inspector, before!.id)).toBeUndefined();
  });

  test('Inspector xác nhận thay copy đã sửa bằng UI và kiểm lại lock', async ({ page, context }) => {
    await editCopy(page);
    await ta(page).fill('# Edited copy');
    await expect.poll(async () => (await readCopy(page))?.files[0]?.text).toBe('# Edited copy');
    await page.goto('/app/inspect/');
    await page.getByRole('button', { name: 'try an example' }).click();
    await page.getByRole('button', { name: 'Edit a copy' }).click();
    const replace = page.getByRole('button', { name: 'Replace copy' });
    await expect(replace).toBeVisible();
    const editor = await context.newPage();
    await editor.goto('/app/');
    await expect(ta(editor)).toBeEditable();
    await replace.click();
    await expect(page.getByRole('alert')).toContainText('open for editing in another tab');
    expect((await readCopy(editor))?.files[0]?.text).toBe('# Edited copy');
    await editor.close();
    await page.getByRole('button', { name: 'Edit a copy' }).click();
    await replace.click();
    await page.waitForURL('**/app/');
    await expect(ta(page)).toHaveValue(/^---\nname: example-skill/);
  });

  test('Close copy xoá bản sao khỏi trình duyệt sau khi xác nhận', async ({ page }) => {
    await editCopy(page);
    await page.getByRole('button', { name: 'Close copy' }).click();
    await expect(page.getByRole('alert')).toContainText('removed from this browser');
    await page.getByRole('button', { name: 'Close and remove' }).click();
    await expect(page.locator('.wp')).toHaveCount(0);
    const n = await page.evaluate(() => new Promise<number>((res) => { const r = indexedDB.open('mdprev', 1); r.onsuccess = () => { const q = r.result.transaction('workspaces').objectStore('workspaces').count(); q.onsuccess = () => res(q.result); }; }));
    expect(n).toBe(0);
  });
});

test.describe('bản sao: bố cục', () => {
  test('kéo thanh chia khi panel đang mở: vạch theo con trỏ (không lệch bề rộng panel)', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await editCopy(page);
    const box = async () => { const b = (await page.locator('.pv-sep').boundingBox())!; return b.x + b.width / 2; };
    const x0 = await box();
    await page.mouse.move(x0, 400); await page.mouse.down(); await page.mouse.move(x0 + 120, 400, { steps: 6 }); await page.mouse.up();
    expect(Math.abs((await box()) - (x0 + 120))).toBeLessThanOrEqual(6);
  });
});

test.describe('bản sao, điện thoại', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test('panel là ngăn kéo: đóng sẵn sau khi mở file, mở bằng Documents → Files, không cuộn ngang trang', async ({ page }) => {
    await page.goto('/app/inspect/');
    await page.getByRole('button', { name: 'try an example' }).click();
    await page.getByRole('button', { name: 'Edit a copy' }).click();
    await page.waitForURL('**/app/');
    await expect(page.locator('.pv')).toHaveAttribute('data-wsclosed', '1');
    const trigger = page.locator('.appbar').getByRole('button', { name: /, Documents$/ });
    const r = (await trigger.boundingBox())!;
    expect(r.x + r.width).toBeLessThanOrEqual(390);
    expect(r.x).toBeGreaterThanOrEqual(0);
    await trigger.click();
    await page.getByRole('dialog', { name: 'Documents' }).getByRole('button', { name: 'Files', exact: true }).click();
    await expect(page.locator('.wp')).toBeVisible();
    const m = await page.evaluate(() => ({ x: document.documentElement.scrollWidth - document.documentElement.clientWidth, w: document.querySelector('.wp')!.getBoundingClientRect().width }));
    expect(m.x).toBeLessThanOrEqual(0);
    expect(m.w).toBeLessThan(390);
    await page.getByRole('button', { name: 'Close file panel' }).click();
    await expect(page.locator('.wp')).toBeHidden();
  });
});

test.describe('icon Files trên header', () => {
  test('thu lại và mở lại, tô accent khi mở, phím ⌘\\', async ({ page }) => {
    await editCopy(page);
    const btn = page.locator('.appbar').getByRole('button', { name: 'Files', exact: true });
    await expect(btn).toBeVisible();
    await expect(btn).toHaveAttribute('aria-pressed', 'true');
    const first = (await btn.boundingBox())!, brand = (await page.locator('.appbar-brand').boundingBox())!;
    expect(first.x).toBeGreaterThan(brand.x + brand.width); // sau logo
    await btn.click();
    await expect(page.locator('.wp')).toBeHidden();
    await expect(btn).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('Control+Backslash');
    await expect(page.locator('.wp')).toBeVisible();
    await expect(page.locator('.pv-edge')).toHaveCount(0); // tay nắm biên đã bỏ
  });

  test('ẩn trong zen', async ({ page }) => {
    await editCopy(page);
    await ta(page).click();
    await page.keyboard.press('Escape');
    await page.keyboard.press('f');
    await expect(page.locator('.pv[data-zen]')).toBeVisible();
    await expect(page.locator('.appbar').getByRole('button', { name: 'Files', exact: true })).toBeHidden();
  });

  test('Files có trong Documents ở 390px', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    await page.goto('/app/inspect/');
    await page.getByRole('button', { name: 'try an example' }).click();
    await page.getByRole('button', { name: 'Edit a copy' }).click();
    await page.waitForURL('**/app/');
    await expect(page.locator('.pv[data-ws]')).toBeVisible();
    await page.getByRole('button', { name: /, Documents$/ }).click();
    await expect(page.getByRole('dialog', { name: 'Documents' }).getByRole('button', { name: 'Files', exact: true })).toBeVisible();
    await ctx.close();
  });
});

test('Files: icon ở header desktop và lệnh trong Documents trên điện thoại', async ({ page, browser }) => {
  await editCopy(page);
  await expect(page.getByRole('button', { name: 'files', exact: true })).toBeHidden();
  await expect(page.locator('.appbar').getByRole('button', { name: 'Files', exact: true })).toBeVisible();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const ph = await ctx.newPage();
  await ph.goto('/app/inspect/');
  await ph.getByRole('button', { name: 'try an example' }).click();
  await ph.getByRole('button', { name: 'Edit a copy' }).click();
  await ph.waitForURL('**/app/');
  await expect(ph.getByRole('button', { name: 'files', exact: true })).toHaveCount(0);
  await ph.getByRole('button', { name: /, Documents$/ }).click();
  await expect(ph.getByRole('dialog', { name: 'Documents' }).getByRole('button', { name: 'Files', exact: true })).toBeVisible();
  await ctx.close();
});
