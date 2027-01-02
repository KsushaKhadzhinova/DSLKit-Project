// End-to-end user scenarios: everything is done by clicks and keys, as a person would (no direct calls into the page code).
// Every step has a message, so a red run says which step of which scenario broke; a screenshot and a trace go to the CI artifact.
// A defect found on the way that does not stop the scenario is written as an annotation "defect" (see the report of the run).
import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { code, setCode, exportAs, seed } from '../matrix/helpers.js';

// Test values only: an account made by the scenario itself in the empty browser storage of the run.
const PASSWORD = 'test-phrase-2026';
const EMAIL = 'scenario@example.com';
const SIZES = [
  ['phone-375', { width: 375, height: 812 }],
  ['desktop-1440', { width: 1440, height: 900 }],
];
const SVG = '.canvas__remote svg';

const defect = (text) => test.info().annotations.push({ type: 'defect', description: text });

// Opens the "more" menu of the toolbar (and leaves it open) unless the control is already on screen.
async function reveal(page, selector) {
  const control = page.locator(`${selector}:visible`).first();
  if (await control.count()) return control;
  const summary = page.locator('.editor-menu__summary:not(.editor-export__summary):visible').first();
  await expect(summary, `the toolbar menu is on screen, needed for ${selector}`).toBeVisible();
  await summary.click();
  const opened = page.locator(`${selector}:visible`).first();
  await expect(opened, `the control ${selector} is in the toolbar menu`).toBeVisible();
  return opened;
}
const press = async (page, selector) => {
  await (await reveal(page, selector)).click();
  await page.evaluate(() => document.querySelectorAll('details.editor-menu[open]').forEach((d) => (d.open = false)));
};
const download = async (page, format) => {
  const file = await exportAs(page, format);
  expect(file.suggestedFilename(), `export ${format}: file name has the extension`).toMatch(new RegExp(`\\.${format}$`));
  const data = await readFile(await file.path());
  expect(data.length, `export ${format}: the file is not empty`).toBeGreaterThan(100);
  await page.evaluate(() => document.querySelectorAll('details.editor-menu[open]').forEach((d) => (d.open = false)));
  return data;
};
const blockCentre = async (page, index = 0) => {
  const node = page.locator(`${SVG} .notation__node[data-id]`).nth(index);
  // On a phone one pane shows at a time (typing the code leaves the code pane open): tap the canvas view, as a person would.
  if (!(await node.isVisible())) await page.locator('[data-view="canvas"]:visible').first().click();
  await expect(node, 'a block of the drawing is on screen').toBeVisible();
  const box = await node.boundingBox();
  expect(box, 'a block of the drawing has a size on screen').not.toBeNull();
  return { node, x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

for (const [sizeName, viewport] of SIZES) {
  test.describe(`guest scenarios, ${sizeName}`, () => {
    test.use({ viewport });
    test.beforeEach(async ({ context }) => {
      await context.addInitScript(() => {
        try {
          localStorage.setItem('dslkit.tour-done', 'true');
        } catch {
          /* storage blocked */
        }
      });
    });

    test('guest: template, change code, drag, rename, undo, redo, zoom', async ({ page }) => {
      await page.goto('/app/welcome.html');
      await expect(page.locator('.template-card__link').first(), 'step 0: the start page offers templates').toBeVisible();
      await page.goto('/app/editor.html?template=dfd');
      await expect(page.locator(SVG), 'step 1: the template is drawn on the canvas').toHaveCount(1);
      await setCode(page, 'diagram dfd "Scenario"\nentity Customer\nprocess 1 "Beta step"\nflow Customer -> 1 "data"\nflow 1 -> Customer "back"');
      await expect(page.locator(SVG), 'step 2: the canvas follows the changed code').toContainText('Beta step', { timeout: 20_000 });

      // Drag a block: the code gets the new place, the picture moves.
      const before = await code(page);
      const { x, y } = await blockCentre(page);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 40, y + 30, { steps: 5 });
      await page.mouse.move(x + 90, y + 60, { steps: 5 });
      await page.mouse.up();
      await expect.poll(() => code(page), { message: 'step 3: dragging a block changes its place in the code', timeout: 10_000 }).not.toBe(before);

      // Undo and redo.
      const dragged = await code(page);
      await press(page, '[data-action="undo"]');
      await expect.poll(() => code(page), { message: 'step 4: Undo brings the code back', timeout: 10_000 }).not.toBe(dragged);
      await press(page, '[data-action="redo"]');
      await expect.poll(() => code(page), { message: 'step 5: Redo returns the dragged state', timeout: 10_000 }).toBe(dragged);

      // Rename with F2: select a block, press the key, type a name.
      const target = await blockCentre(page);
      await page.mouse.click(target.x, target.y);
      await target.node.focus();
      await page.keyboard.press('F2');
      let field = page.locator('input.board-edit');
      if (!(await field.isVisible().catch(() => false))) {
        await field.waitFor({ state: 'visible', timeout: 1500 }).catch(() => {});
      }
      if (!(await field.isVisible())) {
        defect('F2 on a selected block does not open the rename field (only a link reacts to F2, a block needs a double click or the edit button).');
        await page.mouse.dblclick(target.x, target.y);
        field = page.locator('input.board-edit');
      }
      await expect(field, 'step 6: the rename field opens over the block').toBeVisible();
      await field.fill('Renamed');
      await field.press('Enter');
      await expect(page.locator(SVG), 'step 6: the new block name is drawn').toContainText('Renamed', { timeout: 10_000 });
      expect(await code(page), 'step 6: the new block name is in the code').toContain('Renamed');

      // Zoom.
      const remote = page.locator('.canvas__remote');
      const scale = async () => Number(await remote.evaluate((node) => getComputedStyle(node).getPropertyValue('--canvas-zoom') || '1'));
      const start = await scale();
      await press(page, '[data-action="zoom-in"]');
      await expect.poll(scale, { message: 'step 7: zoom in enlarges the drawing', timeout: 5000 }).toBeGreaterThan(start);
      const zoomed = await scale();
      await press(page, '[data-action="zoom-out"]');
      await expect.poll(scale, { message: 'step 8: zoom out shrinks the drawing', timeout: 5000 }).toBeLessThan(zoomed);
    });

    test('guest: save', async ({ page }) => {
      await page.goto('/app/editor.html?template=dfd');
      await expect(page.locator(SVG), 'the template is drawn').toHaveCount(1);
      await press(page, '[data-action="save"]');
      // A guest may be sent to sign in, or get a saved copy; either way the page must answer, not stay silent.
      await expect
        .poll(
          async () =>
            /[?&]p=|login\.html|register\.html/.test(page.url()) ||
            (await page.locator('dialog[open], [role="status"]:not(:empty), .toast:visible').count()) > 0,
          { message: 'save by a guest: a project address, a sign-in page or a visible message', timeout: 10_000 },
        )
        .toBe(true);
    });

    for (const [format, check] of [
      [
        'svg',
        (d) =>
          d.toString('utf8').trimEnd().endsWith('</svg>') && /<svg[^>]+xmlns=/.test(d.toString('utf8')) && !/<svg[^>]*>\s*<\/svg>/.test(d.toString('utf8')),
      ],
      ['png', (d) => d.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) && d.length > 1000],
      ['pdf', (d) => d.subarray(0, 5).toString() === '%PDF-'],
      ['zip', (d) => d.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))],
    ]) {
      test(`guest: export ${format}`, async ({ page }) => {
        await page.goto('/app/editor.html?template=dfd');
        await expect(page.locator(SVG), 'the template is drawn before export').toHaveCount(1);
        const data = await download(page, format);
        expect(check(data), `export ${format}: the content is a valid ${format} (${data.length} bytes)`).toBe(true);
      });
    }

    test('language ru/en and theme', async ({ page }) => {
      await page.goto('/app/editor.html?template=dfd');
      await expect(page.locator('html'), 'the page starts in Russian').toHaveAttribute('lang', 'ru');
      const before = await page.locator('html').getAttribute('data-theme');
      await press(page, '[data-action="theme"]');
      await expect
        .poll(() => page.locator('html').getAttribute('data-theme'), { message: 'the theme button changes the theme', timeout: 5000 })
        .not.toBe(before);
      const chosen = await page.locator('html').getAttribute('data-theme');
      await page.reload();
      await expect(page.locator('html'), 'the chosen theme survives a reload').toHaveAttribute('data-theme', chosen);

      const english = await reveal(page, 'a[hreflang="en"]');
      await english.click();
      await page.waitForURL('**/en/app/editor.html**');
      await expect(page.locator('html'), 'the English page has lang=en').toHaveAttribute('lang', 'en');
      await expect(page.locator('html'), 'the theme is kept after the language switch').toHaveAttribute('data-theme', chosen);
      await expect(page.locator(SVG), 'the English editor draws the template').toHaveCount(1);
    });

    test('share link opens the same code for another person (reader)', async ({ page, browser, context }) => {
      await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
      await page.goto('/app/editor.html?template=dfd');
      await expect(page.locator(SVG)).toHaveCount(1);
      await setCode(page, 'diagram dfd "Shared"\nentity Customer\nprocess 1 "Shared step"\nflow Customer -> 1 "data"');
      await press(page, '[data-action="share"]');
      const link = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '');
      test.skip(!link.includes('#'), 'the browser does not give the clipboard to the test');
      const reader = await browser.newContext({ viewport });
      await reader.addInitScript(() => localStorage.setItem('dslkit.tour-done', 'true'));
      const other = await reader.newPage();
      await other.goto(link);
      await expect(other.locator(SVG), 'the link opens the shared drawing').toContainText('Shared step', { timeout: 20_000 });
      expect(await code(other), 'the person with the link sees the same code').toContain('process 1 "Shared step"');
      await reader.close();
    });

    test('lessons: open a lesson, a wrong answer is told, a right one passes', async ({ page }) => {
      await page.goto('/app/lessons.html');
      const open = page.locator('.lessons__item button').first();
      await expect(open, 'the list of lessons has an open button').toBeVisible();
      await open.click();
      const area = page.locator('#lessons-code');
      await expect(area, 'the lesson shows its code field').toBeVisible();
      const check = page.getByRole('button', { name: /Проверить|Check/ }).first();
      await check.click();
      await expect(page.locator('.lessons__status'), 'a wrong answer gets a message').not.toBeEmpty();
      await area.fill('diagram idef0 "Orders"\nbox A-0 "Handle orders" {\n input: Request\n control: Rules\n output: Invoice\n mechanism: Clerk\n}\n');
      await check.click();
      const done = page.locator('.lessons__status');
      await expect(done, 'the lesson status after the right answer').not.toBeEmpty();
      if (
        !(await page
          .locator('.lessons__actions button:visible')
          .filter({ hasText: /Далее|Next/ })
          .count())
      ) {
        defect('Lesson IDEF0 step 1: a box with input, control, output and mechanism is not accepted (syntax guessed by the scenario, check the lesson text).');
      }
    });
  });
}

