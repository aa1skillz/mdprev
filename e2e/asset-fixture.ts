import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test as base, webkit, type BrowserContext, type Page } from '@playwright/test';

export const test = base.extend<{ assetContext: BrowserContext; assetPage: Page }>({
  assetContext: async ({ browserName, context, baseURL, serviceWorkers, viewport }, use) => {
    if (browserName !== 'webkit') { await use(context); return; }
    // WebKit không lưu được Blob/File vào IndexedDB trong context tạm mặc định của Playwright.
    const profile = await mkdtemp(join(tmpdir(), 'mdprev-assets-webkit-'));
    let persistent: BrowserContext | undefined;
    try {
      persistent = await webkit.launchPersistentContext(profile, { baseURL, serviceWorkers, viewport });
      await use(persistent);
    } finally {
      try { await persistent?.close(); } finally { await rm(profile, { recursive: true, force: true }); }
    }
  },
  assetPage: async ({ assetContext }, use) => {
    await use(await assetContext.newPage());
  },
});
