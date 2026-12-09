import { test, expect } from '@playwright/test';

const VIEWPORTS = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'phone-landscape', width: 844, height: 390 },
  { name: 'laptop', width: 1280, height: 800 },
  { name: 'desktop', width: 1920, height: 920 },
];
const PAGES = [
  ['ru', '/app/docs.html'],
  ['en', '/en/app/docs.html'],
];

const visibleNavItems = (page) =>
  page.locator('.docs__nav').evaluate((nav) => {
    const shown = (node) => {
      const box = node.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && getComputedStyle(node).visibility !== 'hidden';
    };
    const all = [...nav.querySelectorAll('button, input')].filter(shown);
    return {
      total: all.length,
      sections: all.filter((node) => node.matches('.docs__link, .docs__group-title')).length,
      links: all.filter((node) => node.matches('.docs__link')).length,
    };
  });

const openPanel = async (page) => {
  const toggle = page.locator('.docs__toggle');
  if (await toggle.isVisible()) await toggle.click();
};

test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => localStorage.setItem('dslkit.tour-done', 'true'));
});

for (const [lang, path] of PAGES)
  for (const viewport of VIEWPORTS)
    test.describe(`${lang} ${viewport.name} ${viewport.width}x${viewport.height}`, () => {
      test.use({ viewport: { width: viewport.width, height: viewport.height } });

      test('the sidebar has few items, no clipped text and no sideways scroll', async ({ page }) => {
        await page.goto(path);
        await expect(page.locator('.docs__article h2')).toBeVisible();
        const narrow = viewport.width < 768;
        const toggle = page.locator('.docs__toggle');
        if (narrow) {
          await expect(toggle).toBeVisible();
          await expect(toggle).toHaveAttribute('aria-expanded', 'false');
          expect((await visibleNavItems(page)).sections).toBe(0);
          await toggle.click();
          await expect(toggle).toHaveAttribute('aria-expanded', 'true');
        } else {
          await expect(toggle).toBeHidden();
        }
        const counts = await visibleNavItems(page);
        expect(counts.sections).toBeLessThanOrEqual(10);
        expect(counts.links).toBeLessThanOrEqual(5);
        const clipped = await page.locator('.docs__nav').evaluate((nav) =>
          [...nav.querySelectorAll('button, input, label:not(.visually-hidden), p')]
            .filter((node) => node.getBoundingClientRect().width > 0)
            .filter((node) => node.scrollWidth > node.clientWidth + 1 || node.getBoundingClientRect().right > window.innerWidth + 1)
            .map((node) => node.textContent.trim() || node.className),
        );
        expect(clipped).toEqual([]);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow).toBeLessThanOrEqual(0);
      });

      test('every group opens by keyboard and the current group is open', async ({ page }) => {
        await page.goto(path);
        await expect(page.locator('.docs__article h2')).toBeVisible();
        if (viewport.width < 768) await page.locator('.docs__toggle').click();
        const heads = page.locator('.docs__group-title');
        await expect(heads.first()).toHaveAttribute('aria-expanded', 'true');
        await expect(heads.nth(1)).toHaveAttribute('aria-expanded', 'false');
        await heads.nth(1).focus();
        await page.keyboard.press('Enter');
        await expect(heads.nth(1)).toHaveAttribute('aria-expanded', 'true');
        await page.keyboard.press('Tab');
        await expect(page.locator('.docs__items:not([hidden])').nth(1).locator('.docs__link').first()).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(viewport.width < 768 ? page.locator('.docs__article') : page.locator('.docs__link[aria-current="true"]')).toBeFocused();
      });
    });

for (const [lang, path] of PAGES)
  test.describe(`${lang} filter, kinds and the phone drawer`, () => {
    test('the filter narrows the list and says when nothing matches', async ({ page }) => {
      await page.goto(path);
      await expect(page.locator('.docs__article h2')).toBeVisible();
      await openPanel(page);
      await page.fill('#docs-filter', 'zzzzzz');
      await expect(page.locator('.docs__empty')).toBeVisible();
      await expect(page.locator('.docs__link')).toHaveCount(0);
      await page.fill('#docs-filter', lang === 'ru' ? 'корзин' : 'trash');
      await expect(page.locator('.docs__empty')).toBeHidden();
      await expect(page.locator('.docs__link')).toHaveCount(1);
      await page.locator('.docs__link').click();
      await expect(page.locator('.docs__article h2')).toContainText(lang === 'ru' ? 'Корзина' : 'Trash');
    });

    test('only the items of the active tab are listed', async ({ page }) => {
      await page.goto(path);
      await expect(page.locator('.docs__article h2')).toBeVisible();
      await openPanel(page);
      const total = async () => page.locator('.docs__link').count();
      const project = await total();
      await page.locator('[data-docs-kind="guides"]').click();
      const guides = await total();
      await page.locator('[data-docs-kind="code"]').click();
      const code = await total();
      expect([project, guides, code]).toEqual([19, 17, 14]);
    });

    test('on a phone the drawer closes after a pick and with Escape', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(path);
      await expect(page.locator('.docs__article h2')).toBeVisible();
      const toggle = page.locator('.docs__toggle');
      await toggle.click();
      await expect(page.locator('.docs__panel')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.locator('.docs__panel')).toBeHidden();
      await expect(toggle).toBeFocused();
      await toggle.click();
      await page.locator('.docs__link').nth(1).click();
      await expect(page.locator('.docs__panel')).toBeHidden();
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    });

    test('the sidebar stays in view while a long section is read', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(path);
      await page.locator('[data-docs-kind="code"]').click();
      await page
        .locator('.docs__link', { hasText: lang === 'ru' ? 'Тесты' : 'Tests' })
        .click()
        .catch(() => {});
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      const top = await page.locator('.docs__nav').evaluate((nav) => nav.getBoundingClientRect().top);
      expect(top).toBeGreaterThanOrEqual(0);
      expect(top).toBeLessThan(200);
    });
  });
