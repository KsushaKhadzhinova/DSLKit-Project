// Strange conditions: media preferences, no JavaScript, slow or no network, blocked storage, no fonts, RTL, long strings, input methods, old user agents.
import { test, expect } from '@playwright/test';
import { PAGES, seed, overflowX, collectErrors, setCode, exportAs } from './helpers.js';
import { OLD_UAS } from './viewports.js';

const open = ['home', 'editor', 'decision', 'expert'];

test.describe('media preferences', () => {
  for (const [label, opts] of [
    ['reduced motion', { reducedMotion: 'reduce' }],
    ['dark scheme', { colorScheme: 'dark' }],
    ['light scheme', { colorScheme: 'light' }],
    ['forced colors', { forcedColors: 'active' }],
    ['more contrast', { contrast: 'more' }],
  ]) {
    test(label, async ({ browser }) => {
      const context = await browser.newContext(opts);
      await seed(context);
      const page = await context.newPage();
      const errors = collectErrors(page);
      for (const name of open) {
        await page.goto(PAGES[name]);
        await expect(page.locator('h1').first()).toBeAttached();
        expect(await overflowX(page), name).toBeLessThanOrEqual(1);
      }
      if (opts.reducedMotion) {
        await page.goto('/');
        const long = await page.evaluate(
          () =>
            [...document.querySelectorAll('*')].filter(
              (n) => parseFloat(getComputedStyle(n).animationDuration) > 1 && getComputedStyle(n).animationName !== 'none',
            ).length,
        );
        expect(long, 'long animations under reduced motion').toBe(0);
      }
      expect(errors).toEqual([]);
      await context.close();
    });
  }
});

test('system font size 200 percent keeps the pages usable', async ({ page }) => {
  await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => (document.documentElement.style.fontSize = '200%')));
  await page.setViewportSize({ width: 1280, height: 800 });
  for (const name of open) {
    await page.goto(PAGES[name]);
    await expect(page.locator('h1').first()).toBeAttached();
    expect(await overflowX(page), name).toBeLessThanOrEqual(1);
  }
});

test.describe('no JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('home still has readable text and a message', async ({ page }) => {
    await page.goto('/');
    expect((await page.locator('body').innerText()).length).toBeGreaterThan(200);
    await expect(page.locator('h1').first()).toBeVisible();
  });
  test('the editor tells what is needed', async ({ page }) => {
    await page.goto('/app/editor.html');
    await expect(page.locator('.editor-noscript')).toBeVisible();
  });
});

test('slow network: the home page loads over 3G-like latency', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'CDP throttling is Chromium only');
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 400,
    downloadThroughput: (400 * 1024) / 8,
    uploadThroughput: (400 * 1024) / 8,
  });
  await page.goto('/', { timeout: 80_000 });
  await expect(page.locator('#hero-title')).toBeVisible();
});

test('offline after the first visit: the offline page or cached page answers', async ({ browser, browserName }) => {
  test.skip(browserName === 'webkit', 'service workers in headless WebKit are not reliable');
  const context = await browser.newContext({ serviceWorkers: 'allow' });
  await seed(context);
  const page = await context.newPage();
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker && navigator.serviceWorker.ready);
  // The worker claims the page and fills its cache on install: wait for both, not for a fixed time.
  await expect.poll(() => page.evaluate(async () => !!navigator.serviceWorker.controller && (await caches.keys()).length > 0)).toBe(true);
  await context.setOffline(true);
  const reply = await page.goto('/app/editor.html').catch(() => null);
  const text = reply ? await page.locator('body').innerText() : '';
  expect(text.length, 'something is shown offline instead of the browser error page').toBeGreaterThan(20);
  await context.close();
});

test('blocked localStorage does not break the pages', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('denied', 'SecurityError');
      },
    });
  });
  const errors = collectErrors(page);
  for (const name of ['home', 'decision', 'expert']) {
    await page.goto(PAGES[name]);
    await expect(page.locator('h1').first()).toBeAttached();
  }
  expect(errors).toEqual([]);
});

