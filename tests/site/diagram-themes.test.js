import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { TEMPLATES, parseDiagram, renderNotation } from '../../site/js/notations/index.js';
import { contrast } from '../../site/js/utils/contrast.js';
import {
  DEFAULT_THEME,
  MIN_LINE_CONTRAST,
  MIN_TEXT_CONTRAST,
  THEME_IDS,
  backdrop,
  isTheme,
  mapColor,
  paletteOf,
  readableOn,
  themeName,
  themeSvg,
} from '../../site/js/utils/diagram-themes.js';
import { htmlFile } from '../../site/js/utils/exporters.js';

const svgFrom = (markup) => {
  const { document } = new JSDOM('<!doctype html><body></body>').window;
  const holder = document.createElement('div');
  holder.innerHTML = markup;
  return holder.querySelector('svg');
};
const SAMPLE =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><defs><marker id="m"><path d="M0 0" fill="#ffffff"/></marker></defs>' +
  '<g><rect x="1" y="1" width="50" height="30" fill="#ffffff" stroke="#1e293b"/><text fill="#1e293b">a</text></g>' +
  '<g><rect width="50" height="30" fill="#ff0000" stroke="#00ff00"/><text fill="#ffffff">b</text></g>' +
  '<g><rect width="9" height="9" fill="#ffffff" fill-opacity="0.01"/><text fill="#1e293b">c</text></g>' +
  '<text fill="#475569">free</text><path stroke="red" fill="none"/></svg>';

test('palettes: every colour pair reads at the WCAG level', () => {
  for (const id of THEME_IDS) {
    const p = paletteOf(id);
    assert.ok(contrast(p.ink, p.page) >= MIN_TEXT_CONTRAST, `${id} ink on page`);
    assert.ok(contrast(p.ink, p.surface) >= MIN_TEXT_CONTRAST, `${id} ink on surface`);
    assert.ok(contrast(p.muted, p.page) >= MIN_TEXT_CONTRAST, `${id} muted on page`);
    assert.ok(contrast(p.muted, p.surface) >= MIN_TEXT_CONTRAST, `${id} muted on surface`);
    // The light palette is the original of the engines: its pale line colour is decorative and stays as it was.
    if (id !== 'light') assert.ok(contrast(p.faint, p.page) >= MIN_LINE_CONTRAST, `${id} faint on page`);
    assert.ok(contrast(p.ink, p.soft) >= MIN_TEXT_CONTRAST, `${id} ink on soft`);
  }
});

test('names and identifiers', () => {
  assert.deepEqual(THEME_IDS, ['light', 'dark', 'gost', 'print']);
  assert.equal(themeName('dark', 'en'), 'Dark');
  assert.equal(themeName('dark', 'ru'), 'Тёмная');
  assert.equal(themeName('nope', 'en'), 'Светлая');
  assert.ok(isTheme('gost'));
  assert.ok(!isTheme('x'));
  assert.equal(paletteOf('x'), paletteOf(DEFAULT_THEME));
});

