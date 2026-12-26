import { expect } from '@playwright/test';
// Shared helpers of the device matrix: seeded signed-in state, overflow measurement, console error collection.
export const PAGES = {
  home: '/',
  editor: '/app/editor.html?template=dfd',
  decision: '/app/decision.html',
  expert: '/app/expert.html',
  welcome: '/app/welcome.html',
};

export async function seed(context, extra = {}) {
  await context.addInitScript((e) => {
    try {
      localStorage.setItem('dslkit.tour-done', 'true');
      if (e.theme) localStorage.setItem('dslkit.theme', JSON.stringify(e.theme));
      if (!localStorage.getItem('dslkit.accounts')) {
        localStorage.setItem(
          'dslkit.accounts',
          JSON.stringify([{ id: 'e2e0000000000001', name: 'Matrix User', email: 'matrix@example.com', salt: '00', hash: '00', iterations: 1, role: 'user' }]),
        );
        localStorage.setItem('dslkit.session', JSON.stringify({ userId: 'e2e0000000000001' }));
        localStorage.setItem('dslkit.seeded.e2e0000000000001', 'true');
      }
    } catch {
      /* storage blocked: the page must still work without it */
    }
  }, extra);
}

// Horizontal overflow of the page itself, in pixels (0 when none). Scroll containers inside the page are fine.
export const overflowX = (page) => page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth));

export function collectErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  return errors;
}

export const code = (page) => page.locator('.code__line code').evaluateAll((nodes) => nodes.map((n) => n.textContent).join('\n'));

export async function setCode(page, text) {
  const area = page.locator('.code__input');
  // On narrow screens only one pane shows at a time: switch to the code pane first.
  if (!(await area.isVisible())) await page.locator('[data-view="code"]:visible').first().click();
  // Wait until the editor has loaded its template and drawn it, or the late load overwrites the edit.
  await expect(area).not.toHaveValue('');
  await expect(page.locator('.canvas__remote svg')).toHaveCount(1);
  await page.waitForLoadState('networkidle');
  // The editor loads the template after the first paint and may overwrite an early edit: type again until the code keeps the text.
  await expect(async () => {
    await area.fill(text);
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    expect(await area.inputValue()).toBe(text);
  }).toPass({ timeout: 15_000 });
}

// Opens the export list on desktop (own button) or on a phone (the "more" menu first), then clicks the format.
export async function exportAs(page, format) {
  const direct = page.locator('.editor-export__summary:visible');
  if (await direct.count()) await direct.first().click();
  else {
    await page.locator('.editor-menu__summary:not(.editor-export__summary):visible').first().click();
    await page.locator('.editor-menu__subsummary').first().click();
  }
  return Promise.all([page.waitForEvent('download'), page.locator(`[data-export="${format}"]:visible`).first().click()]).then(([d]) => d);
}
