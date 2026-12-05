// E2E_BASE_URL=http://127.0.0.1:4409 node tools/mobile-overlay-fuzz.cjs webkit [start] [end]
// Mặc định chạy 25 chuỗi. FUZZ_SEED đổi seed, FUZZ_REPLAY=1 chạy từng chuỗi từng đỏ trong review.
// FUZZ_EXTENDED=1 dùng tập thao tác vòng 4. Đặt end=1000 để chạy 200 chuỗi mỗi viewport.
// FUZZ_JOBS cho phép chạy nhiều context độc lập trong cùng browser. Replay luôn chạy tuần tự.
const { chromium, webkit } = require('@playwright/test');
const replay = require('./fixtures/mobile-overlay-replays.json');

const engine = process.argv[2];
const seed = Number(process.env.FUZZ_SEED ?? 725833);
const extended = process.env.FUZZ_EXTENDED === '1';
const base = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:4409/';
const windows = [[390, 844], [360, 740], [844, 390], [1024, 480], [1280, 900]];
const keys = { InspectorKey: 'Control+Shift+o', Palette: 'Control+/', CtrlF: 'Control+f', Esc: 'Escape', 'Alt+n': 'Alt+n' };
const actions = {
  present: ['CtrlF', 'InspectorKey', 'Esc', 'Back', 'rotate', 'Alt+n', 'about'],
  modal: ['Back', 'Esc', 'rotate', 'CtrlF'],
  find: ['File', 'Documents', 'Inspector', 'Present', 'Esc', 'about', 'Alt+n', 'replaceFile', 'type', 'Palette'],
  menu: ['Find', 'Present', 'Output and share', 'Esc', 'about'],
  editor: ['Edit', 'Read', 'Split', 'Zen', 'CtrlF', 'File', 'Documents', 'Inspector', 'Output and share', 'Present', 'about', 'Back', 'Alt+n', 'type', 'Esc', 'rotate', 'hold', 'release', 'Find', 'forward', 'replaceFile', 'Find', 'Present', 'Documents', 'Inspector', 'Read', 'Zen', 'Find'],
};
if (extended) {
  actions.editor.push('Palette', 'help', 'theme', 'font', 'note', 'mark', 'reload', 'lightbox', 'toggle', 'share', 'site', 'url', 'keyboard', 'newdoc', 'shareHash');
  actions.find.push('theme', 'help', 'keyboard', 'reload', 'share', 'site', 'url', 'newdoc', 'shareHash');
  actions.modal.push('Tab', 'ShiftTab', 'shareHash');
}
const commands = {
  help: 'Keyboard shortcuts', theme: 'Document theme', share: 'Share with password',
  site: 'Export static site', url: 'Open from URL', newdoc: 'New document', toggle: 'Toggle light / dark',
};

async function hitClick(page, selector, name) {
  const point = await page.evaluate(([selector, name]) => {
    for (const element of document.querySelectorAll(selector)) {
      if (element.disabled || (name && (element.getAttribute('aria-label') || element.textContent).trim() !== name)) continue;
      const visible = element.getBoundingClientRect();
      if (!visible.width) continue;
      if (element.closest('.pv-menu-file')) element.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      const rect = element.getBoundingClientRect();
      const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
      if (element.contains(document.elementFromPoint(x, y))) return { x, y };
    }
  }, [selector, name]);
  if (!point) return false;
  await page.mouse.click(point.x, point.y);
  return true;
}

