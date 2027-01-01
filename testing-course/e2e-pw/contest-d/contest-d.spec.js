// Contest D (every notation, storage failures, two tabs, huge diagrams, Unicode, keyboard). Optional suite: not part of npm test or the default config.
// test.fail() marks a defect that exists today: when it is fixed the test passes, Playwright reports "expected to fail", and the marker is to be removed.
// The plain tests are guards for behaviour that was measured to be correct.
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { seed, setCode } from '../matrix/helpers.js';

const KEYS = [
  'idef0',
  'idef1',
  'idef1x',
  'idef3',
  'idef4',
  'idef5',
  'dfd',
  'erd',
  'bpmn',
  'petri',
  'gost',
  'graph',
  'dag',
  'uml-class',
  'uml-object',
  'uml-component',
  'uml-composite',
  'uml-deployment',
  'uml-package',
  'uml-profile',
  'uml-usecase',
  'uml-activity',
  'uml-state',
  'uml-sequence',
  'uml-communication',
  'uml-timing',
  'uml-overview',
  'mindmap',
  'orgchart',
  'nodetree',
  'c4',
  'network',
  'decision',
  'pert',
  'raci',
  'wbs',
  'epc',
  'gantt',
];

const NOTATIONS_MODULE = '/js/notations/index.js';

// Runs the renderer of the page in the browser and returns the time it needed, in milliseconds.
const renderTime = (page, source) =>
  page.evaluate(
    async ([module, text]) => {
      const { parseDiagram, renderNotation } = await import(module);
      const model = parseDiagram(text);
      const start = performance.now();
      renderNotation(model);
      return { ms: performance.now() - start, errors: model.problems.filter((p) => p.severity === 'error').length };
    },
    [NOTATIONS_MODULE, source],
  );

const star = (header, hub, leaf, link, count) => {
  const lines = [header, hub];
  for (let i = 0; i < count; i += 1) lines.push(leaf(i));
  for (let i = 0; i < count; i += 1) lines.push(link(i), link(i, true));
  return lines.join('\n');
};

test.describe('huge diagrams', () => {
  test.beforeEach(async ({ page, context }) => {
    await seed(context);
    await page.goto('/app/editor.html?template=dfd');
    await page.waitForSelector('.canvas__remote svg');
    // Warm the renderer up: the first drawing in a page also pays for compiling the code.
    await renderTime(page, 'diagram dfd "w"\nentity A\nprocess 1 "P"\nflow A -> 1 "x"\nflow 1 -> A "y"');
  });

  // D-01. The DFD renderer is quadratic in the number of flows: 300 processes with 600 flows take about 2 s, 600 processes about 8 s and 1200 about 33 s
  // on the main thread, and the page does not answer meanwhile. The same star in BPMN with 800 flows is drawn in 40 ms. Hot spots: cuts, costOf and shares in
  // site/js/notations/flow-render.js (the cost of routing every edge is summed over all other edges).
  test.fail('D-01 a DFD with 300 processes and 600 flows is drawn in under half a second', async ({ page }) => {
    const source = star(
      'diagram dfd "big"\nentity A',
      'store D1 "Store"',
      (i) => `process ${i + 1} "P${i}"`,
      (i, back) => (back ? `flow ${i + 1} -> A "y"` : `flow A -> ${i + 1} "x"`),
      300,
    );
    const { ms, errors } = await renderTime(page, source);
    expect(errors, 'the source must be valid, or the test measures an error path').toBe(0);
    expect(ms, `drawing took ${Math.round(ms)} ms`).toBeLessThan(500);
  });

  // D-02. The same quadratic cost in the GOST flowchart: a hub with 400 branches takes about 1.4 s and 800 branches several seconds, against 40 ms in BPMN.
  test.fail('D-02 a GOST flowchart with 400 branches is drawn in under half a second', async ({ page }) => {
    const lines = ['diagram gost "big"', 'start s "S"', 'process h "Hub"', 'end e "E"', 'flow s -> h'];
    for (let i = 0; i < 400; i += 1) lines.push(`process t${i} "T${i}"`, `flow h -> t${i}`, `flow t${i} -> e`);
    const { ms, errors } = await renderTime(page, lines.join('\n'));
    expect(errors).toBe(0);
    expect(ms, `drawing took ${Math.round(ms)} ms`).toBeLessThan(500);
  });

  test('D-03 a BPMN hub with 400 branches is drawn in under half a second (guard)', async ({ page }) => {
    const lines = ['diagram bpmn "big"', 'start s "S"', 'task h "Hub"', 'end e "E"', 'flow s -> h'];
    for (let i = 0; i < 400; i += 1) lines.push(`task t${i} "T${i}"`, `flow h -> t${i}`, `flow t${i} -> e`);
    const { ms, errors } = await renderTime(page, lines.join('\n'));
    expect(errors).toBe(0);
    expect(ms).toBeLessThan(500);
  });

  test('D-04 200000 characters in one line or one label do not hang any notation (guard)', async ({ page }) => {
    const { worst } = await page.evaluate(
      async ([module]) => {
        const { NOTATION_KEYS, parseDiagram, renderNotation } = await import(module);
        let slowest = { key: '', ms: 0 };
        for (const key of NOTATION_KEYS) {
          const header = key.startsWith('uml-') ? `diagram uml ${key.slice(4)} "t"` : `diagram ${key} "t"`;
          for (const body of ['a'.repeat(200000), `node X "${'é'.repeat(200000)}"`, 'a -> '.repeat(30000), '{'.repeat(50000), '"'.repeat(100001)]) {
            const start = performance.now();
            renderNotation(parseDiagram(`${header}\n${body}`));
            const ms = performance.now() - start;
            if (ms > slowest.ms) slowest = { key, ms };
          }
        }
        return { worst: slowest };
      },
      [NOTATIONS_MODULE],
    );
    expect(worst.ms, `slowest: ${worst.key}`).toBeLessThan(3000);
  });
});

