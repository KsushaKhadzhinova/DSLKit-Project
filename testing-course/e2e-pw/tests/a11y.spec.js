// Report only: axe-core on every page of site/ (ru, en, light, dark) and the Tab order. Findings go to reports/e2e-pw/a11y/*.json.
import { test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const out = new URL('../../../reports/e2e-pw/a11y/', import.meta.url);
const app = ['dashboard', 'decision', 'docs', 'editor', 'expert', 'login', 'register', 'settings', 'welcome'];
const pages = ['/', '/privacy.html', '/thanks.html', ...app.map((n) => `/app/${n}.html`)];
const all = [...pages, ...pages.map((p) => `/en${p}`), ...[400, 403, 404, 405, 431, 500].map((n) => `/errors/${n}.html`)];

async function prepare(context, theme) {
  await context.addInitScript((t) => {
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
  }, theme);
}

const save = (name, data) => {
  mkdirSync(out, { recursive: true });
  writeFileSync(new URL(name, out), JSON.stringify(data, null, 1));
};
const slug = (path) => path.replace(/[^a-z0-9]+/gi, '_');

for (const theme of ['light', 'dark']) {
  for (const path of all) {
    test(`axe ${theme} ${path}`, async ({ page, context }) => {
      await prepare(context, theme);
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      await page.evaluate(() => document.fonts.ready);
      const { violations } = await new AxeBuilder({ page }).analyze();
      save(`axe-${theme}${slug(path)}.json`, {
        path,
        theme,
        applied: await page.evaluate(() => document.documentElement.dataset.theme ?? null),
        violations: violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          help: v.help,
          count: v.nodes.length,
          nodes: v.nodes.slice(0, 4).map((n) => n.target.join(' ')),
        })),
      });
    });
  }
}

for (const path of all) {
  test(`focus ${path}`, async ({ page, context }) => {
    await prepare(context, 'light');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => document.fonts.ready);
    const positive = await page.locator('[tabindex]').evaluateAll((nodes) => nodes.filter((n) => n.tabIndex > 0).length);
    const steps = [];
    for (let i = 0; i < 60; i += 1) {
      await page.keyboard.press('Tab');
      const step = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return null;
        if (el.dataset.seen) return 'loop';
        el.dataset.seen = '1';
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        const name = `${el.tagName.toLowerCase()}.${[...el.classList].join('.')} ${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40)}`;
        const onScreen =
          r.width > 0 &&
          r.height > 0 &&
          r.right > 0 &&
          r.left < innerWidth &&
          r.bottom > 0 &&
          r.top < innerHeight &&
          s.visibility !== 'hidden' &&
          s.opacity !== '0';
        const ring = (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== 'none';
        return { name, onScreen, ring, x: Math.round(r.x), y: Math.round(r.y) };
      });
      if (step === 'loop') break;
      if (step) steps.push(step);
    }
    save(`focus${slug(path)}.json`, { path, positive, steps });
  });
}
