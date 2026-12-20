// Sizes, zoom, rotation, resize while working. Chromium, Firefox and WebKit by project; no sideways scroll of the page.
import { test, expect } from '@playwright/test';
import { PAGES, seed, overflowX } from './helpers.js';
import { SIZES, ZOOMS } from './viewports.js';

test.beforeEach(async ({ context }) => seed(context));

// D-120-01 (fixed): the application pages decision, expert and welcome were wider than the window at 280 px and below; the English copies are checked too.
const EN_PAGES = { 'en/decision': '/en/app/decision.html', 'en/expert': '/en/app/expert.html', 'en/welcome': '/en/app/welcome.html' };

for (const [size, width, height] of [...SIZES, ...ZOOMS.map(([n, w, h]) => [n, w, h])]) {
  test(`no sideways scroll at ${size} ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const bad = [];
    for (const [name, url] of Object.entries({ ...PAGES, ...EN_PAGES })) {
      await page.goto(url);
      await page.waitForLoadState('load');
      const x = await overflowX(page);
      if (x > 1) bad.push(`${name}: ${x}px`);
    }
    expect(bad, 'pages wider than the window').toEqual([]);
  });
}

test('rotation and resize while the editor works', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(PAGES.editor);
  await expect(page.locator('.canvas__remote svg')).toHaveCount(1);
  for (const [w, h] of [
    [844, 390],
    [390, 844],
    [1280, 800],
    [320, 568],
    [1280, 200],
    [768, 1024],
  ]) {
    await page.setViewportSize({ width: w, height: h });
    await expect(page.locator('.canvas__remote svg')).toHaveCount(1);
    expect(await overflowX(page), `${w}x${h}`).toBeLessThanOrEqual(1);
  }
});

test('the main action stays reachable at low heights', async ({ page }) => {
  for (const h of [300, 250, 200]) {
    await page.setViewportSize({ width: 800, height: h });
    await page.goto(PAGES.editor);
    await expect(page.locator('.canvas__remote svg')).toHaveCount(1);
    const save = page.locator('[data-action="save"]').first();
    await save.scrollIntoViewIfNeeded();
    const box = await save.boundingBox();
    expect(box, `save button at height ${h}`).not.toBeNull();
  }
});