test.describe('every notation: template, canvas, export', () => {
  for (const key of KEYS) {
    test(`D-10 ${key}: template draws, SVG and PNG export are valid`, async ({ page, context }) => {
      await seed(context);
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(`/app/editor.html?template=${key}`);
      await expect(page.locator('.canvas__remote svg')).toHaveCount(1);
      await page.waitForLoadState('networkidle');
      const box = await page.locator('.canvas__remote svg').boundingBox();
      expect(box.width).toBeGreaterThan(50);
      expect(box.height).toBeGreaterThan(50);
      const take = async (format) => {
        await page.locator('.editor-export__summary:visible').first().click();
        const [download] = await Promise.all([page.waitForEvent('download'), page.locator(`[data-export="${format}"]:visible`).first().click()]);
        const bytes = readFileSync(await download.path());
        await page.keyboard.press('Escape');
        return bytes;
      };
      const svg = await take('svg');
      const wellFormed = await page.evaluate(
        (text) => !new DOMParser().parseFromString(text, 'image/svg+xml').querySelector('parsererror'),
        svg.toString('utf8'),
      );
      expect(wellFormed, 'the exported SVG is well-formed XML').toBe(true);
      const png = await take('png');
      expect(png.subarray(1, 4).toString()).toBe('PNG');
      expect(png.length).toBeGreaterThan(1000);
      expect(errors).toEqual([]);
    });
  }
});

test.describe('storage failures', () => {
  test('D-20 a full storage is reported and does not break the editor (guard)', async ({ page, context }) => {
    await seed(context);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/app/editor.html?template=dfd');
    await expect(page.locator('.canvas__remote svg')).toHaveCount(1);
    await page.evaluate(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException('full', 'QuotaExceededError');
      };
    });
    await setCode(page, 'diagram dfd "Q"\nentity A\nprocess 1 "P"\nflow A -> 1 "x"');
    await page.keyboard.press('Control+s');
    await expect(page.locator('.editor-status__saved')).toContainText(/переполнено|full/i);
    expect(errors).toEqual([]);
  });

  test('D-21 storage that throws on access leaves every page usable (guard)', async ({ page, context }) => {
    await context.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('denied', 'SecurityError');
        },
      });
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    for (const path of [
      '/app/editor.html?template=bpmn',
      '/app/dashboard.html',
      '/',
      '/app/decision.html',
      '/app/login.html',
      '/app/board.html',
      '/app/settings.html',
      '/app/docs.html',
      '/app/expert.html',
    ]) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      expect((await page.locator('body').innerText()).length, path).toBeGreaterThan(50);
    }
    await page.goto('/app/editor.html?template=bpmn');
    await expect(page.locator('.canvas__remote svg')).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test('D-22 damaged values in storage are ignored (guard)', async ({ page, context }) => {
    await seed(context);
    await context.addInitScript(() => {
      for (const key of ['projects', 'editor-source', 'settings', 'theme', 'fonts', 'lang']) localStorage.setItem(`dslkit.${key}`, '{not json');
      localStorage.setItem('dslkit.accounts', '{"a":1}');
      localStorage.setItem('dslkit.session', '"x"');
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    for (const path of ['/app/editor.html?template=bpmn', '/app/editor.html', '/app/dashboard.html', '/app/settings.html', '/app/board.html']) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
    }
    await page.goto('/app/editor.html?template=bpmn');
    await expect(page.locator('.canvas__remote svg')).toHaveCount(1);
    expect(errors).toEqual([]);
  });
});

test('D-30 two tabs saving different diagrams lose neither (guard)', async ({ page, context }) => {
  await seed(context);
  await page.goto('/app/editor.html');
  await expect(page.locator('.code__input')).not.toHaveValue('');
  const other = await context.newPage();
  await other.goto('/app/editor.html');
  await expect(other.locator('.code__input')).not.toHaveValue('');
  await page.locator('.code__input').fill('diagram dfd "FromA"\nentity A');
  await page.keyboard.press('Control+s');
  await page.waitForTimeout(600);
  await other.locator('.code__input').fill('diagram dfd "FromB"\nentity B');
  await other.keyboard.press('Control+s');
  await other.waitForTimeout(600);
  const titles = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith('dslkit.projects.'));
    return JSON.parse(localStorage.getItem(key)).map((p) => p.title);
  });
  expect(titles).toEqual(expect.arrayContaining(['FromA', 'FromB']));
});

