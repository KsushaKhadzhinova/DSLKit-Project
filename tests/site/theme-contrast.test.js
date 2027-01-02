import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { contrast } from '../../site/js/utils/contrast.js';

const css = readFileSync(new URL('../../site/css/variables.css', import.meta.url), 'utf8');
const block = (start) => {
  const from = css.indexOf(start);
  return css.slice(from, css.indexOf('}', from));
};
const tokens = (text) => Object.fromEntries([...text.matchAll(/(--color-[a-z-]+):\s*(#[0-9a-f]{6})\s*;/g)].map((m) => [m[1], m[2]]));

const light = tokens(block(':root {'));
const dark = { ...light, ...tokens(block(":root[data-theme='dark']")) };

// [foreground, background, minimum ratio]: 4.5 for text, 3 for borders and focus (WCAG 1.4.3, 1.4.11).
const PAIRS = [
  ['--color-text', '--color-background', 4.5],
  ['--color-text', '--color-surface', 4.5],
  ['--color-text-light', '--color-background', 4.5],
  ['--color-text-light', '--color-surface', 4.5],
  ['--color-muted', '--color-background', 4.5],
  ['--color-muted', '--color-surface', 4.5],
  ['--color-primary-text', '--color-surface', 4.5],
  ['--color-primary-text', '--color-background', 4.5],
  ['--color-link', '--color-surface', 4.5],
  ['--color-link', '--color-background', 4.5],
  ['--color-accent-text', '--color-surface', 4.5],
  ['--color-error', '--color-surface', 4.5],
  ['--color-error', '--color-background', 4.5],
  ['--color-diff-add', '--color-surface', 4.5],
  ['--color-warning', '--color-surface', 4.5],
  ['--color-code-text', '--color-code-background', 4.5],
  ['--color-on-primary', '--color-primary', 4.5],
  ['--color-board-sticky-text', '--color-board-sticky', 4.5],
  ['--color-border-strong', '--color-surface', 3],
  ['--color-border-strong', '--color-background', 3],
  ['--color-primary', '--color-surface', 3],
  ['--color-primary', '--color-background', 3],
];

for (const [name, theme] of [
  ['light', light],
  ['dark', dark],
]) {
  test(`${name} theme: every text/background pair meets WCAG AA`, () => {
    const failed = [];
    for (const [fg, bg, min] of PAIRS) {
      assert.ok(theme[fg] && theme[bg], `${fg} or ${bg} is missing in the ${name} theme`);
      const ratio = contrast(theme[fg], theme[bg]);
      if (ratio < min) failed.push(`${fg} on ${bg}: ${ratio.toFixed(2)} < ${min}`);
    }
    assert.deepEqual(failed, []);
  });
}

test('the contrast helper matches the WCAG reference values', () => {
  assert.equal(Math.round(contrast('#000000', '#ffffff')), 21);
  assert.equal(contrast('#777777', '#777777'), 1);
});

const read = (file) => readFileSync(new URL(`../../site/css/${file}`, import.meta.url), 'utf8');

test('focus is not hidden: the sticky header scroll padding covers the header', () => {
  const base = read('base.css');
  assert.match(base, /scroll-padding-top:\s*calc\(var\(--header-height\)\s*\+\s*var\(--space-3\)\)/);
  const adaptive = read('adaptive.css');
  const padding = /html:has\(\.page\)\s*\{\s*scroll-padding-top:\s*([\d.]+)rem/.exec(adaptive);
  const header = /\.page\s*\{\s*--header-height:\s*([\d.]+)rem/.exec(adaptive);
  assert.ok(padding && header);
  assert.ok(Number(padding[1]) > Number(header[1]), 'scroll padding must exceed the header height');
});

test('focus is not hidden: the sticky header stays on top and the skip link, dialogs sit above panels', () => {
  const header = read('header.css');
  assert.match(header, /\.header\s*\{[^}]*position:\s*sticky;[^}]*top:\s*0;[^}]*z-index:\s*100;/);
  const zOf = (file, selector) => {
    const rule = new RegExp(`\\n${selector.replace('.', '\\.')}\\s*\\{[^}]*?z-index:\\s*(\\d+)`).exec(read(file));
    assert.ok(rule, `${selector} has no z-index`);
    return Number(rule[1]);
  };
  // the skip link is the first focus stop and must sit above the header; dialogs above the docked editor panels
  assert.ok(zOf('base.css', '.skip-link') > 100);
  assert.ok(zOf('editor.css', '.dialog') > zOf('editor.css', '.editor-bottom-nav'));
  assert.ok(zOf('editor.css', '.dialog') > zOf('editor.css', '.editor-tools'));
});
