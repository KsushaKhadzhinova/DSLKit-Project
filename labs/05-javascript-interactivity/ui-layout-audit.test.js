import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';

const doc = (name) => new JSDOM(readFileSync(`site/${name}`, 'utf8')).window.document;
const css = (name) => readFileSync(`site/css/${name}`, 'utf8');

const channel = (value) => {
  const v = value / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const token = (block, name) => new RegExp(`${name}:\\s*(#[0-9a-f]{6})`, 'i').exec(block)[1];

test('Decisions has a visible title and does not repeat the block "what to choose" of Expert', () => {
  for (const name of ['app/decision.html', 'en/app/decision.html']) {
    const d = doc(name);
    const h1 = d.querySelector('main h1');
    assert.ok(!h1.classList.contains('visually-hidden'), name);
    assert.equal(d.querySelectorAll('.which').length, 0, name);
    assert.equal(d.querySelector('.decision__intro a').getAttribute('href'), 'expert.html#which', name);
    assert.ok(d.querySelector('.decision__setup'), name);
  }
  for (const name of ['app/expert.html', 'en/app/expert.html']) {
    const which = doc(name).querySelectorAll('.which');
    assert.equal(which.length, 1, name);
    assert.equal(which[0].tagName, 'DETAILS', name);
    assert.equal(which[0].id, 'which', name);
    assert.ok(!which[0].hasAttribute('open'), name);
  }
});

test('the main blue button keeps 4.5:1 on hover in both themes, and no step is under 14 px', () => {
  const vars = css('variables.css');
  const dark = vars.slice(vars.indexOf("[data-theme='dark']"));
  assert.ok(contrast(token(vars, '--color-primary-hover'), token(vars, '--color-on-primary')) >= 4.5);
  assert.ok(contrast(token(dark, '--color-primary-hover'), token(dark, '--color-on-primary')) >= 4.5);
  assert.match(css('components.css'), /\.button--primary:hover,\s*\.button--run:hover \{\s*background: var\(--color-primary-hover\);\s*\}/);
  assert.match(vars, /--text-label: var\(--text-small\);/);
  assert.doesNotMatch(css('app.css') + css('editor.css'), /font-size: var\(--step--1\)/);
});

test('the application menu scrolls with a visible edge and the medium header is compact', () => {
  const nav = css('navigation.css');
  assert.match(nav, /not \(min-width: 1024px\)\) \{\s*\.app-page:not\(\.app-page--editor\) \.app-nav \{\s*scrollbar-width: thin;/);
  assert.match(nav, /\.app-nav__list \{\s*flex-wrap: nowrap;/);
  assert.match(nav, /\(orientation: landscape\) and \(max-height: 500px\) \{\s*\.app-page--editor \{\s*--control-height: 2\.25rem;/);
});

test('the documentation keeps a word of a kind button in one line and tells the current article from the hovered one', () => {
  const nav = css('navigation.css');
  assert.match(nav, /\.docs__kinds \.button \{[^}]*white-space: nowrap;/);
  assert.match(nav, /\.docs__link\[aria-current='true'\] \{[^}]*font-weight: 600;[^}]*box-shadow: inset/);
  assert.match(nav, /\.docs__link:hover \{\s*color: var\(--color-text\);/);
});
