// Key scenarios in every browser and device project: home, editor (block, link, export), templates, Decisions, Expert.
import { test, expect } from '@playwright/test';
import { seed, collectErrors, setCode, code, exportAs } from './helpers.js';

test.beforeEach(async ({ context }) => seed(context));

test('home shows the title and the main call to action', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await expect(page.locator('#hero-title')).toBeVisible();
  await expect(page.locator('a[href*="app/"]').first()).toBeAttached();
  expect(errors).toEqual([]);
});

test('editor: create a block and a link, the canvas follows the code', async ({ page }) => {
  await page.goto('/app/editor.html?template=dfd');
  await expect(page.locator('.canvas__remote svg')).toHaveCount(1);
  await setCode(page, 'diagram dfd "Matrix"\nentity Customer\nprocess 1 "Beta step"\nflow Customer -> 1 "data"\nflow 1 -> Customer "back"');
  await expect(page.locator('.canvas__remote svg')).toContainText('Customer', { timeout: 20_000 });
  await expect(page.locator('.canvas__remote svg')).toContainText('Beta step', { timeout: 20_000 });
  await expect(page.locator('.canvas__remote svg')).toContainText('data');
  expect(await code(page)).toContain('flow Customer -> 1');
});

for (const [format, check] of [
  ['svg', (d) => d.toString('utf8').includes('<svg')],
  ['png', (d) => d.subarray(1, 4).toString() === 'PNG'],
]) {
  test(`editor: export ${format}`, async ({ page }) => {
    await page.goto('/app/editor.html?template=dfd');
    await expect(page.locator('.canvas__remote svg')).toHaveCount(1);
    const download = await exportAs(page, format);
    expect(download.suggestedFilename()).toMatch(new RegExp(`\\.${format}$`));
    const { readFile } = await import('node:fs/promises');
    expect(check(await readFile(await download.path()))).toBe(true);
  });
}

test('editor: templates panel lists templates and one opens', async ({ page }) => {
  await page.goto('/app/editor.html');
  const opener = page.locator('[data-panel="templates"]:visible, [data-proxy="templates"]:visible').first();
  if (!(await opener.count())) await page.locator('.editor-menu__summary:not(.editor-export__summary):visible').click();
  await page.locator('[data-panel="templates"]:visible, [data-proxy="templates"]:visible').first().click();
  const items = page.locator('.templates__item:visible');
  await expect(items.first()).toBeVisible();
  expect(await items.count()).toBeGreaterThan(3);
  await items.first().click();
  await expect(page.locator('.canvas__remote svg')).toHaveCount(1);
});

test('Decisions: the example gives a ranked result', async ({ page }) => {
  const errors = collectErrors(page);
  // The page is short now (the steps are folded), so the first-visit tour would sit over the button: this scenario is about the result, not the tour.
  await page.addInitScript(() => localStorage.setItem('dslkit.tour-done-decision', 'true'));
  await page.goto('/app/decision.html');
  await page.locator('[data-decision-example]').click();
  await expect(page.locator('[data-decision-result]')).not.toBeEmpty();
  expect(errors).toEqual([]);
});

test('Expert: opens, shows the knowledge base choice and a question area', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/app/expert.html');
  await expect(page.locator('.expert__h1')).toBeVisible();
  await expect(page.locator('[data-expert-kb]').first()).toBeVisible();
  await expect(page.locator('[data-expert-run]')).toBeAttached();
  expect(errors).toEqual([]);
});
