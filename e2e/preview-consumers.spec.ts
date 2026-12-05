import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { exportMenu, openInspector, ready, viewTab } from './helpers';

const DOC = '---\ntitle: Kept property\n---\n# Kept heading\n\nBody';

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript((md) => localStorage.setItem('mdprev-md', md), DOC);
  await page.goto('/app/');
  await ready(page);
  await viewTab(page, 'Edit').click();
});

for (const tab of ['Outline', 'Properties'] as const) {
  test(`Edit giữ ${tab} và HTML pop-out trong khi gõ`, async ({ page }) => {
    const panel = await openInspector(page, tab);
    const kept = tab === 'Outline' ? 'Kept heading' : 'Kept property';
    if (tab === 'Properties') await expect(panel.getByRole('textbox', { name: 'title' })).toHaveValue(kept);
    else await expect(panel.getByRole('tabpanel')).toContainText(kept);
    await page.evaluate((text) => {
      const state = { missing: false, messages: [] as string[] };
      const panel = document.querySelector('[role=tabpanel]')!;
      const check = () => {
        const kept = panel.textContent?.includes(text) || [...panel.querySelectorAll('input')].some((i) => i.value === text);
        if (!kept) state.missing = true;
      };
      const observer = new MutationObserver(check);
      observer.observe(panel, { childList: true, subtree: true, characterData: true });
      const bc = new BroadcastChannel('mdprev-md-preview');
      bc.onmessage = (e) => { if (e.data.t === 'html') state.messages.push(e.data.html); };
      bc.postMessage({ t: 'hello' });
      Object.assign(window, { consumerState: state, stopConsumers: () => { observer.disconnect(); bc.close(); } });
    }, kept);
    const ta = page.locator('.ed-ta');
    await ta.focus();
    await page.keyboard.press('Control+End');
    await page.keyboard.type(' more words', { delay: 90 });
    await expect.poll(() => page.evaluate(() => (window as any).consumerState.messages.some((h: string) => h.includes('more words')))).toBe(true);
    const state = await page.evaluate(() => { (window as any).stopConsumers(); return (window as any).consumerState; });
    expect(state.missing).toBe(false);
    expect(state.messages.length).toBeGreaterThan(0);
    expect(state.messages.every((h: string) => h.includes('Kept heading'))).toBe(true);
  });
}

test('Edit đổi tab ẩn Outline, Properties và HTML pop-out của tài liệu cũ', async ({ page }) => {
  const panel = await openInspector(page, 'Outline');
  await expect(panel.getByRole('tabpanel')).toContainText('Kept heading');
  await page.evaluate(() => {
    const timer = window.setTimeout;
    window.setTimeout = ((fn: TimerHandler, ms?: number, ...args: any[]) => timer(fn, ms === 160 ? 2000 : ms, ...args)) as typeof setTimeout;
    const state = { messages: [] as string[] };
    const bc = new BroadcastChannel('mdprev-md-preview');
    bc.onmessage = (e) => { if (e.data.t === 'html') state.messages.push(e.data.html); };
    Object.assign(window, { switchState: state, switchChannel: bc });
  });
  await page.keyboard.press('Alt+n');
  await page.locator('.ed-ta').fill('# Other heading');
  await expect(page.locator('.pv-tabgo')).toHaveCount(2);
  await expect(panel.getByRole('tabpanel')).not.toContainText('Kept heading');
  await page.evaluate(() => (window as any).switchChannel.postMessage({ t: 'hello' }));
  await expect.poll(() => page.evaluate(() => (window as any).switchState.messages.length)).toBeGreaterThan(0);
  expect(await page.evaluate(() => (window as any).switchState.messages.every((h: string) => !h.includes('Kept heading')))).toBe(true);
  const props = await openInspector(page, 'Properties');
  await expect(props.getByRole('textbox', { name: 'title', exact: true })).toHaveCount(0);
  await openInspector(page, 'Outline');
  await expect(panel.getByRole('tabpanel')).toContainText('Other heading');
  await page.evaluate(() => (window as any).switchChannel.close());
});

// Trả lỗi từ đúng protocol Worker để kiểm đường fallback và retry của revision.
async function failWorker(page: import('@playwright/test').Page) {
  await page.evaluate(() => {
    Worker.prototype.postMessage = function (message) {
      this.dispatchEvent(new MessageEvent('message', { data: { id: message.id, ok: false } }));
    };
  });
}

test('export dùng HTML gần nhất khi Worker lỗi, không phát unhandled rejection', async ({ page }) => {
  const panel = await openInspector(page, 'Outline');
  await expect(panel.getByRole('tabpanel')).toContainText('Kept heading');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await failWorker(page);
  await page.locator('.ed-ta').fill('# Worker failure');
  await exportMenu(page).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /^HTML \(\.html\)/ }).click(),
  ]);
  expect(readFileSync((await download.path())!, 'utf8')).toContain('Kept heading');
  expect(errors).toEqual([]);
});

for (const [label, toast] of [
  [/^HTML \(\.html\)/, 'Export failed'],
  [/^Copy HTML/, 'Copy failed'],
] as const) {
  test(`đổi tab rồi Worker lỗi: ${label} không dùng output tab cũ`, async ({ page }) => {
    const panel = await openInspector(page, 'Outline');
    await expect(panel.getByRole('tabpanel')).toContainText('Kept heading');
    await failWorker(page);
    const downloads: string[] = [];
    page.on('download', (d) => downloads.push(d.suggestedFilename()));
    await page.keyboard.press('Alt+n');
    await page.locator('.ed-ta').fill('# Other document');
    await expect(page.locator('.pv-tabgo')).toHaveCount(2);
    await exportMenu(page).click();
    await page.getByRole('button', { name: label }).click();
    await expect(page.locator('.pv-flash')).toHaveText(toast);
    expect(downloads).toEqual([]);
  });
}