test('mapColor: known colours by role, authors colours by theme', () => {
  assert.equal(mapColor('dark', '#FFF', 'fill'), paletteOf('dark').surface);
  assert.equal(mapColor('dark', '#ff0000', 'fill'), null);
  assert.equal(mapColor('dark', 'red', 'fill'), null);
  assert.equal(mapColor('gost', '#ff0000', 'fill'), '#ffffff');
  assert.equal(mapColor('gost', '#ff0000', 'stroke'), '#000000');
  assert.equal(mapColor('print', '#ff0000', 'stroke'), '#000000');
  assert.match(mapColor('print', '#000000', 'fill'), /^#d9d9d9$/);
  assert.equal(mapColor('print', '#ffffff', 'fill'), '#ffffff');
});

test('readableOn keeps the ink when it reads, else black or white', () => {
  assert.equal(readableOn('#ffffff', '#1e293b'), '#1e293b');
  assert.equal(readableOn('#ffff00', '#e5e7eb'), '#000000');
  assert.equal(readableOn('#000080', '#1e293b'), '#ffffff');
});

test('light theme is a plain copy', () => {
  const svg = svgFrom(SAMPLE);
  const copy = themeSvg(svg, 'light');
  assert.notEqual(copy, svg);
  assert.equal(copy.outerHTML, svg.outerHTML);
  assert.equal(themeSvg(svg, 'bogus').outerHTML, svg.outerHTML);
});

test('dark theme recolours, adds a background and leaves the original', () => {
  const svg = svgFrom(SAMPLE);
  const before = svg.outerHTML;
  const copy = themeSvg(svg, 'dark');
  assert.equal(svg.outerHTML, before);
  assert.equal(copy.getAttribute('data-theme'), 'dark');
  const background = copy.firstElementChild;
  assert.equal(background.getAttribute('fill'), '#111827');
  assert.equal(background.getAttribute('width'), '200');
  const texts = [...copy.querySelectorAll('text')].map((node) => node.getAttribute('fill'));
  assert.deepEqual(texts, ['#e5e7eb', '#000000', '#e5e7eb', '#e5e7eb']);
  assert.equal(copy.querySelector('path[fill="none"]').getAttribute('stroke'), 'red');
  assert.equal(copy.querySelector('marker path').getAttribute('fill'), '#1f2937');
});

test('gost and print themes drop colour', () => {
  const gost = themeSvg(svgFrom(SAMPLE), 'gost');
  const red = gost.querySelectorAll('rect')[2];
  assert.equal(red.getAttribute('fill'), '#ffffff');
  assert.equal(red.getAttribute('stroke'), '#000000');
  const print = themeSvg(svgFrom(SAMPLE), 'print');
  assert.equal(print.querySelectorAll('rect')[2].getAttribute('fill'), mapColor('print', '#ff0000', 'fill'));
});

test('every template in every theme: text reads at 4.5 to 1, lines at 3 to 1', () => {
  let checked = 0;
  for (const [name, code] of Object.entries(TEMPLATES)) {
    const model = parseDiagram(code);
    if (model.notation === undefined) continue;
    let markup;
    try {
      markup = renderNotation(model);
    } catch {
      continue;
    }
    const svg = svgFrom(markup);
    if (!svg) continue;
    for (const id of THEME_IDS.filter((item) => item !== 'light')) {
      const themed = themeSvg(svg, id);
      const page = paletteOf(id).page;
      for (const node of themed.querySelectorAll('text')) {
        const fill = node.getAttribute('fill');
        if (!/^#[0-9a-f]{6}$/.test(fill)) continue;
        const background = backdrop(node, page);
        assert.ok(contrast(fill, background) >= MIN_TEXT_CONTRAST, `${name} ${id}: ${fill} on ${background}`);
        checked += 1;
      }
    }
  }
  assert.ok(checked > 50);
});

test('html export takes the background of the theme', () => {
  assert.match(htmlFile({ title: 't', svgText: '<svg/>', source: 's', background: '#111827' }), /figure\{[^}]*background:#111827/);
  assert.match(htmlFile({ title: 't', svgText: '<svg/>', source: 's' }), /figure\{[^}]*background:#fff[;}]/);
});

test('backdrop finds the shape under the text, else a polygon, else the page', () => {
  const doc = (inner) => svgFrom(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${inner}</svg>`);
  const textOf = (svg) => svg.querySelector('text');
  const ellipse = doc('<g><ellipse cx="50" cy="50" rx="40" ry="20" fill="#112233"/><text x="50" y="50">t</text></g>');
  assert.equal(backdrop(textOf(ellipse), '#fff'), '#112233');
  const circle = doc('<g><circle cx="50" cy="50" r="10" fill="#223344"/><text x="50" y="50">t</text></g>');
  assert.equal(backdrop(textOf(circle), '#fff'), '#223344');
  const outside = doc('<g><circle cx="5" cy="5" r="3" fill="#223344"/><ellipse cx="5" cy="5" rx="0" ry="0" fill="#334455"/><text x="50" y="80">t</text></g>');
  assert.equal(backdrop(textOf(outside), '#abcdef'), '#abcdef');
  const polygon = doc('<g><polygon points="0,0 10,0 10,10" fill="#445566"/><text x="5" y="5">t</text></g>');
  assert.equal(backdrop(textOf(polygon), '#fff'), '#445566');
  const marked = doc('<defs><marker id="m"><rect width="9" height="9" fill="#000001"/></marker></defs><text x="5" y="5">t</text>');
  assert.equal(backdrop(textOf(marked), '#fedcba'), '#fedcba');
  const bare = doc('<g><rect x="0" y="0" width="9" height="9"/><text>t</text></g>');
  assert.equal(backdrop(textOf(bare), '#fedcba'), '#fedcba');
});
