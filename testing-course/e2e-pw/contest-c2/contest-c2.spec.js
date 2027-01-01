// Contest C, round 2 (phones 320-768, offline, keyboard). Optional suite: not part of npm test or the default config.
// test.fail() marks a defect that exists today: when it is fixed the test passes, Playwright reports "expected to fail", and the marker is to be removed.
import { test, expect } from '@playwright/test';

test.use({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });

test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => localStorage.setItem('dslkit.tour-done', 'true'));
});

// C2-01. On a 320 px phone the "Link type" select of the editor toolbar is squeezed to 18 px wide (44 px high): its text and arrow cannot be read
// or hit with a finger. The rules for .board-tools .palette__link (editor.css, phone.css) set min-inline-size: 0 on narrow screens, so the select shrinks to nothing.
for (const [name, path] of [
  ['ru', '/app/editor.html'],
  ['en', '/en/app/editor.html'],
]) {
  test.fail(`C2-01 (${name}) the link type select is wide enough to use at 320 px`, async ({ page }) => {
    await page.goto(path);
    const select = page.locator('select.palette__link').first();
    await expect(select).toBeVisible();
    const box = await select.boundingBox();
    expect(box.width, 'a select narrower than 44 px cannot be read or tapped').toBeGreaterThanOrEqual(44);
  });
}
