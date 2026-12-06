import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type BrowserContext, type Locator, type Page } from '@playwright/test';

/**
 * Gieo bài mẫu nguyên văn (src/lib/studio/sample.md) như khi khách bấm "Try a sample". Từ 2026-11-18 bài mặc định của /app/ là tờ giấy trống
 * (thẻ chào) nên các test viết khi bài mặc định còn là bài mẫu gọi hàm này để bắt đầu đúng như trước; test về lần ghé đầu tiên thì không gọi.
 */
export async function seedSample(context: BrowserContext): Promise<void> {
  const md = readFileSync('src/lib/studio/sample.md', 'utf8').replace(/\r\n/g, '\n');
  await context.addInitScript((m: string) => { try { if (localStorage.getItem('mdprev-md') === null) localStorage.setItem('mdprev-md', m); } catch { /* bỏ qua */ } }, md);
}
/** Bài nhỏ một-h1 mà các test studio cũ dựa vào; bài mặc định hiện là tờ giấy trống. Seed như lần ghé đầu tiên. */
export async function seedNotes(context: BrowserContext): Promise<void> {
  const md = readFileSync('e2e/fixtures/project-notes.md', 'utf8');
  await context.addInitScript((m: string) => { try { if (localStorage.getItem('mdprev-md') === null) localStorage.setItem('mdprev-md', m); } catch { /* bỏ qua */ } }, md);
}
/** Chờ mọi island client:load và client:idle hydrate xong (astro-island hết thuộc tính ssr). */
export async function ready(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle');
  await page.waitForFunction(() => !document.querySelector('astro-island[ssr][client="load"], astro-island[ssr][client="idle"]'), null, { timeout: 10_000 });
}

/** Mọi trang đã dựng trong dist/ (đường dẫn kết thúc bằng /). Test chạy trên bản build. */
export function builtPages(dir = 'dist', base = ''): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return builtPages(p, base + '/' + n);
    return n === 'index.html' ? [base + '/'] : [];
  });
}
/** Trang công khai (ngoài /app/) đã dựng. */
export const publicPages = (): string[] => builtPages().filter((p) => !p.startsWith('/app/')).sort();

/** Nút trong nhóm chế độ xem (role=group "View mode"): Edit, Split, Read hoặc Zen. */
export function viewTab(page: Page, name: 'Edit' | 'Split' | 'Read' | 'Zen'): Locator {
  return page.getByRole('group', { name: 'View mode' }).getByRole('button', { name, exact: true });
}
/** Nút menu Export. */
export function exportMenu(page: Page): Locator {
  return page.getByRole('button', { name: 'Export', exact: true });
}
/** Mở Present và đợi modal tải xong, nhận focus trước khi gửi phím tắt. */
export async function openPresent(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: /^present$/i }).click();
  const slides = page.getByRole('dialog', { name: 'Slides', exact: true });
  await expect(slides.locator('.sl')).toBeFocused();
  return slides;
}
/** Nút mở menu File, cạnh tên file ở thanh tài liệu. */
export function fileMenu(page: Page): Locator {
  return page.getByRole('button', { name: /^(File menu|File and view)$/, includeHidden: true }).and(page.locator('button:not([data-phone-static] *)')).filter({ visible: true });
}
export const phoneFile = (page: Page) => page.getByRole('dialog', { name: 'File', exact: true });
export const phoneFind = (page: Page) => page.locator('.pv-compact').getByRole('button', { name: 'Find', exact: true });
export const phoneSectionOutline = (page: Page) => page.locator('.pv-section-current');

export async function phoneFileAction(page: Page, name: string, { touch = false } = {}) {
  const activate = (target: Locator) => touch ? target.tap() : target.click();
  await activate(fileMenu(page));
  await activate(phoneFile(page).getByRole('button', { name, exact: true }));
}