test('cookies blocked and fresh private-like context', async ({ browser }) => {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  await context.route('**/*', (route) => route.continue({ headers: { ...route.request().headers(), cookie: '' } }));
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.locator('#hero-title')).toBeVisible();
  await context.close();
});

test('web fonts blocked: text stays visible and unclipped', async ({ page }) => {
  await page.route(/\.(woff2?|ttf|otf)(\?.*)?$/, (route) => route.abort());
  for (const name of open) {
    await page.goto(PAGES[name]);
    await expect(page.locator('h1').first()).toBeVisible();
    expect(await overflowX(page), name).toBeLessThanOrEqual(1);
  }
});

test('right to left language and direction do not break the layout', async ({ page, context }) => {
  await seed(context);
  await page.addInitScript(() =>
    document.addEventListener('DOMContentLoaded', () => {
      document.documentElement.dir = 'rtl';
      document.documentElement.lang = 'ar';
    }),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  for (const name of open) {
    await page.goto(PAGES[name]);
    await expect(page.locator('h1').first()).toBeAttached();
    expect(await overflowX(page), name).toBeLessThanOrEqual(1);
  }
});

test('long words, emoji and a very long file name in a title', async ({ page, context }) => {
  await seed(context);
  await page.setViewportSize({ width: 390, height: 844 });
  const long = 'Pneumonoultramicroscopicsilicovolcanoconiosis ' + 'Электроэнцефалографическийпсевдоэпителиально '.repeat(3) + '😀🏳️‍🌈👨‍👩‍👧‍👦 ' + 'x'.repeat(240);
  await page.goto(PAGES.editor);
  await expect(page.locator('.canvas__remote svg')).toHaveCount(1);
  await setCode(page, `diagram dfd "${long}"\nentity Customer\nprocess 1 "😀 ${long.slice(0, 80)}"\nflow Customer -> 1 "😀"\nflow 1 -> Customer "😀"`);
  await expect(page.locator('.canvas__remote svg')).toHaveCount(1);
  expect(await overflowX(page)).toBeLessThanOrEqual(1);
  const download = await exportAs(page, 'svg');
  expect(download.suggestedFilename().length, 'file name stays below the file system limit').toBeLessThanOrEqual(255);
});

test('keyboard only: Tab walks the page, held Tab does not trap or crash', async ({ page, context }) => {
  await seed(context);
  const errors = collectErrors(page);
  await page.goto(PAGES.editor);
  await expect(page.locator('.canvas__remote svg')).toHaveCount(1);
  for (let i = 0; i < 80; i += 1) await page.keyboard.press('Tab');
  const seen = await page.evaluate(() => document.activeElement && document.activeElement !== document.body);
  expect(seen, 'focus stays inside the document').toBe(true);
  await page.keyboard.down('Tab');
  for (let i = 0; i < 40; i += 1) await page.keyboard.press('Tab');
  await page.keyboard.up('Tab');
  expect(errors).toEqual([]);
});

test('double click and lost focus do not break the editor', async ({ page, context }) => {
  await seed(context);
  const errors = collectErrors(page);
  await page.goto(PAGES.editor);
  const canvas = page.locator('.canvas__remote svg');
  await expect(canvas).toHaveCount(1);
  await canvas.dblclick({ position: { x: 20, y: 20 }, force: true }).catch(() => {});
  await page.evaluate(() => {
    window.dispatchEvent(new Event('blur'));
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await expect(canvas).toHaveCount(1);
  expect(errors).toEqual([]);
});

test.describe('touch only', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test('Decisions works with taps', async ({ page, context, browserName }) => {
    test.skip(browserName === 'firefox', 'tap needs a touch context that Firefox does not provide');
    await seed(context);
    await page.goto(PAGES.decision);
    await page.locator('[data-decision-example]').tap();
    await expect(page.locator('[data-decision-result]')).not.toBeEmpty();
  });
});

test.describe('old engines by user agent', () => {
  for (const [name, ua] of Object.entries(OLD_UAS)) {
    test(`user agent ${name}: pages open, no errors`, async ({ browser }) => {
      const context = await browser.newContext({ userAgent: ua });
      await seed(context);
      const page = await context.newPage();
      const errors = collectErrors(page);
      for (const n of open) {
        await page.goto(PAGES[n]);
        await expect(page.locator('h1').first()).toBeAttached();
      }
      expect(errors).toEqual([]);
      await context.close();
    });
  }
});

test('feature detection: the capabilities the site needs exist in this engine', async ({ page }) => {
  await page.goto('/');
  const missing = await page.evaluate(() => {
    const need = {
      fetch: typeof fetch,
      Promise: typeof Promise,
      URL: typeof URL,
      Blob: typeof Blob,
      'crypto.subtle': typeof (crypto && crypto.subtle),
      structuredClone: typeof structuredClone,
      ResizeObserver: typeof ResizeObserver,
      IntersectionObserver: typeof IntersectionObserver,
      'CSS.supports': typeof (CSS && CSS.supports),
      serviceWorker: typeof navigator.serviceWorker,
    };
    return Object.entries(need)
      .filter(([, t]) => t === 'undefined')
      .map(([k]) => k);
  });
  expect(missing).toEqual([]);
});

// WCAG 1.4.4 and 1.4.12: text at 200% with the spacing the criterion names (line 1.5, letters 0.12, words 0.16) must not push anything out of the window.
const SPACING = '*{line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}';
const enlarge = async (page) => {
  await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => (document.documentElement.style.fontSize = '200%')));
  page.on('load', () => page.addStyleTag({ content: SPACING }).catch(() => {}));
};

