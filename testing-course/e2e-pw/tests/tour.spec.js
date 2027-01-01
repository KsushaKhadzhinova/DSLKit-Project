// The editor tour: short by default (5 steps), the extended tutorial on request, Esc closes, the card fits a 390 px screen.
import { test, expect } from '@playwright/test';

const PASSWORD = 'test-phrase-2026';

for (const [lang, root, skip, full, next] of [
  ['ru', '', 'Пропустить', 'Расширенное обучение', 'Далее'],
  ['en', '/en', 'Skip', 'Extended tutorial', 'Next'],
]) {
  test(`${lang}: short tour by default, extended on request, Escape closes and remembers`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${root}/app/register.html`);
    await page.fill('#name', 'Tour User');
    await page.fill('#email', `tour-${lang}@example.com`);
    await page.fill('#password', PASSWORD);
    await page.fill('#confirm', PASSWORD);
    await page.click('#auth-form [type=submit]');
    await page.waitForURL('**/app/welcome.html');
    await page.evaluate(() => localStorage.removeItem('dslkit.tour-done'));
    await page.goto(`${root}/app/editor.html`);
    const card = page.locator('.tour');
    await expect(card).toBeVisible();
    await expect(card.locator('.tour__count')).toContainText('5');
    await expect(card.getByRole('button', { name: skip })).toBeVisible();
    const box = await card.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    await card.getByRole('button', { name: full }).click();
    await expect(card.locator('.tour__count')).toContainText('11');
    await page.keyboard.press('Escape');
    await expect(card).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('dslkit.tour-done'))).toBe('true');
    expect(await page.evaluate(() => localStorage.getItem('dslkit.tour-mode'))).toBe('"full"');
    await page.reload();
    await expect(card).toHaveCount(0);
  });

  test(`${lang}: the exercise counts a press on Run, focus stays in the card, Escape returns it`, async ({ page }) => {
    await page.goto(`${root}/app/register.html`);
    await page.fill('#name', 'Tour User');
    await page.fill('#email', `tour-ex-${lang}@example.com`);
    await page.fill('#password', PASSWORD);
    await page.fill('#confirm', PASSWORD);
    await page.click('#auth-form [type=submit]');
    await page.waitForURL('**/app/welcome.html');
    await page.evaluate(() => localStorage.removeItem('dslkit.tour-done'));
    await page.goto(`${root}/app/editor.html`);
    const card = page.locator('.tour');
    await expect(card).toBeVisible();
    await card.getByRole('button', { name: next }).click();
    await page.locator('.tour__target').click();
    await expect(card.locator('.tour__done')).toBeVisible();
    await expect(card).toBeVisible();
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement.closest('.tour'))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(card).toHaveCount(0);
  });
}
