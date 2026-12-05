// Main user path, modelled on testing-course/full/*e2e*.py: sign up, sign in, create, save, rename, open, export.
import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const PASSWORD = 'test-phrase-2026';
const code = (page) => page.locator('.code__line code').evaluateAll((nodes) => nodes.map((n) => n.textContent).join('\n'));

for (const [lang, root] of [
  ['ru', ''],
  ['en', '/en'],
]) {
  test.describe(lang, () => {
    test.beforeEach(async ({ context }) => {
      await context.addInitScript(() => localStorage.setItem('dslkit.tour-done', 'true'));
    });

    async function signUp(page) {
      await page.goto(`${root}/app/register.html`);
      await page.fill('#name', 'Test User');
      await page.fill('#email', 'flows@example.com');
      await page.fill('#password', PASSWORD);
      await page.fill('#confirm', PASSWORD);
      await page.click('#auth-form [type=submit]');
      await page.waitForURL('**/app/welcome.html');
    }

    async function createAndSave(page, title) {
      await page.goto(`${root}/app/welcome.html`);
      await page.locator('.template-card__link').nth(1).click();
      await page.waitForURL('**/editor.html?template=*');
      await expect(page.locator('.canvas__remote svg')).toHaveCount(1);
      await page
        .locator('.code__line code')
        .first()
        .evaluate((node, t) => {
          node.textContent = `diagram bpmn "${t}"`;
          node.dispatchEvent(new Event('input', { bubbles: true }));
        }, title);
      await page.locator('[data-action="save"]:visible').first().click();
      await expect(page).toHaveURL(/[?&]p=/);
    }

    test('sign up, sign out, wrong password, sign in', async ({ page }) => {
      await signUp(page);
      await page.goto(`${root}/app/dashboard.html`);
      const burger = page.locator('.burger__button');
      if (!(await page.locator('[data-auth-logout]:visible').count()) && (await burger.isVisible())) await burger.click();
      await page.locator('[data-auth-logout]:visible').first().click();
      // Sign-out leaves the application: wait for that navigation, or WebKit interrupts the next goto.
      await page.waitForURL((url) => !url.pathname.includes('/app/'));
      expect(await page.evaluate(() => localStorage.getItem('dslkit.session'))).toBeNull();
      await page.goto(`${root}/app/login.html`);
      await page.fill('#email', 'flows@example.com');
      await page.fill('#password', 'wrong-phrase-0000');
      await page.click('#auth-form [type=submit]');
      await expect(page.locator('#auth-error')).toBeVisible();
      await page.fill('#password', PASSWORD);
      await page.click('#auth-form [type=submit]');
      await page.waitForURL('**/app/dashboard.html');
    });

    test('create, save, rename, open', async ({ page }) => {
      await signUp(page);
      await createAndSave(page, 'Flow diagram');
      await page.goto(`${root}/app/dashboard.html`);
      const card = page.locator('[data-project]').first();
      await expect(card.locator('.project-card__link')).toHaveText('Flow diagram');
      await card.locator('.project-card__menu').click();
      await card.locator('[data-act="rename"]').click();
      await page.locator('.dialog__input').fill('Renamed diagram');
      await page.locator('.dialog form').evaluate((form) => form.requestSubmit());
      await expect(card.locator('.project-card__link')).toHaveText('Renamed diagram');
      await page.reload();
      await expect(page.locator('[data-project] .project-card__link').first()).toHaveText('Renamed diagram');
      await page.locator('[data-project] .project-card__link').first().click();
      await page.waitForURL(/editor\.html\?.*p=/);
      await expect(page.locator('.canvas__remote svg')).toHaveCount(1);
      expect(await code(page)).toContain('diagram bpmn');
    });

    for (const [format, check] of [
      ['svg', (data) => data.toString('utf8').includes('<svg')],
      ['png', (data) => data.subarray(1, 4).toString() === 'PNG'],
      ['drawio', (data) => data.toString('utf8').includes('<mxfile')],
    ]) {
      test(`export ${format}`, async ({ page }) => {
        await signUp(page);
        await createAndSave(page, 'Export diagram');
        await page.locator('.editor-menu__summary:visible').click();
        await page.locator('.editor-menu__subsummary').click();
        const [download] = await Promise.all([page.waitForEvent('download'), page.locator(`[data-export="${format}"]`).click()]);
        expect(download.suggestedFilename()).toMatch(new RegExp(`\\.${format}$`));
        const data = await readFile(await download.path());
        expect(check(data)).toBe(true);
      });
    }
  });
}