test.describe('Unicode and odd characters in titles and labels', () => {
  const TITLES = [
    '😀 кот 👨‍👩‍👧',
    '<img src=x onerror=alert(1)>',
    'a\u202Eb',
    'שלום عربى',
    'A\u0301\u0308',
    '../../x:y*?"',
    'CON',
    'R&D &amp; &#x41;',
    ']]>--><!--',
  ];
  for (const [index, title] of TITLES.entries()) {
    test(`D-40.${index} the title ${JSON.stringify(title)} is drawn as text and exported as valid SVG (guard)`, async ({ page, context }) => {
      await seed(context);
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto('/app/editor.html?template=dfd');
      await expect(page.locator('.canvas__remote svg')).toHaveCount(1);
      await setCode(page, `diagram dfd "${title}"\nentity A\nprocess 1 "${title}"\nflow A -> 1 "${title}"\nflow 1 -> A "${title}"`);
      await expect(page.locator('.canvas__remote svg')).toHaveCount(1);
      expect(await page.locator('.canvas__remote img, .canvas__remote script').count()).toBe(0);
      await page.locator('.editor-export__summary:visible').first().click();
      const [download] = await Promise.all([page.waitForEvent('download'), page.locator('[data-export="svg"]:visible').first().click()]);
      const text = readFileSync(await download.path()).toString('utf8');
      expect(download.suggestedFilename()).toMatch(/^[\p{L}\p{M}\p{N}-]+\.svg$/u);
      const wellFormed = await page.evaluate((t) => !new DOMParser().parseFromString(t, 'image/svg+xml').querySelector('parsererror'), text);
      expect(wellFormed).toBe(true);
      expect(errors).toEqual([]);
    });
  }
});

// D-05. A control character in a label (form feed, vertical tab or U+0001 come with text pasted from PDF and Word) is copied into the aria-label and the
// description of the drawing, and from there into the exported SVG. XML 1.0 forbids these characters, so the file is not well-formed: a browser, Inkscape or
// any XML parser refuses it ("Invalid character" in the first such attribute). The canvas itself and the PNG are fine.
test.fail('D-05 a control character in a label does not make the exported SVG invalid XML', async ({ page, context }) => {
  await seed(context);
  await page.goto('/app/editor.html?template=dfd');
  await expect(page.locator('.canvas__remote svg')).toHaveCount(1);
  const title = 'a\u000bb\u0001c';
  await setCode(page, `diagram dfd "${title}"\nentity A\nprocess 1 "${title}"\nflow A -> 1 "${title}"\nflow 1 -> A "${title}"`);
  await expect(page.locator('.canvas__remote svg')).toHaveCount(1);
  await page.locator('.editor-export__summary:visible').first().click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('[data-export="svg"]:visible').first().click()]);
  const text = readFileSync(await download.path()).toString('utf8');
  const wellFormed = await page.evaluate((t) => !new DOMParser().parseFromString(t, 'image/svg+xml').querySelector('parsererror'), text);
  expect(wellFormed, 'the exported SVG is well-formed XML').toBe(true);
});

test.describe('keyboard', () => {
  test('D-50 every stop of Tab on the editor has a name, is on the screen and shows focus (guard)', async ({ page, context }) => {
    await seed(context);
    await page.goto('/app/editor.html?template=bpmn');
    await expect(page.locator('.canvas__remote svg')).toHaveCount(1);
    await page.waitForLoadState('networkidle');
    const bad = [];
    for (let step = 0; step < 80; step += 1) {
      await page.keyboard.press('Tab');
      const stop = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return null;
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        const name = (el.getAttribute('aria-label') || el.textContent || el.title || el.value || '').trim();
        return {
          tag: el.tagName.toLowerCase(),
          cls: String(el.className).slice(0, 40),
          name,
          shown: r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth,
          ring: !(cs.outlineStyle === 'none' && cs.boxShadow === 'none'),
        };
      });
      if (stop && (!stop.name || !stop.shown || !stop.ring)) bad.push(stop);
    }
    expect(bad).toEqual([]);
  });

  test('D-51 Escape closes the export menu (guard)', async ({ page, context }) => {
    await seed(context);
    await page.goto('/app/editor.html?template=bpmn');
    await expect(page.locator('.canvas__remote svg')).toHaveCount(1);
    const summary = page.locator('.editor-export__summary:visible').first();
    await summary.click();
    expect(await summary.evaluate((s) => s.closest('details').open)).toBe(true);
    await page.keyboard.press('Escape');
    expect(await summary.evaluate((s) => s.closest('details').open)).toBe(false);
  });
});
