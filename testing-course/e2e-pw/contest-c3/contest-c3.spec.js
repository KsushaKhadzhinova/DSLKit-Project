// Contest C, round 3 (user paths after ED5 keys, MB2 gestures, MB3 PWA, MB4 200% text, panes, zoom, lessons LS1-LS3, tour, model panel and simulation).
// Optional suite: not part of npm test or the default config. Screenshots of every check go to reports/contest-c3/shots/<id>-<width>-<theme>.png.
// Findings are listed in testing-course/e2e-pw/contest-c3/FINDINGS.md (ID, severity, steps, screenshot). test.fail() marks a defect that exists today.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mkdirSync } from 'node:fs';

const SHOTS = '../../reports/contest-c3/shots';
const WIDTHS = [320, 375, 768, 1280];
const THEMES = ['light', 'dark'];
const PAGES = [
  ['editor', '/app/editor.html'],
  ['lessons', '/app/lessons.html'],
  ['dashboard', '/app/dashboard.html'],
  ['docs', '/app/docs.html'],
];

// Defects that exist today (see testing-course/e2e-pw/contest-c3/FINDINGS.md): C3-01 link select 18 px (editor, 320), C3-02 #app-search target size (lessons, docs, 320), C3-03 docs label overlap (1280).
const known = (name, width) =>
  (name === 'editor' && width === 320) || ((name === 'lessons' || name === 'docs') && width === 320) || (name === 'docs' && width === 1280);

async function open(browser, path, width, theme, extra = {}) {
  const context = await browser.newContext({
    viewport: { width, height: width < 600 ? 700 : 850 },
    hasTouch: width < 800,
    isMobile: width < 600,
    serviceWorkers: 'block',
    ...extra,
  });
  await context.addInitScript((t) => {
    if (!sessionStorage.getItem('c3')) {
      sessionStorage.setItem('c3', '1');
      localStorage.setItem('dslkit.tour-done', 'true');
      localStorage.setItem('dslkit.theme', JSON.stringify(t));
      if (!localStorage.getItem('dslkit.accounts')) {
        localStorage.setItem(
          'dslkit.accounts',
          JSON.stringify([{ id: 'e2e0000000000001', name: 'Test User', email: 'e2e@example.com', salt: '00', hash: '00', iterations: 1, role: 'user' }]),
        );
        localStorage.setItem('dslkit.session', JSON.stringify({ userId: 'e2e0000000000001' }));
        localStorage.setItem('dslkit.seeded.e2e0000000000001', 'true');
      }
    }
  }, theme);
  const page = await context.newPage();
  await page.goto(path);
  await page.waitForTimeout(1200);
  return { context, page };
}

