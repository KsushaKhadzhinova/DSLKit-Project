// Pull request smoke: three engines, three sizes, the pages that must always open.
import { test, expect } from '@playwright/test';
import { PAGES, seed, overflowX, collectErrors } from './helpers.js';
import { SMOKE_SIZES } from './viewports.js';

for (const [size, width, height] of SMOKE_SIZES) {
  test.describe(size, () => {
    test.use({ viewport: { width, height } });
    for (const [name, url] of Object.entries(PAGES)) {
      test(`${name} opens without errors or sideways scroll`, async ({ page, context }) => {
        await seed(context);
        const errors = collectErrors(page);
        await page.goto(url);
        await expect(page.locator('h1').first()).toBeAttached();
        if (name === 'editor') await expect(page.locator('.canvas__remote svg')).toHaveCount(1);
        expect(await overflowX(page), 'horizontal overflow of the page').toBeLessThanOrEqual(1);
        expect(errors).toEqual([]);
      });
    }
  });
}
