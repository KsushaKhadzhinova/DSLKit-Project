// Every starter template is drawn without text over text, text over a symbol of another node, symbols over symbols, lines through foreign symbols or arrows laid on top of each other.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TEMPLATES, TEMPLATES_RU, parseDiagram, renderNotation } from '../../site/js/notations/index.js';
import { defects } from './layout-check.js';

for (const [language, table] of [
  ['en', TEMPLATES],
  ['ru', TEMPLATES_RU],
]) {
  for (const key of Object.keys(table)) {
    test(`template ${key} (${language}) has no overlapping texts, symbols or lines`, () => {
      const model = parseDiagram(table[key]);
      assert.deepEqual(defects(renderNotation(model)), []);
    });
  }
}

test('a classifier that holds parts is drawn as an outline round them, not as a block', () => {
  const svg = renderNotation(parseDiagram(TEMPLATES['uml-composite']));
  assert.match(svg, /class="notation__frame" data-id="car"/);
  assert.doesNotMatch(svg, /data-id="car" data-cx/);
});

test('a classifier without parts stays a block', () => {
  const svg = renderNotation(parseDiagram('diagram uml composite "X"\nclassifier a "A"\npart p "P"'));
  assert.doesNotMatch(svg, /notation__frame/);
  assert.match(svg, /data-id="a"/);
});

test('the outline of a classifier takes its colour', () => {
  const svg = renderNotation(parseDiagram('diagram uml composite "X"\nclassifier a "A" color=#336699\npart p "P" in=a'));
  assert.match(svg, /fill="#336699" fill-opacity="0.25"/);
});
