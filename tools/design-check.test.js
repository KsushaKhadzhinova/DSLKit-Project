import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  EXCEPTIONS,
  checkAll,
  checkContrast,
  checkFamilies,
  checkSheet,
  checkTokens,
  checkUndefined,
  declarations,
  formatReport,
  stripComments,
  themeTokens,
  toPixels,
} from './design-check.js';

const dir = new URL('../site/css/', import.meta.url);
const sheets = Object.fromEntries(readdirSync(dir).map((name) => [name, readFileSync(new URL(name, dir), 'utf8')]));

test('the style sheets of the site have no deviations from the design rules', () => {
  const found = checkAll(sheets);
  assert.deepEqual(found, [], formatReport(found));
});

test('every documented exception is still needed', () => {
  for (const entry of EXCEPTIONS) {
    assert.ok(entry.reason.length > 10);
    const without = EXCEPTIONS.filter((other) => other !== entry);
    assert.ok(checkSheet(entry.file, sheets[entry.file], without).length > 0, `${entry.file} ${entry.property}`);
  }
});

test('comments are blanked and declarations are read with their line', () => {
  assert.equal(stripComments('a /* x\ny */ b'), 'a     \n     b');
  assert.deepEqual(declarations('a {\n  color: red;\n  --x: 1;\n  /* gap: 3px; */\n}'), [{ line: 2, property: 'color', value: 'red' }]);
});

test('toPixels reads px and rem only', () => {
  assert.equal(toPixels('13px'), 13);
  assert.equal(toPixels('0.8125rem'), 13);
  assert.equal(toPixels('1em'), null);
  assert.equal(toPixels('calc(1rem)'), null);
});

const sheet = (body, file = 'a.css') => checkSheet(file, `.x {\n${body}\n}`, []).map(({ rule }) => rule);

test('raw colours are found on any line', () => {
  assert.deepEqual(sheet('  color: #fff;'), ['colour']);
  assert.deepEqual(sheet('  background: linear-gradient(red,\n rgb(1 2 3 / 0.5));'), ['colour']);
  assert.deepEqual(sheet('  color: var(--color-text);'), []);
  assert.deepEqual(checkSheet('variables.css', ':root {\n  --a: #fff;\n}'), []);
});

test('font sizes, weights and line heights follow the scales', () => {
  assert.deepEqual(sheet('  font-size: 0.875rem;'), []);
  assert.deepEqual(sheet('  font-size: 15px;'), ['font-size']);
  assert.deepEqual(sheet('  font-size: var(--step-1);'), []);
  assert.deepEqual(sheet('  font-weight: 500;'), ['font-weight']);
  assert.deepEqual(sheet('  font-weight: 600;'), []);
  assert.deepEqual(sheet('  font-weight: bold;'), []);
  assert.deepEqual(sheet('  line-height: 1.4;'), ['line-height']);
  assert.deepEqual(sheet('  line-height: 1.272;'), []);
  assert.deepEqual(sheet('  line-height: var(--line-body);'), []);
});

test('font families come from the tokens, the faces are in fonts.css', () => {
  assert.deepEqual(sheet('  font-family: Arial;'), ['font-family']);
  assert.deepEqual(sheet('  font-family: inherit;'), []);
  assert.deepEqual(sheet('  font-family: var(--font-mono);'), []);
  assert.deepEqual(checkSheet('fonts.css', "@font-face {\n  font-family: 'Inter';\n}"), []);
  assert.deepEqual(checkFamilies("a { font-family: 'Inter'; } b { font-family: 'Inter Fallback'; }"), []);
  assert.deepEqual(
    checkFamilies("a { font-family: 'Kubik Sans'; }").map(({ rule }) => rule),
    ['font-family'],
  );
});

test('spacing and radii sit on the scales, hairlines and tokens are fine', () => {
  assert.deepEqual(sheet('  padding: 0.5rem 20px;'), []);
  assert.deepEqual(sheet('  padding: 6px var(--space-2);'), ['spacing']);
  assert.deepEqual(sheet('  margin: auto 2px calc(var(--x) * 3);'), []);
  assert.deepEqual(sheet('  gap: 10px;'), ['spacing']);
  assert.deepEqual(sheet('  border-radius: 5px;'), []);
  assert.deepEqual(sheet('  border-radius: 6px;'), ['radius']);
  assert.deepEqual(sheet('  border-radius: 50%;'), []);
  assert.deepEqual(checkSheet('variables.css', ':root {\n  --radius-small: 6px;\n}'), []);
});

test('an exception silences its property in its file only', () => {
  const css = '.x {\n  font-size: 11px;\n}';
  assert.equal(checkSheet('phone.css', css).length, 0);
  assert.equal(checkSheet('other.css', css).length, 1);
});

