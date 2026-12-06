// Smoke PWA: cài SW, tắt mạng, kiểm bản nháp, preview, Inspector và bản sao.
const { readFileSync } = require('node:fs');
const { chromium, expect } = require('@playwright/test');
const BASE = process.argv[2] || 'http://localhost:4330';

async function coldMobile(browser) {
  const ctx = await browser.newContext({
    serviceWorkers: 'allow', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
  });
  try {
    const draft = '# Offline mobile draft\n\nKeep this exact text.\n';
    await ctx.addInitScript((source) => {
      if (localStorage.getItem('mdprev-md') === null) localStorage.setItem('mdprev-md', source);
      localStorage.setItem('mdprev-welcomed', '1');
      Object.defineProperty(navigator.connection, 'saveData', { value: true });
    }, draft);
    const page = await ctx.newPage();
    await page.goto(BASE + '/app/');
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    const cachedCore = await page.evaluate(async () => {
      const key = (await caches.keys()).find((name) => name.startsWith('md-pre-'));
      return (await (await caches.open(key)).keys()).map(({ url }) => new URL(url).pathname);
    });
    for (const chunk of ['MobileDocuments', 'MobileFileSheet', 'MobileOutput', 'StudioSlides', 'phone-key-menu']) {
      const path = cachedCore.find((path) => path.includes('/' + chunk + '.') && path.endsWith('.js'));
      expect(path, chunk + ' in core cache').toBeTruthy();
      console.log('core mobile chunk:', path);
    }
    await ctx.setOffline(true);
    await page.reload();
    await expect(page.locator('.ed-ta')).toHaveValue(draft);
    await page.getByRole('button', { name: /^Documents,/ }).click();
    await expect(page.getByRole('dialog', { name: 'Documents' })).toBeVisible();
    await page.getByRole('button', { name: 'Back to document' }).click();
    await page.getByRole('button', { name: 'File and view', exact: true }).click();
    const file = page.getByRole('dialog', { name: 'File', exact: true });
    await file.getByRole('button', { name: 'Output', exact: true }).click();
    const output = page.getByRole('dialog', { name: 'Output', exact: true });
    await expect(output).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      output.getByRole('button', { name: /^Markdown .*exact source/ }).click(),
    ]);
    const bytes = readFileSync(await download.path(), 'utf8');
    expect(bytes).toBe(draft);
    await expect(output).toBeHidden();
    await page.getByRole('button', { name: 'File and view', exact: true }).click();
    await file.getByRole('button', { name: 'Template', exact: true }).click();
    await expect(file.getByRole('button', { name: /^README\b/ })).toBeVisible();
    await file.getByRole('button', { name: 'Back', exact: true }).click();
    await file.getByRole('tab', { name: 'View', exact: true }).click();
    await expect(file.getByRole('group', { name: 'App theme' })).toBeVisible();
    await file.getByRole('tab', { name: 'File', exact: true }).click();
    await file.getByRole('button', { name: 'Present', exact: true }).click();
    await expect(page.locator('.sl-modal:modal .sl-doc')).toContainText('Offline mobile draft');
    await page.keyboard.press('Escape');
    await expect(page.locator('.sl-modal')).toHaveCount(0);
    await page.locator('.ed-ta').focus();
    await page.getByRole('button', { name: 'More formatting', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'More formatting', exact: true }).getByRole('button', { name: 'Select all' })).toBeVisible();
    console.log('cold mobile offline: File, View, templates, Documents, Output, Present, exact Markdown download and editing sheet passed');
  } finally {
    await ctx.close();
  }
}