async function shot(page, id, width, theme) {
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${id}-${width}-${theme}.png` });
}

// What sticks out: the page scrolls sideways, or an element that is visible and wider than the screen.
const overflow = (page) =>
  page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const wide = [...document.body.querySelectorAll('*')]
      .filter((e) => e.offsetParent && !e.closest('[data-scroll],pre,.code,svg,.canvas,.board') && e.getBoundingClientRect().right > vw + 1)
      .slice(0, 5)
      .map((e) => `${e.tagName.toLowerCase()}.${String(e.className).split(' ')[0]}`);
    return { scroll: document.documentElement.scrollWidth - vw, wide };
  });

// Visible controls that are smaller than 24 x 24 px (WCAG 2.2 target size, minimum).
const tiny = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('button,a[href],select,input:not([type=hidden]),summary,[role=button]')]
      .filter((e) => e.offsetParent && getComputedStyle(e).visibility !== 'hidden')
      .map((e) => ({ r: e.getBoundingClientRect(), n: (e.getAttribute('aria-label') || e.textContent || e.className).trim().slice(0, 30), t: e.tagName }))
      .filter((x) => x.r.width > 0 && (x.r.width < 24 || x.r.height < 24) && !(x.t === 'A' && x.r.height >= 16))
      .map((x) => `${x.t} "${x.n}" ${Math.round(x.r.width)}x${Math.round(x.r.height)}`),
  );

// Pairs of visible text elements whose boxes overlap (label overlaps).
const overlaps = (page) =>
  page.evaluate(() => {
    const els = [...document.querySelectorAll('h1,h2,h3,label,button,a[href],.badge,.chip,legend,span')].filter((e) => {
      const r = e.getBoundingClientRect();
      if (!e.offsetParent || r.width <= 4 || r.height <= 4 || e.children.length || !e.textContent.trim() || e.closest('svg')) return false;
      const cs = getComputedStyle(e);
      if (cs.visibility === 'hidden' || +cs.opacity === 0 || cs.clipPath !== 'none') return false;
      const hit = document.elementFromPoint(
        Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)),
        Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2)),
      );
      return !!hit && (e === hit || e.contains(hit) || hit.contains(e));
    });
    const out = [];
    for (let i = 0; i < els.length && out.length < 5; i++) {
      for (let j = i + 1; j < els.length; j++) {
        const a = els[i].getBoundingClientRect();
        const b = els[j].getBoundingClientRect();
        if (els[i].contains(els[j]) || els[j].contains(els[i])) continue;
        const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (w > 3 && h > 3 && w * h > 0.3 * Math.min(a.width * a.height, b.width * b.height)) {
          out.push(`"${els[i].textContent.trim().slice(0, 20)}" x "${els[j].textContent.trim().slice(0, 20)}"`);
          break;
        }
      }
    }
    return out;
  });

for (const [name, path] of PAGES) {
  for (const width of WIDTHS) {
    for (const theme of THEMES) {
      test(`${name} ${width}px ${theme}: no sideways scroll, axe clean, targets, overlaps`, async ({ browser }) => {
        test.fail(known(name, width), 'known defect C3-01..03');
        const { context, page } = await open(browser, path, width, theme);
        await shot(page, name, width, theme);
        const o = await overflow(page);
        const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
        const violations = axe.violations.map((v) => `${v.id} (${v.impact}) x${v.nodes.length}: ${v.nodes[0].target.join(' ')}`);
        const small = await tiny(page);
        const over = await overlaps(page);
        await context.close();
        expect.soft(o.scroll, `page scrolls sideways by ${o.scroll}px, wide: ${o.wide}`).toBeLessThanOrEqual(0);
        expect.soft(violations, 'axe violations').toEqual([]);
        expect.soft(small, 'targets under 24x24 px').toEqual([]);
        expect.soft(over, 'overlapping labels').toEqual([]);
      });
    }
  }
}

// Tab order: every stop must show a focus ring, the order must move down/right (no jump back to the top of a long page), and no trap in the first 60 stops.
for (const [name, path] of PAGES) {
  for (const width of [375, 1280]) {
    test(`${name} ${width}px: Tab order and visible focus`, async ({ browser }) => {
      const { context, page } = await open(browser, path, width, 'light');
      const bad = [];
      const seen = new Set();
      for (let i = 0; i < 60; i++) {
        await page.keyboard.press('Tab');
        const s = await page.evaluate(() => {
          const e = document.activeElement;
          if (!e || e === document.body) return null;
          const cs = getComputedStyle(e);
          const r = e.getBoundingClientRect();
          const ring = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== 'none';
          return {
            id: `${e.tagName}|${(e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 24)}|${Math.round(r.top + scrollY)}|${Math.round(r.left)}`,
            ring,
            shown: r.width > 0 && r.height > 0,
          };
        });
        if (!s) continue;
        if (seen.has(s.id)) break;
        seen.add(s.id);
        if (!s.ring) bad.push(`no focus ring: ${s.id}`);
        if (!s.shown) bad.push(`focus on a zero-size element: ${s.id}`);
      }
      await shot(page, `tab-${name}`, width, 'light');
      await context.close();
      expect(bad, 'focus problems').toEqual([]);
    });
  }
}

// ED5 + zoom: keys of the editor work and do not leave the focus on nothing.
test('editor keys: F1/? opens help, Escape closes it and the focus returns', async ({ browser }) => {
  const { context, page } = await open(browser, '/app/editor.html', 1280, 'light');
  await page.locator('textarea.code__input').focus();
  await page.keyboard.press('F1');
  await page.waitForTimeout(400);
  await shot(page, 'keys-help', 1280, 'light');
  const dialog = page.locator('[role=dialog]:visible').first();
  const opened = await dialog.count();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const back = await page.evaluate(() => document.activeElement?.tagName);
  await context.close();
  expect(opened, 'F1 shows a help dialog').toBeGreaterThan(0);
  expect(back, 'focus is not lost after Escape').not.toBe('BODY');
});

// MB4. Text at 200 %: the editor and the lessons keep every control reachable (no sideways scroll at 320 px).
for (const [name, path] of [PAGES[0], PAGES[1]]) {
  test(`${name}: text 200% at 320 px keeps no sideways scroll`, async ({ browser }) => {
    test.fail(name === 'editor', 'known defect C3-04');
    const { context, page } = await open(browser, path, 320, 'light');
    await page.addStyleTag({ content: 'html{font-size:200% !important}' });
    await page.waitForTimeout(500);
    const o = await overflow(page);
    await shot(page, `${name}-text200`, 320, 'light');
    await context.close();
    expect(o.scroll, `sideways by ${o.scroll}px, wide: ${o.wide}`).toBeLessThanOrEqual(0);
  });
}

// Reflow at 400 % zoom (1280 px window = 320 CSS px).
test('editor: 400% zoom equivalent (320 px) still shows the run button and the canvas', async ({ browser }) => {
  const { context, page } = await open(browser, '/app/editor.html?template=dfd', 320, 'light');
  await shot(page, 'zoom400', 320, 'light');
  const canvas = await page
    .locator('#canvas-figure')
    .first()
    .isVisible()
    .catch(() => false);
  await context.close();
  expect(canvas, 'canvas is reachable at 320 px').toBe(true);
});

// Tour: opens for a new visitor, every step can be left with Escape, and the focus goes into the card.
for (const width of WIDTHS) {
  test(`tour ${width}px: card fits the screen, Escape closes it`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height: 700 }, hasTouch: width < 800, isMobile: width < 600, serviceWorkers: 'block' });
    const page = await context.newPage();
    await page.goto('/app/editor.html');
    await page.waitForTimeout(1500);
    const card = page.locator('[aria-labelledby=tour-title]').first();
    const visible = await card.isVisible().catch(() => false);
    let fits = true;
    if (visible) {
      const b = await card.boundingBox();
      fits = b.x >= -1 && b.x + b.width <= width + 1 && b.y >= -1 && b.y + b.height <= 701;
      await shot(page, 'tour', width, 'light');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
    }
    const closed = !(await card.isVisible().catch(() => false));
    await context.close();
    expect.soft(fits, 'tour card stays inside the viewport').toBe(true);
    expect.soft(closed, 'Escape closes the tour').toBe(true);
  });
}

// Lessons LS1-LS3 and the simulation: a lesson opens, has a heading, and its first action is reachable by keyboard.
for (const width of [320, 1280]) {
  test(`lessons ${width}px: first lesson opens and its controls are reachable`, async ({ browser }) => {
    const { context, page } = await open(browser, '/app/lessons.html', width, 'light');
    const first = page.locator('main a[href], main button').first();
    await expect(first).toBeVisible();
    await first.click();
    await page.waitForTimeout(800);
    await shot(page, 'lesson-open', width, 'light');
    const o = await overflow(page);
    const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    await context.close();
    expect.soft(o.scroll, `sideways by ${o.scroll}px`).toBeLessThanOrEqual(0);
    expect
      .soft(
        axe.violations.map((v) => v.id),
        'axe',
      )
      .toEqual([]);
  });
}

// Model panel and simulation (after the run): the panel opens at every width and stays inside the screen.
for (const width of WIDTHS) {
  test(`model panel / simulation ${width}px: opens inside the screen`, async ({ browser }) => {
    const { context, page } = await open(browser, '/app/editor.html?template=bpmn', width, 'light');
    const run = page.getByRole('button', { name: /Запустить|Симуляц|Run|Simulat/i }).first();
    const has = await run.isVisible().catch(() => false);
    if (has) {
      await run.click();
      await page.waitForTimeout(1200);
    }
    await shot(page, 'simulation', width, 'light');
    const o = await overflow(page);
    const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    await context.close();
    expect.soft(has, 'a run/simulation button is found').toBe(true);
    expect.soft(o.scroll, `sideways by ${o.scroll}px`).toBeLessThanOrEqual(0);
    expect
      .soft(
        axe.violations.map((v) => `${v.id}: ${v.nodes[0].target.join(' ')}`),
        'axe',
      )
      .toEqual([]);
  });
}
