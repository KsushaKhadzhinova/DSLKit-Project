// Editor accessibility: axe (WCAG 2.2 AA incl. target size), the focus stays inside an open dialog and comes back, Escape closes only the dialog.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const PASSWORD = 'test-phrase-2026';

for (const [lang, root] of [
  ['ru', ''],
  ['en', '/en'],
]) {
  test(`${lang}: editor has no axe violations (WCAG 2.2 AA), the dialog traps Tab and Escape returns the focus`, async ({ page }) => {
    await page.goto(`${root}/app/register.html`);
    await page.fill('#name', 'A11y User');
    await page.fill('#email', `a11y-${lang}@example.com`);
    await page.fill('#password', PASSWORD);
    await page.fill('#confirm', PASSWORD);
    await page.click('#auth-form [type=submit]');
    await page.waitForURL('**/app/welcome.html');
    await page.evaluate(() => localStorage.setItem('dslkit.tour-done', 'true'));
    await page.goto(`${root}/app/editor.html`);
    await page.locator('.notation__node').first().waitFor();

    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    expect(
      violations.map(
        (v) =>
          `${v.id}: ${v.nodes
            .map((n) => n.target.join(' '))
            .slice(0, 3)
            .join(' | ')}`,
      ),
    ).toEqual([]);

    // Dialog: focus never leaves the box while Tab is pressed, Escape closes it and the focus returns to the block that had it.
    const node = page.locator('.notation__node').first();
    await node.focus();
    await page.keyboard.press('?');
    const box = page.locator('.dialog__box');
    await expect(box).toHaveCount(1);
    for (let step = 0; step < 6; step += 1) {
      await page.keyboard.press(step % 2 ? 'Shift+Tab' : 'Tab');
      expect(await page.evaluate(() => !!document.activeElement?.closest('.dialog__box'))).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(box).toHaveCount(0);
    await expect(node).toBeFocused();
  });
}