const TOKENS = `:root {
  --step--1: 0.8125rem; --step-0: 1rem; --step-1: 1.25rem; --step-2: 1.625rem; --step-3: 2.0625rem; --step-4: 2.625rem;
  --space-1: 4px; --space-2: 8px; --space-3: 12px; --space-4: 20px; --space-5: 32px; --space-6: 52px;
  --radius-small: 5px; --radius-medium: 8px; --radius-large: 13px;
  --control-height-mouse: 34px; --control-height-touch: 44px; --control-height-large: 55px;
  --line-body: 1.618; --line-heading: 1.272; --columns-golden: 1fr 1.618fr; --text-small: 0.875rem;
}
@media (min-width: 576px) {
  :root {
    --step-3: 9rem;
  }
}`;

test('the tokens are checked against the scales and only the first block counts', () => {
  assert.deepEqual(checkTokens(TOKENS), []);
  const bad = TOKENS.replace('--step-2: 1.625rem', '--step-2: 2rem')
    .replace('--line-body: 1.618', '--line-body: 1.5')
    .replace('--line-heading: 1.272', '--line-heading: 1.2')
    .replace('1fr 1.618fr', '1fr 2fr')
    .replace('--text-small: 0.875rem', '--text-small: 12px');
  assert.deepEqual(
    checkTokens(bad).map(({ rule }) => rule),
    ['type', 'line-height', 'line-height', 'columns', 'type'],
  );
  assert.equal(checkTokens('a {}').length > 0, true);
});

const THEMES = `:root {
  --color-text: #000000; --color-background: #ffffff;
}
:root:has(.theme__input:checked) {
  --color-text: #777777;
}`;

test('both themes are read and a pair below its ratio is reported with the theme', () => {
  const { light, dark } = themeTokens(THEMES);
  assert.equal(light['--color-text'], '#000000');
  assert.equal(dark['--color-text'], '#777777');
  assert.equal(dark['--color-background'], '#ffffff');
  assert.deepEqual(themeTokens(':root {\n  --a: 1;\n}').dark, { '--a': '1' });
  assert.deepEqual(checkContrast(sheets['variables.css']), []);
  const found = checkContrast(sheets['variables.css'].replace('--color-muted: #566074;', '--color-muted: #aaaaaa;'));
  assert.ok(found.some(({ text }) => text.startsWith('light: --color-muted on --color-background is 2.')));
});

test('the report lists the deviations or says there are none', () => {
  assert.equal(formatReport([]), 'Design check: no deviations.');
  assert.equal(formatReport([{ file: 'a.css', line: 3, rule: 'colour', text: 'x' }]), 'Design check: 1 deviation(s).\n  a.css:3 [colour] x');
});

test('a worse accent, warning or strong-border colour is caught on the tinted backgrounds', () => {
  const css = sheets['variables.css'];
  for (const [token, bad] of [
    ['--color-accent-text: #13763a', '--color-accent-text: #15803d'],
    ['--color-diff-add: #177232', '--color-diff-add: #1a7f37'],
    ['--color-warning: #a64b08', '--color-warning: #b45309'],
    ['--color-border-strong: #7f849c', '--color-border-strong: #6c7086'],
  ]) {
    assert.ok(css.includes(token), token);
    assert.ok(checkContrast(css.replace(token, bad)).length > 0, bad);
  }
});

test('the system contrast, forced colours and reduced motion preferences are all handled', () => {
  assert.match(sheets['variables.css'], /@media \(prefers-contrast: more\)[\s\S]*--color-border: var\(--color-border-strong\)/);
  assert.match(
    sheets['base.css'],
    /@media \(prefers-reduced-motion: reduce\)[\s\S]*animation-duration: 0\.01ms !important[\s\S]*transition-duration: 0\.01ms !important/,
  );
  assert.match(sheets['components.css'], /@media \(forced-colors: active\)/);
  assert.match(sheets['orientation.css'], /@media \(forced-colors: active\)/);
});

test('a var() without a fallback must be defined in some sheet, script-set tokens excepted', () => {
  const sheets = {
    'a.css':
      ':root {\n  --known: 1px;\n}\n.x {\n  border-radius: var(--radius-md);\n  margin: var(--known);\n  width: var(--canvas-zoom);\n  /* var(--commented) */\n}',
    'b.css': '.y {\n  gap: var(--known);\n}',
  };
  assert.deepEqual(checkUndefined(sheets), [{ file: 'a.css', line: 5, rule: 'token', text: '--radius-md is not defined' }]);
  assert.deepEqual(checkUndefined({ 'c.css': '.z {\n  color: var(--known, red);\n}\n:root {\n  --known: 1;\n}' }), []);
});