(async () => {
  const b = await chromium.launch();
  await coldMobile(b);
  const ctx = await b.newContext({ serviceWorkers: 'allow' });
  const pg = await ctx.newPage();
  const errors = [];
  pg.on('pageerror', (e) => errors.push(String(e)));
  await pg.goto(BASE + '/app/');
  const scope = await pg.evaluate(async () => { const r = await navigator.serviceWorker.ready; return r.scope; });
  console.log('sw scope:', scope);
  // chờ SW cài xong cache lõi
  await pg.waitForFunction(async () => (await caches.keys()).some((k) => k.startsWith('md-pre-')), null, { timeout: 30000 });
  const n = await pg.evaluate(async () => { const k = (await caches.keys()).find((x) => x.startsWith('md-pre-')); return (await (await caches.open(k)).keys()).length; });
  console.log('core cached entries:', n);
  // phần nạp động (gồm chunk của bản sao, M2) do SW tải nền khi còn mạng: yêu cầu tải ngay và chờ xong rồi mới tắt mạng
  await pg.evaluate(() => new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('SW không báo warmed trong 60 giây')), 60000); navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.t === 'warmed') { clearTimeout(t); res(null); } }); navigator.serviceWorker.ready.then((r) => r.active.postMessage({ t: 'warm' })); }));
  await pg.fill('textarea', '# Offline title\n\nbody text\n');
  await pg.waitForTimeout(800);
  await ctx.setOffline(true);
  await pg.reload();
  await pg.waitForSelector('textarea', { timeout: 15000 });
  const val = await pg.inputValue('textarea');
  await pg.waitForSelector('.md-doc h1', { timeout: 15000 });
  const h1 = await pg.textContent('.md-doc h1');
  console.log('offline reload: textarea starts with', JSON.stringify(val.slice(0, 16)), '| preview h1:', JSON.stringify(h1));
  await pg.close(); // nhả Web Lock mdprev-editor trước khi mở bản sao ở tab khác
  const p2 = await ctx.newPage();
  await p2.goto(BASE + '/app/preview/');
  console.log('offline /app/preview/ title:', await p2.title());
  const ix = await ctx.newPage();
  await ix.goto(BASE + '/app/inspect/');
  await ix.getByRole('button', { name: 'try an example' }).click();
  await ix.waitForSelector('.ix-report', { timeout: 15000 });
  console.log('offline /app/inspect/ example report:', JSON.stringify(await ix.textContent('.ix-report h1')));
  // bản sao (M2) khi offline: Edit a copy, sửa một file, tải lại, panel và nội dung đã sửa còn nguyên
  await ix.getByRole('button', { name: 'Edit a copy' }).click();
  await ix.waitForURL('**/app/', { timeout: 15000 }).catch(async (e) => { console.log('Edit a copy offline failed:', await ix.locator('[role=alert]').allTextContents()); throw e; });
  const editor = ix.locator('.ed-ta');
  const copyName = ix.locator('.wp-name');
  const skillFile = ix.locator('.wp-f[title="SKILL.md"][aria-current="true"]');
  await expect(copyName).toHaveText('example-skill');
  await expect(skillFile).toBeVisible();
  await expect(editor).toBeEditable();
  const copyId = await ix.evaluate(() => localStorage.getItem('mdprev-ws'));
  expect(copyId).toBeTruthy();
  const edit = '\noffline edit\n';
  const expected = (await editor.inputValue()) + edit;
  await editor.press('Control+End');
  await ix.keyboard.type(edit);
  await expect(editor).toHaveValue(expected);
  // Chờ transaction IndexedDB thấy bản sửa đã lưu sau debounce.
  await expect.poll(() => ix.evaluate((id) => new Promise((resolve, reject) => {
    const open = indexedDB.open('mdprev', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('workspaces', 'readonly');
      const req = tx.objectStore('workspaces').get(id);
      tx.oncomplete = () => {
        db.close();
        resolve(req.result?.files.find((f) => f.path === 'SKILL.md')?.text);
      };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  }), copyId)).toBe(expected);
  await ix.reload();
  await expect(copyName).toHaveText('example-skill');
  await expect(skillFile).toBeVisible();
  expect(await ix.evaluate(() => localStorage.getItem('mdprev-ws'))).toBe(copyId);
  await expect(editor).toHaveValue(expected);
  console.log('offline workspace reload: panel + edit kept:', true);
  // Take over khi offline: chunk lười studio-take-over phải có sẵn trong cache (EDIT_LAZY)
  const copy = await ctx.newPage();
  await copy.goto(BASE + '/app/');
  await copy.getByRole('button', { name: 'Take over' }).click();
  await copy.waitForSelector('textarea:not([readonly])', { timeout: 15000 });
  await expect(copy.locator('.ed-ta')).toHaveValue(expected);
  console.log('offline take over: editable + edit kept:', true);
  console.log('page errors:', errors.length ? errors : 'none');
  await b.close();
  const ok = n > 0 && val.startsWith('# Offline title') && h1 === 'Offline title';
  console.log(ok ? 'PWA SMOKE: PASS' : 'PWA SMOKE: FAIL');
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