export async function openPhoneOutput(page: Page): Promise<void> {
  await fileMenu(page).click();
  const file = phoneFile(page);
  await file.getByRole('tabpanel', { name: 'File' }).getByRole('button', { name: 'Output', exact: true }).click();
}
/** Nút bánh răng mở View trên desktop và tablet. */
export function viewOptions(page: Page): Locator {
  return page.getByRole('button', { name: 'View options', exact: true });
}
export async function openView(page: Page, { touch = false } = {}): Promise<void> {
  const activate = (target: Locator) => touch ? target.tap() : target.click();
  if ((page.viewportSize()?.width ?? 900) > 640) {
    await activate(viewOptions(page));
    return;
  }
  const view = phoneFile(page).getByRole('tab', { name: 'View', exact: true });
  if (!(await view.isVisible())) await activate(fileMenu(page));
  if ((await view.getAttribute('aria-selected')) !== 'true') await activate(view);
}
/** Nút icon Inspector ở header (aria-pressed). */
export function inspectorToggle(page: Page): Locator {
  return page.getByRole('button', { name: 'Inspector', exact: true });
}
/** Tab của panel Inspector: Outline, Properties, Checks, History hoặc Notes. */
export function inspectorTab(page: Page, name: 'Outline' | 'Properties' | 'Checks' | 'History' | 'Notes'): Locator {
  return page.getByRole('tab', { name });
}
/** Nút nhận focus khi bottom sheet Inspector mở trên phone. */
export function phoneInspectorClose(page: Page): Locator {
  return page.getByRole('dialog', { name: 'Inspector', exact: true }).getByRole('button', { name: 'Close Inspector', exact: true });
}
/** Nút .* dùng chung giữa Find trong Edit và Read. */
export function findRegexToggle(page: Page): Locator {
  return page.getByRole('search', { name: 'Find and replace' }).getByRole('button', { name: 'Regular expression', exact: true });
}
/** Mở Inspector (nếu đang đóng) và chọn tab. Chỉ có ở viewport >= 900px, ngoài Zen. */
export async function openInspector(page: Page, tab: 'Outline' | 'Properties' | 'Checks' | 'History' | 'Notes'): Promise<Locator> {
  const t = inspectorToggle(page);
  if ((await t.getAttribute('aria-pressed')) !== 'true') await t.click();
  await inspectorTab(page, tab).click();
  return page.getByRole('complementary', { name: 'Inspector' });
}
/** Zen mở ở mặt đang dùng (Edit → Write, Read/Split → Read); gọi sau khi đã vào Zen để chuyển sang mặt VIẾT (Alt+V) và chờ ô soạn nhận focus. */
export async function enterZenWrite(page: Page): Promise<void> {
  await expect(page.locator('.zc-mode button[aria-pressed=true]')).toHaveText(/Read|Write/); // Zen mở ở mặt đang dùng: Edit vào Write, Read/Split vào Read
  if ((await page.locator('.zc-mode button[aria-pressed=true]').innerText()) === 'Read') await expect(page.locator('.pv-out')).toBeFocused(); // mặt Read đã áp xong (cuộn tới chỗ đang soạn, bản xem giữ focus); Alt+V gửi sớm hơn thì WebKit đặt cuộn lệch
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  // WebKit: nghe phím của Zen gắn sau lần dựng đầu một nhịp, nên Alt+V gửi quá sớm có thể bị mất: thử lại tới khi sang Write (chỉ bấm khi vẫn ở Read, không bật tắt hai lần)
  await expect(async () => {
    if ((await page.locator('.zc-mode button[aria-pressed=true]').innerText()) === 'Read') await page.keyboard.press('Alt+v');
    await expect(page.locator('.zc-mode button[aria-pressed=true]')).toHaveText('Write', { timeout: 600 });
  }).toPass({ timeout: 8000 });
  await expect(page.locator('.ed-ta')).toBeFocused();
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())))); // để căn giữa con trỏ sau khi ô soạn hiện lại ổn định (WebKit đo lần hai)
  await page.waitForTimeout(250); // WebKit còn khôi phục vùng chọn và cuộn một nhịp sau khi ô soạn hiện lại
}

/** Bấm "New document": nếu tài liệu có chữ thì hộp "Start a new document?" hiện ra, xác nhận nó. */
/** Tên của tài liệu đang chọn: ô tên (một tài liệu) hoặc tab đang chọn (nhiều tài liệu). */
export const docName = (page: Page): Locator => page.getByRole('textbox', { name: 'File name' }).or(page.locator('.pv-tabgo[aria-current="true"]'));

export async function newDocument(page: Page, from: Locator = page.getByRole('button', { name: 'New document' })): Promise<void> {
  await from.click();
  const ask = page.getByRole('alertdialog', { name: 'Start a new document' });
  if (await ask.isVisible({ timeout: 400 }).catch(() => false)) await ask.getByRole('button', { name: 'New document' }).click();
}

/** S2: phone đưa Zen vào overflow; desktop/tablet giữ trigger hiện hành. */
export async function enterZen(page: Page, { touch = false } = {}): Promise<void> {
  const activate = (target: Locator) => touch ? target.tap() : target.click();
  if ((page.viewportSize()?.width ?? 900) <= 640) {
    await openView(page, { touch });
    await activate(phoneFile(page).getByRole('button', { name: 'Zen', exact: true }));
  } else await activate(viewTab(page, 'Zen'));
}

export function phoneKeySheet(page: Page) {
  return page.getByRole('dialog', { name: 'More formatting', exact: true });
}

export async function openPhoneKeySheet(page: Page, tab?: 'Markdown' | 'More') {
  await page.getByRole('group', { name: 'Markdown keys' }).getByRole('button', { name: 'More formatting', exact: true }).click();
  const sheet = phoneKeySheet(page);
  if (tab) await sheet.getByRole('tab', { name: tab, exact: true }).click();
  return sheet;
}
