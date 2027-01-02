import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NOTATION_KEYS, TEMPLATES, TEMPLATES_RU, parseDiagram, renderNotation } from '../../site/js/notations/index.js';
import { renderLocal } from '../../site/js/engines/local-engine.js';
import { describe, languageOf, withAccessibility } from '../../site/js/notations/svg-a11y.js';

const ids = (svg) => [...svg.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]);

for (const key of NOTATION_KEYS) {
  for (const [name, source, lang] of [
    ['en', TEMPLATES[key], 'en'],
    ['ru', TEMPLATES_RU[key], 'ru'],
  ]) {
    test(`SVG accessibility: ${key} (${name}) has role, title, desc, lang and unique ids`, () => {
      const svg = renderNotation(parseDiagram(source), lang);
      const root = /^<svg[^>]*>/.exec(svg)[0];
      assert.match(root, /role="img"/);
      assert.match(root, new RegExp(`lang="${lang}"`));
      const labelled = /aria-labelledby="(\S+) (\S+)"/.exec(root);
      assert.ok(labelled);
      assert.match(svg, new RegExp(`<title id="${labelled[1]}">[^<]+</title><desc id="${labelled[2]}">[^<]+</desc>`));
      const all = ids(svg);
      assert.equal(new Set(all).size, all.length, 'ids are unique');
    });
  }
}

test('the description counts blocks and links, in both languages', () => {
  const svg = renderNotation(parseDiagram(TEMPLATES.bpmn), 'en');
  assert.match(svg, /<desc [^>]*>[^<]+: [1-9]\d* blocks, [1-9]\d* links<\/desc>/);
  assert.equal(describe('Схема', 1, 2, 'ru').text, 'Схема: 1 блок, 2 связи');
  assert.equal(describe('', 5, 1, 'en').text, 'Diagram: 5 blocks, 1 link');
  assert.equal(describe('', 0, 0, 'ru').name, 'Диаграмма');
});

test('the language follows the title unless it is named', () => {
  assert.equal(languageOf('Заказ'), 'ru');
  assert.equal(languageOf('Order'), 'en');
  assert.equal(languageOf('Order', 'ru'), 'ru');
  assert.equal(languageOf('Order', 'xx'), 'ru');
  assert.equal(languageOf(undefined), 'en');
});

test('a drawing that is already labelled is left as it is, and the ids differ between drawings', () => {
  const one = withAccessibility('<svg><g class="notation__node"></g></svg>', 'A');
  assert.equal(withAccessibility(one, 'A'), one);
  const two = withAccessibility('<svg><g class="notation__node"></g><g class="notation__node"></g></svg>', 'A');
  assert.notEqual(/svg-title-(\w+)/.exec(one)[1], /svg-title-(\w+)/.exec(two)[1]);
});

test('the legacy IDEF0 drawing has the same markup', () => {
  const svg = renderLocal({ title: 'Legacy', boxes: [{ id: 'A1', name: 'One', ports: { input: [], control: [], output: [], mechanism: [] } }], arrows: [] });
  assert.match(svg, /role="img"/);
  assert.match(svg, /<desc [^>]*>Legacy: 1 block, 0 links<\/desc>/);
});

test('an escaped title cannot break the markup', () => {
  assert.match(withAccessibility('<svg></svg>', '<b>&'), /<title [^>]*>&lt;b&gt;&amp;<\/title>/);
});