async function step(page, op, index, viewport, chunk) {
  if (op in commands) {
    await page.keyboard.press('Control+/');
    const input = page.locator('.pal input');
    if (!await input.isVisible()) return false;
    await input.fill(commands[op]);
    if (!await page.locator('.pal-row').count()) { await page.keyboard.press('Escape'); return false; }
    await input.press('Enter');
    return true;
  }
  if (op === 'reload') {
    chunk.flush();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('.ed-ta').waitFor({ state: 'attached' });
    return true;
  }
  if (op === 'keyboard') {
    const size = page.viewportSize();
    await page.setViewportSize({ width: size.width, height: Math.min(430, size.height) });
    await page.evaluate(() => visualViewport.dispatchEvent(new Event('resize')));
    return true;
  }
  if (op === 'shareHash') { await page.evaluate(() => { location.hash = 'd=U1YISi3LTC0HAA'; }); return true; }
  if (op === 'lightbox') return hitClick(page, '.md-doc img');
  if (op === 'mark' || op === 'note') {
    const selected = await page.evaluate(() => {
      const text = document.querySelector('.md-doc p');
      if (!text?.getClientRects().length) return false;
      const range = new Range();
      range.selectNodeContents(text);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      return true;
    });
    if (!selected) return false;
    await page.keyboard.press(op === 'note' ? 'n' : 'h');
    return true;
  }
  if (['font', 'Tab', 'ShiftTab'].includes(op)) {
    await page.keyboard.press({ font: '=', Tab: 'Tab', ShiftTab: 'Shift+Tab' }[op]);
    return true;
  }
  const file = '[aria-label="File menu"]';
  const click = (selector, name) => hitClick(page, selector, name);
  if (op === 'Zen' && page.viewportSize().width <= 640) {
    await click(file);
    return click('.pv-menu-file button', 'Zen');
  }
  if (['Edit', 'Read', 'Split', 'Zen'].includes(op)) return click('[role=group] button', op);
  if (op === 'File') return click(file);
  if (op === 'Documents') return click('.pv-documents-go');
  if (op === 'Inspector') return click('.pv-outline-go,[aria-label="Inspector"]');
  if (['Output and share', 'Present', 'Find'].includes(op)) {
    if (op === 'Present' && await click('button', 'Present')) return true;
    if (!await page.locator('.pv-menu-file').isVisible()) {
      await click(file);
      await page.waitForTimeout(50);
    }
    return click('.pv-menu-file button', op);
  }
  if (op === 'replaceFile') {
    await page.getByLabel('Choose a Markdown file').setInputFiles({
      name: 'replacement.md', mimeType: 'text/markdown', buffer: Buffer.from('# Replaced ' + index),
    });
  } else if (op === 'about') await page.evaluate(() => { location.hash = 'about'; });
  else if (op === 'Back' || op === 'forward') {
    await page.evaluate((a) => { if (history.state || location.hash) history[a](); }, op === 'Back' ? 'back' : 'forward');
  } else if (op === 'rotate') await page.setViewportSize({ width: viewport.height, height: viewport.width });
  else if (op === 'hold') chunk.delayed = true;
  else if (op === 'release') chunk.flush();
  else if (op === 'type') await page.keyboard.type('x');
  else await page.keyboard.press(keys[op]);
  return true;
}

async function invariants(page) {
  return page.evaluate(() => {
    const errors = [];
    const modal = document.querySelector(':modal'), focus = document.activeElement;
    const find = document.querySelector('.pv-find');
    const hit = (node) => {
      const r = node.getBoundingClientRect();
      return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    };
    const zen = document.querySelector('.home-tool .pv[data-zen]');
    if (getComputedStyle(document.body).overflowY !== 'visible' ||
        getComputedStyle(document.documentElement).overflowY !== (modal || zen ? 'hidden' : 'visible')) errors.push('overflow');
    if (zen && Math.abs(zen.getBoundingClientRect().top) >= 1) errors.push('zen-offscreen');
    if (modal && !modal.contains(focus)) errors.push('focus-outside-modal');
    if (focus !== document.body && (!focus.getClientRects().length || focus.closest('[inert]'))) errors.push('hidden-focus');
    if (focus !== document.body && focus !== document.documentElement && focus.getClientRects().length) {
      const r = focus.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
      const target = hit(focus);
      if (x >= 0 && y >= 0 && x < innerWidth && y < innerHeight && !(focus.contains(target) || target?.contains(focus))) {
        errors.push('focus-covered:' + focus.className + ' by ' + target?.className);
      }
    }
    if (find) {
      const editorMenu = find.closest('.pv-src') && (document.querySelector('.pv-menu-file') ||
        (matchMedia('(max-width: 899px)').matches && document.querySelector('.pv-menu, .pv-menu-keys:not([hidden])')));
      if (editorMenu) {
        if (!find.hidden || find.getClientRects().length) errors.push('find-visible-under-menu');
      } else if (!find.offsetHeight || !find.contains(hit(find.querySelector('input')))) errors.push('find-covered');
    }
    const about = document.querySelector('#about');
    if (scrollY === 0 && about && getComputedStyle(about).visibility === 'visible' && about.getBoundingClientRect().height &&
      about.getBoundingClientRect().top < innerHeight - 1) errors.push('about-edge:' + Math.round(about.getBoundingClientRect().top));
    return errors;
  });
}