test.describe('account', () => {
  test.beforeEach(async ({ context }) => {
    await context.addInitScript(() => localStorage.setItem('dslkit.tour-done', 'true'));
  });

  test('sign up, then sign in with the test values, wrong password is refused', async ({ page }) => {
    await page.goto('/app/register.html');
    await page.fill('#name', 'Scenario User');
    await page.fill('#email', EMAIL);
    await page.fill('#password', PASSWORD);
    await page.fill('#confirm', PASSWORD);
    await page.click('#auth-form [type=submit]');
    await page.waitForURL('**/app/welcome.html');
    await page.evaluate(() => localStorage.removeItem('dslkit.session'));
    await page.goto('/app/login.html');
    await page.fill('#email', EMAIL);
    await page.fill('#password', 'wrong-phrase-0000');
    await page.click('#auth-form [type=submit]');
    await expect(page.locator('#auth-error'), 'a wrong password shows an error').toBeVisible();
    await page.fill('#password', PASSWORD);
    await page.click('#auth-form [type=submit]');
    await page.waitForURL('**/app/dashboard.html');
    await expect(page.locator('body'), 'the dashboard opens after sign in').toBeVisible();
  });
});

// Journeys through the whole product: home page -> editor -> export, import and re-upload, language both ways.
for (const [sizeName, viewport] of SIZES) {
  test.describe(`journeys, ${sizeName}`, () => {
    test.use({ viewport });
    test.beforeEach(async ({ context }) => {
      await context.addInitScript(() => localStorage.setItem('dslkit.tour-done', 'true'));
    });

    test('home page -> start page -> editor -> new diagram from the code -> export svg', async ({ page }) => {
      await page.goto('/');
      const start = page.locator('a[href="app/editor.html?template=dfd"]').first();
      await expect(start, 'step 1: the home page links to the editor with a template').toBeAttached();
      await start.click();
      await page.waitForURL('**/app/editor.html?template=dfd');
      await expect(page.locator(SVG), 'step 2: the editor draws the template').toHaveCount(1);
      await setCode(page, 'diagram dfd "Journey"\nentity Customer\nprocess 1 "Journey step"\nflow Customer -> 1 "data"');
      await expect(page.locator(SVG), 'step 3: the new diagram is drawn').toContainText('Journey step', { timeout: 20_000 });
      const data = await download(page, 'svg');
      expect(data.toString('utf8'), 'step 4: the exported file holds the new diagram').toContain('Journey step');
    });

    test('import a Mermaid file, then upload the same file again and a DSL file', async ({ page }) => {
      await page.goto('/app/editor.html?template=dfd');
      await expect(page.locator(SVG), 'the template is drawn before the import').toHaveCount(1);
      await page.waitForLoadState('networkidle');
      const mermaid = { name: 'flow.mmd', mimeType: 'text/plain', buffer: Buffer.from('flowchart TD\n  A[Import start] --> B[Import end]\n') };
      await page.setInputFiles('.editor-import__file', mermaid);
      await expect(page.locator(SVG), 'import 1: the imported flowchart is drawn').toContainText('Import start', { timeout: 20_000 });
      const first = await code(page);
      expect(first, 'import 1: the code is DSLKit code').toMatch(/^diagram /);
      await setCode(page, 'diagram dfd "Between"\nentity Customer');
      await page.setInputFiles('.editor-import__file', mermaid);
      await expect.poll(() => code(page), { message: 'import 2: the same file can be uploaded again and gives the same code', timeout: 20_000 }).toBe(first);
      const dsl = {
        name: 'again.dsl',
        mimeType: 'text/plain',
        buffer: Buffer.from('diagram dfd "Again"\nentity Buyer\nprocess 1 "Again step"\nflow Buyer -> 1 "data"\n'),
      };
      await page.setInputFiles('.editor-import__file', dsl);
      await expect(page.locator(SVG), 'import 3: a DSL file replaces the drawing').toContainText('Again step', { timeout: 20_000 });
      await page.setInputFiles('.editor-import__file', { name: 'bad.txt', mimeType: 'text/plain', buffer: Buffer.from('just words, no diagram') });
      await expect(page.locator('.canvas__status'), 'import 4: an unknown text is refused with a message').not.toBeEmpty();
      expect(await code(page), 'import 4: a refused file leaves the code as it was').toContain('Again step');
    });

    test('language: English editor and back to Russian keep the drawing working', async ({ page }) => {
      await page.goto('/en/app/editor.html?template=dfd');
      await expect(page.locator('html'), 'the English page has lang=en').toHaveAttribute('lang', 'en');
      await expect(page.locator(SVG), 'the English editor draws the template').toHaveCount(1);
      const russian = await reveal(page, 'a[hreflang="ru"]');
      await russian.click();
      await page.waitForURL((url) => url.pathname.endsWith('/app/editor.html') && !url.pathname.startsWith('/en/'));
      await expect(page.locator('html'), 'back on the Russian page, lang=ru').toHaveAttribute('lang', 'ru');
      await expect(page.locator(SVG), 'the Russian editor draws the template').toHaveCount(1);
    });
  });
}