for (const [label, toast] of [
  [/^HTML \(\.html\)/, 'Export failed'],
  [/^PDF \(print\)/, 'Print failed'],
  [/^Slides PDF/, 'Print failed'],
  [/^Copy HTML/, 'Copy failed'],
  [/^Copy rich text/, 'Copy failed'],
] as const) {
  test(`chưa có output: ${label} báo lỗi có thể thử lại`, async ({ page }) => {
    await page.addInitScript(() => {
      Worker.prototype.postMessage = function (message) {
        this.dispatchEvent(new MessageEvent('message', { data: { id: message.id, ok: false } }));
      };
    });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.reload();
    await ready(page);
    await exportMenu(page).click();
    await page.getByRole('button', { name: label }).click();
    await expect(page.locator('.pv-flash')).toHaveText(toast);
    expect(errors).toEqual([]);
  });
}

for (const html of ['', '<div><span style="color: red">plain text</span></div>']) {
 test(`dán vượt ngưỡng auto-wrap (${html ? 'HTML rỗng cấu trúc' : 'plain'}): mọi frame highlight phủ viewport đang ở cuối`, async ({ page }) => {
  const ta = page.locator('.ed-ta');
  await ta.fill(Array.from({ length: 900 }, (_, i) => `row ${i + 1}`).join('\n'));
  await expect(ta).toHaveAttribute('wrap', 'soft');
  await ta.focus();
  await page.keyboard.press('Control+End');
  await ta.evaluate((t: HTMLTextAreaElement) => { t.scrollTop = t.scrollHeight; t.dispatchEvent(new Event('scroll')); });
  const result = await page.evaluate(async (html) => {
    const t = document.querySelector<HTMLTextAreaElement>('.ed-ta')!;
    t.setSelectionRange(t.value.length, t.value.length);
    const samples: { from: number; to: number; first: number; last: number }[] = [];
    let running = true;
    const sample = () => {
      if (!running) return;
      if (t.wrap === 'off') {
        const hl = document.querySelector<HTMLElement>('.ed-hl')!;
        const lh = parseFloat(getComputedStyle(t).lineHeight);
        const pad = parseFloat(getComputedStyle(t).paddingTop);
        const first = Math.max(0, Math.floor((t.scrollTop - pad) / lh));
        const last = Math.min(t.value.split('\n').length, Math.ceil((t.scrollTop + t.clientHeight - pad) / lh));
        const from = Math.round(parseFloat(hl.style.top) / lh);
        samples.push({ from, to: from + hl.querySelectorAll('.l').length, first, last });
      }
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
    const text = '\n' + Array.from({ length: 200 }, (_, i) => `pasted ${i}`).join('\n');
    const cd = new DataTransfer(); cd.setData('text/plain', text);
    if (html) cd.setData('text/html', html);
    const native = t.dispatchEvent(new ClipboardEvent('paste', { clipboardData: cd, bubbles: true, cancelable: true }));
    if (native) document.execCommand('insertText', false, text);
    await new Promise((r) => setTimeout(r, 500));
    running = false;
    return samples;
  }, html);
  await expect(ta).toHaveAttribute('wrap', 'off');
  expect(result.length).toBeGreaterThan(0);
  expect(result.some((s) => s.first > 800)).toBe(true);
  for (const s of result) {
    expect(s.from, JSON.stringify(s)).toBeLessThanOrEqual(s.first);
    expect(s.to, JSON.stringify(s)).toBeGreaterThanOrEqual(s.last);
  }
});

}

for (const mode of ['Read', 'Split'] as const) {
  test(`Edit → ${mode} dựng ngay trước debounce và giữ dòng đang viết`, async ({ page }) => {
    const ta = page.locator('.ed-ta');
    await ta.fill(Array.from({ length: 80 }, (_, i) => `## Section ${i}\n\nParagraph ${i}.\n`).join('\n'));
    await expect(page.locator('.pv-modetag')).toHaveText('READY');
    await ta.evaluate((t: HTMLTextAreaElement) => {
      t.focus();
      const at = t.value.indexOf('Paragraph 50') + 'Paragraph 50'.length;
      t.setSelectionRange(at, at);
      const timer = window.setTimeout;
      // Giữ riêng debounce của preview để test không phụ thuộc tốc độ máy/Worker.
      window.setTimeout = ((fn: TimerHandler, ms?: number, ...args: any[]) => timer(fn, ms === 160 ? 5000 : ms, ...args)) as typeof setTimeout;
    });
    await page.keyboard.type(' changed');
    await viewTab(page, mode).click();
    await expect(page.locator('.md-doc')).toContainText('Paragraph 50 changed', { timeout: 3000 });
    await expect(page.locator('.pv-modetag')).toHaveText('READY');
    await expect.poll(() => page.evaluate(() => {
      const o = document.querySelector('.pv-out')!;
      const p = [...o.querySelectorAll('p')].find((p) => p.textContent?.includes('Paragraph 50 changed'));
      if (!p) return false;
      const a = p.getBoundingClientRect(), b = o.getBoundingClientRect();
      return a.top >= b.top - 4 && a.bottom <= b.bottom;
    })).toBe(true);
  });
}
