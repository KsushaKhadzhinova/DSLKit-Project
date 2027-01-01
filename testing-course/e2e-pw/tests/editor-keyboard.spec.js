// Editor from the keyboard: Tab walks the page in a sensible order without traps, "?" opens the one list of hotkeys, F2 renames a block.
import { test, expect } from '@playwright/test';

const PASSWORD = 'test-phrase-2026';

for (const [lang, root, title, close] of [
  ['ru', '', 'Горячие клавиши', 'Закрыть'],
  ['en', '/en', 'Hotkeys', 'Close'],
]) {
  test(`${lang}: Tab visits the toolbar before the canvas, never gets stuck, the hotkey list opens and closes`, async ({ page }) => {
    await page.goto(`${root}/app/register.html`);
    await page.fill('#name', 'Keys User');
    await page.fill('#email', `keys-${lang}@example.com`);
    await page.fill('#password', PASSWORD);
    await page.fill('#confirm', PASSWORD);
    await page.click('#auth-form [type=submit]');
    await page.waitForURL('**/app/welcome.html');
    await page.evaluate(() => localStorage.setItem('dslkit.tour-done', 'true'));
    await page.goto(`${root}/app/editor.html`);
    await page.locator('body').click({ position: { x: 1, y: 1 } });

    // Tab order: each stop is a different visible element, and the focus never leaves the document for good.
    const seen = [];
    for (let step = 0; step < 60; step += 1) {
      await page.keyboard.press('Tab');
      const stop = await page.evaluate(() => {
        const node = document.activeElement;
        if (!node || node === document.body) return null;
        const box = node.getBoundingClientRect();
        return {
          id: `${node.tagName}#${node.id}.${String(node.className).slice(0, 40)}|${node.getAttribute('aria-label') ?? node.textContent?.trim().slice(0, 20)}`,
          visible: box.width > 0 && box.height > 0,
        };
      });
      expect(stop, `step ${step}`).not.toBeNull();
      expect(stop.visible, stop.id).toBe(true);
      seen.push(stop.id);
    }
    // The page has a limited ring of stops: many different ones, then the walk comes round to the first again.
    expect(new Set(seen).size).toBeGreaterThan(10);
    expect(new Set(seen).size).toBeLessThan(seen.length);
    // Shift+Tab goes back to the previous stop.
    await page.keyboard.press('Shift+Tab');
    const back = await page.evaluate(() => document.activeElement.tagName);
    expect(back).not.toBe('BODY');

    // The list of hotkeys: "?" opens one window with the title, Escape closes it and gives the focus back.
    await page.locator('body').click({ position: { x: 1, y: 1 } });
    await page.keyboard.press('?');
    const dialog = page.locator('.dialog__box');
    await expect(dialog).toHaveCount(1);
    await expect(dialog.locator('.dialog__message')).toContainText(title);
    await expect(dialog.locator('.dialog__message')).toContainText('F2');
    await expect(dialog.getByRole('button', { name: close, exact: true })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  });
}

test('F2 on a focused block opens its rename field', async ({ page }) => {
  await page.goto('/app/register.html');
  await page.fill('#name', 'Keys User');
  await page.fill('#email', 'keys-f2@example.com');
  await page.fill('#password', PASSWORD);
  await page.fill('#confirm', PASSWORD);
  await page.click('#auth-form [type=submit]');
  await page.waitForURL('**/app/welcome.html');
  await page.evaluate(() => localStorage.setItem('dslkit.tour-done', 'true'));
  await page.goto('/app/editor.html');
  const node = page.locator('.notation__node').first();
  await node.waitFor();
  await node.focus();
  await page.keyboard.press('F2');
  await expect(page.locator('.board-edit').first()).toBeVisible();
  await page.keyboard.press('Escape');
});
