import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { parseDiagram } from '../../site/js/notations/index.js';
import { compareModels, compareResults, compareValue } from '../../site/js/simulation/compare.js';
import { renderCompare } from '../../site/js/components/simulation-compare-view.js';

const NL = String.fromCharCode(10);
const code = (a, b, extra = '') =>
  [
    'diagram bpmn "x"',
    'start s',
    `task a duration=${a} cost=2 resource=r${extra}`,
    `task b duration=${b} cost=1`,
    'end e',
    'flow s -> a',
    'flow a -> b',
    'flow b -> e',
  ].join(NL);
const doc = () => new JSDOM('<body></body>').window.document;

test('compareValue: difference and percent, null percent for a zero base', () => {
  assert.deepEqual(compareValue('x', 4, 3), { key: 'x', before: 4, after: 3, delta: -1, percent: -25 });
  assert.deepEqual(compareValue('x', 3, 4), { key: 'x', before: 3, after: 4, delta: 1, percent: 33.33 });
  assert.equal(compareValue('x', 0, 5).percent, null);
  assert.equal(compareValue('x', 0, 0).delta, 0);
});

test('compareModels: a faster task shortens the cycle and shows in percent', () => {
  const diff = compareModels(parseDiagram(code(4, 4)), parseDiagram(code(2, 4)));
  const cycle = diff.totals.find((row) => row.key === 'cycleTime');
  assert.deepEqual([cycle.before, cycle.after, cycle.delta, cycle.percent], [8, 6, -2, -25]);
  const load = diff.resources[0];
  assert.deepEqual([load.name, load.before, load.after, load.inBase, load.inVariant], ['r', 0.5, 0.333333, true, true]);
  assert.deepEqual(diff.statuses, ['done', 'done']);
});

test('compareResults: a resource only in one version counts as 0 in the other', () => {
  const diff = compareModels(parseDiagram(code(4, 4)), parseDiagram(code(4, 4).replace(' resource=r', '')));
  assert.deepEqual([diff.resources[0].inBase, diff.resources[0].inVariant, diff.resources[0].after], [true, false, 0]);
  const added = compareModels(parseDiagram(code(4, 4).replace(' resource=r', '')), parseDiagram(code(4, 4)));
  assert.deepEqual([added.resources[0].inBase, added.resources[0].inVariant, added.resources[0].before, added.resources[0].percent], [false, true, 0, null]);
  const same = compareModels(parseDiagram(code(1, 1)), parseDiagram(code(1, 1)));
  assert.ok(same.totals.every((row) => row.delta === 0));
  assert.equal(typeof compareResults, 'function');
});

test('view: draws the table, updates on input, reports an unplayable variant', () => {
  const root = doc();
  const section = renderCompare({ root, lang: 'en', code: code(4, 4) });
  const area = section.querySelector('textarea');
  assert.equal(area.value, code(4, 4));
  assert.match(section.textContent, /equal in every figure/);
  area.value = code(2, 4);
  area.dispatchEvent(new root.defaultView.Event('input'));
  assert.ok(!/equal in every figure/.test(section.textContent));
  assert.match(section.textContent, /-25%/);
  assert.match(section.textContent, /Load of r/);
  area.value = 'diagram bpmn "x"';
  area.dispatchEvent(new root.defaultView.Event('input'));
  assert.match(section.textContent, /cannot be played/);
});

test('view: ru text, percent dash for a zero base, partial run note, no section for a model that cannot be played', () => {
  const root = doc();
  const loop = ['diagram bpmn "x"', 'start s', 'task a duration=1', 'exclusive g', 'end e', 'flow s -> a', 'flow a -> g', 'flow g -> a', 'flow g -> e'].join(
    NL,
  );
  const section = renderCompare({ root, lang: 'ru', code: loop });
  assert.match(section.textContent, /Сравнение/);
  assert.match(section.textContent, /лимиту или тупику/);
  const zero = renderCompare({ root, lang: 'ru', code: code(0, 0) });
  const area = zero.querySelector('textarea');
  area.value = code(3, 0);
  area.dispatchEvent(new root.defaultView.Event('input'));
  assert.match(zero.textContent, /—/);
  assert.equal(renderCompare({ root, lang: 'en', code: 'diagram bpmn "x"' }), null);
});
