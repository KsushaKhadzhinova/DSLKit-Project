import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css = (name) => readFileSync(`site/css/${name}.css`, 'utf8');
const rule = (source, selector) => {
  const start = source.indexOf(`${selector} {`);
  assert.notEqual(start, -1, `${selector} is missing`);
  return source.slice(start, source.indexOf('}', start));
};

test('the link type select in the editor menu keeps a target of at least 44 px', () => {
  const navigation = css('navigation');
  const link = rule(navigation, '.editor-menu__panel .palette__link');
  assert.match(link, /min-inline-size: max\(var\(--target-size-small\), 44px\)/);
  assert.match(rule(navigation, '.editor-menu__panel .palette__connect'), /flex-wrap: wrap/);
});

test('the search field keeps room beside its button for a 24 px target', () => {
  const phone = css('phone');
  assert.match(phone, /__search \{\s+min-inline-size: calc\(var\(--target-size-small\) \+ var\(--space-5\)\);/);
});

test('the problems panel scrolls inside itself on a narrow screen', () => {
  const editor = css('editor');
  const block = editor.slice(editor.indexOf('/* Narrow screen with enlarged text'));
  assert.match(block, /@media \(not \(min-width: 576px\)\)/);
  assert.match(block, /\.problems \{\s+overflow-x: auto;/);
});