test.describe('text 200% with wider spacing on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 } });
  for (const path of ['/app/docs.html', '/app/expert.html', '/app/decision.html', '/app/settings.html']) {
    test(`${path} stays inside the window`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
      await seed(context);
      const page = await context.newPage();
      await enlarge(page);
      await page.goto(path);
      await expect(page.locator('h1').first()).toBeAttached();
      await page.addStyleTag({ content: SPACING });
      expect(await overflowX(page), path).toBeLessThanOrEqual(1);
      await context.close();
    });
  }

  test('the registration title keeps whole words', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
    const page = await context.newPage();
    await enlarge(page);
    await page.goto('/app/register.html');
    await page.addStyleTag({ content: SPACING });
    const style = await page.locator('#auth-title').evaluate((n) => getComputedStyle(n).overflowWrap);
    expect(style).toBe('normal');
    const lines = await page.locator('#auth-title').evaluate((n) => {
      const range = document.createRange();
      range.selectNodeContents(n);
      return range.getClientRects().length;
    });
    expect(lines, 'the single word "Регистрация" is on one line').toBe(1);
    await context.close();
  });

  test('the steps of the decision page are folded, so the first working section is near', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
    await seed(context);
    const page = await context.newPage();
    await enlarge(page);
    await page.goto('/app/decision.html');
    await expect(page.locator('details.decision__how')).not.toHaveAttribute('open', '');
    await expect(page.locator('.decision__steps')).toBeHidden();
  });
});

test('forced colors: the chosen editor mode differs from the others by more than a thin border', async ({ browser }) => {
  const context = await browser.newContext({ forcedColors: 'active', viewport: { width: 375, height: 812 } });
  await seed(context);
  const page = await context.newPage();
  await page.goto(PAGES.editor);
  const pressed = page.locator('.editor-bottom-nav__item[aria-pressed="true"]').first();
  const other = page.locator('.editor-bottom-nav__item[aria-pressed="false"]').first();
  await expect(pressed).toBeVisible();
  const read = (l) => l.evaluate((n) => ({ bg: getComputedStyle(n).backgroundColor, border: getComputedStyle(n).borderTopWidth }));
  const a = await read(pressed);
  const b = await read(other);
  expect(a.bg, 'filled with the selection color').not.toBe(b.bg);
  expect(b.border, 'the others keep an outline').not.toBe('0px');
  await context.close();
});