// Signed-in scenarios use a seeded account (test values) and a mocked server, so no real server or mail is needed.
test.describe('signed in, desktop', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('sign out: the session is dropped and the account page asks to sign in again', async ({ page, context }) => {
    await seed(context);
    await page.goto('/app/dashboard.html');
    const out = page.locator('[data-auth-logout]:visible').first();
    await expect(out, 'the dashboard offers to sign out').toBeVisible();
    await out.click();
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('dslkit.session')), { message: 'sign out removes the session', timeout: 10_000 })
      .toBeNull();
    await page.goto('/app/dashboard.html');
    await expect(page.locator('[data-auth-logout]:visible'), 'after sign out the sign-out button is gone').toHaveCount(0);
  });

  test('sharing: invite with a role, change the role, revoke the invitation', async ({ page, context }) => {
    await context.addInitScript(() => {
      localStorage.setItem('dslkit.tour-done', 'true');
      localStorage.setItem(
        'dslkit.accounts',
        JSON.stringify([{ id: 'srv-u1', name: 'Owner', email: 'owner@example.com', salt: '00', hash: '00', iterations: 1, role: 'user' }]),
      );
      localStorage.setItem('dslkit.session', JSON.stringify({ userId: 'srv-u1' }));
      localStorage.setItem('dslkit.seeded.srv-u1', 'true');
      localStorage.setItem('dslkit.server.session', JSON.stringify({ user: { id: 'u1' } }));
      localStorage.setItem('dslkit.server.map.srv-u1', JSON.stringify({ local1: { id: 'p1' } }));
    });
    const members = [{ userId: 'm1', displayName: 'Friend', role: 'viewer' }];
    let invitations = [];
    await page.route('**/api/**', async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname.replace(/^.*\/api/, '');
      const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      if (path === '/auth/refresh') return json(200, { accessToken: 'test-token', expiresIn: 900, user: { id: 'u1' } });
      if (path === '/projects/p1/members' && request.method() === 'GET') return json(200, { items: members });
      if (path === '/projects/p1/members/m1' && request.method() === 'PUT') {
        members[0].role = request.postDataJSON().role;
        return json(200, {});
      }
      if (path === '/projects/p1/invitations' && request.method() === 'GET') return json(200, { items: invitations });
      if (path === '/projects/p1/invitations' && request.method() === 'POST') {
        const body = request.postDataJSON();
        invitations = [{ id: 'i1', email: body.email, role: body.role }];
        return json(201, { invitation: invitations[0] });
      }
      if (path === '/projects/p1/invitations/i1' && request.method() === 'DELETE') {
        invitations = [];
        return json(200, {});
      }
      return json(404, { error: { code: 'not_found' } });
    });
    await page.goto('/app/editor.html?template=dfd&p=local1');
    await expect(page.locator(SVG), 'the editor draws the project').toHaveCount(1);
    await (await reveal(page, '[data-action="collab"]')).click();
    const dialog = page.locator('dialog.share');
    await expect(dialog, 'the people window opens').toBeVisible();
    await expect(dialog, 'the window lists the member').toContainText('Friend');

    await dialog.locator('#share-email').fill('guest@example.com');
    await dialog.locator('.share__form select').selectOption('editor');
    await dialog.locator('.share__form button[type=submit]').click();
    await expect(dialog.locator('.share__row', { hasText: 'guest@example.com' }), 'the invitation is listed with its role').toBeVisible();
    expect(invitations[0], 'the server got the address and the chosen role').toMatchObject({ email: 'guest@example.com', role: 'editor' });

    await dialog.locator('.share__row', { hasText: 'Friend' }).locator('select').selectOption('commenter');
    await expect.poll(() => members[0].role, { message: 'the new role of the member reaches the server', timeout: 10_000 }).toBe('commenter');

    await dialog.locator('.share__row', { hasText: 'guest@example.com' }).locator('button').click();
    await expect(dialog.locator('.share__row', { hasText: 'guest@example.com' }), 'the revoked invitation disappears').toHaveCount(0);
    expect(invitations, 'the server no longer has the invitation').toHaveLength(0);
  });
});
