// 375 and 768 px, ru and en: no sideways scroll, status bar items not cut, tap targets, clipped button text, fixed bars not over the field in focus.
import { test, expect } from '@playwright/test';
import { seed, overflowX } from './helpers.js';

test.beforeEach(async ({ context }) => seed(context));

const WIDTHS = [
  [375, 667],
  [768, 1024],
];
const EDITORS = { ru: '/app/editor.html?template=dfd', en: '/en/app/editor.html?template=dfd' };

for (const [lang, url] of Object.entries(EDITORS)) {
  for (const [w, h] of WIDTHS) {
    test.describe(`${lang} ${w}x${h}`, () => {
      test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width: w, height: h });
        await page.goto(url);
        await expect(page.locator('.canvas__remote svg')).toHaveCount(1);
      });

      test('no sideways scroll', async ({ page }) => {
        expect(await overflowX(page)).toBeLessThanOrEqual(1);
      });

      test('status bar items stay inside the bar', async ({ page }) => {
        const bar = page.locator('.editor-status');
        if (!(await bar.isVisible())) test.skip(true, 'status bar is hidden at this size');
        const bad = await bar.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return [...el.children]
            .filter((c) => c.getClientRects().length)
            .map((c) => [c.className, c.getBoundingClientRect()])
            .filter(([, b]) => b.right > r.right + 1 || b.left < r.left - 1 || b.bottom > r.bottom + 1 || b.top < r.top - 1)
            .map(([n]) => n);
        });
        expect(bad, 'status bar items cut by the bar').toEqual([]);
      });

      test('visible buttons are at least 24x24 px and their text is not clipped', async ({ page }) => {
        const bad = await page.evaluate(() => {
          const out = [];
          for (const el of document.querySelectorAll('button, [role="button"], summary, a.button')) {
            const b = el.getBoundingClientRect();
            const cs = getComputedStyle(el);
            if (!b.width || !b.height || cs.visibility === 'hidden' || el.closest('[hidden], [inert]')) continue;
            const name = `${el.tagName}.${String(el.className).slice(0, 40)}`;
            if (b.width < 24 || b.height < 24) out.push(`${name} small ${Math.round(b.width)}x${Math.round(b.height)}`);
            else if (cs.textOverflow !== 'ellipsis' && el.scrollWidth > el.clientWidth + 1 && cs.overflowX !== 'visible') out.push(`${name} clipped text`);
          }
          return out;
        });
        expect(bad).toEqual([]);
      });

      test('a focused field is not covered by a fixed bar', async ({ page }) => {
        const area = page.locator('.code__input');
        if (!(await area.isVisible())) await page.locator('[data-view="code"]:visible').first().click();
        await area.focus();
        await area.scrollIntoViewIfNeeded();
        const covered = await page.evaluate(() => {
          const r = document.activeElement.getBoundingClientRect();
          const top = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 40));
          return top === document.activeElement || document.activeElement.contains(top) ? '' : String(top?.className);
        });
        expect(covered, 'element over the focused field').toBe('');
      });
    });
  }
}