async function checkAbout(page, errors) {
  const atStart = await page.evaluate(() => !document.querySelector(':modal,[data-zen],.pv-menu') && !location.hash && scrollY === 0);
  if (!atStart) return;
  await page.evaluate(() => { location.hash = 'about'; });
  await page.waitForTimeout(350);
  if (!await page.evaluate(() => scrollY > 0)) { errors.push('about-unreached'); return; }
  await page.keyboard.press('PageDown');
  await page.waitForTimeout(550);
  await page.goBack({ waitUntil: 'commit' });
  await page.waitForTimeout(550);
  const offset = await page.evaluate(() => scrollY);
  if (offset !== 0) errors.push('back-offset:' + offset);
}

async function run(browser, i, recorded) {
  const runSeed = recorded?.seed ?? seed;
  let randomState = runSeed + i;
  const rand = (n) => ((randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0) / 4294967296 * n) | 0;
  const [width, height] = windows[i % windows.length];
  const viewport = { width, height };
  const mobile = i % windows.length < 4;
  let page;
  const steps = [], errors = [], held = [];
  const chunk = {
    delayed: false,
    flush() { this.delayed = false; held.splice(0).forEach((resolve) => resolve()); },
  };
  try {
    page = await browser.newPage({ viewport, isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block', reducedMotion: 'reduce' });
    page.setDefaultTimeout(3500);
    await page.addInitScript((logo) => localStorage.setItem('mdprev-md', '# Seed\n\nneedle\n\n'.repeat(15) + (logo ? '![logo](/favicon.svg)' : '')), extended || runSeed === 890213);
    await page.route(/(StudioFind|ReadFind|MobileDocuments|StudioSlides|InspectorPanel|MobileOutput|StudioAssets|ThemeDialog|ShareDialog|SiteDialog|ShellDialogs|ReadNotes|ImageLightbox|ZenCards|phone-key-menu)\..*\.js/, async (route) => {
      if (chunk.delayed) await new Promise((resolve) => held.push(resolve));
      await route.continue().catch(() => {});
    });
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    await page.locator('.ed-ta').waitFor({ state: 'attached' });
    await page.waitForTimeout(80);
    const count = recorded?.steps.length ?? 8 + rand(8);
    for (let j = 0; j < count; j++) {
      const layer = await page.evaluate(() => {
        if (document.querySelector('.sl-modal:modal')) return 'present';
        if (document.querySelector(':modal')) return 'modal';
        if (document.querySelector('.pv-find:not([hidden])')) return 'find';
        return document.querySelector('.pv-menu-file') ? 'menu' : 'editor';
      });
      const original = recorded?.steps[j];
      const op = original?.endsWith(' unavailable -> Esc') ? 'Esc' : original ?? actions[layer][rand(actions[layer].length)];
      const ran = await step(page, op, j, viewport, chunk);
      if (!ran) await page.keyboard.press('Escape');
      steps.push(ran ? op : op + ' unavailable -> Esc');
      await page.waitForTimeout(extended ? 60 : 30);
      if (extended && !chunk.delayed) {
        for (const error of await invariants(page)) {
          if (!errors.some((seen) => seen.endsWith(error))) errors.push(j + ' ' + error);
        }
      }
    }
    chunk.flush();
    await page.waitForTimeout(150);
    errors.push(...await invariants(page));
    await checkAbout(page, errors);
  } catch (error) {
    errors.push('harness:' + String(error).slice(0, 180));
  } finally {
    chunk.flush();
    await page?.close();
  }
  console.log(JSON.stringify({ engine, seed: runSeed, i, steps, errors }));
  return errors.length;
}

async function main() {
  if (!['chromium', 'webkit'].includes(engine)) throw Error('Choose chromium or webkit');
  const browser = await { chromium, webkit }[engine].launch();
  try {
    let failures = 0;
    if (process.env.FUZZ_REPLAY) {
      for (const record of replay.filter((r) => r.engine === engine)) failures += await run(browser, record.i, record);
    } else {
      let next = Number(process.argv[3] ?? 0);
      const end = Number(process.argv[4] ?? 25);
      const jobs = Number(process.env.FUZZ_JOBS ?? 1);
      if (!Number.isSafeInteger(jobs) || jobs < 1) throw Error('FUZZ_JOBS must be a positive integer');
      const worker = async () => {
        let errors = 0;
        while (next < end) {
          const index = next++;
          errors += await run(browser, index);
        }
        return errors;
      };
      const totals = await Promise.all(Array.from({ length: Math.min(jobs, end - next) }, worker));
      failures = totals.reduce((total, errors) => total + errors, 0);
    }
    process.exitCode = failures ? 1 : 0;
  } finally {
    await browser.close();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
