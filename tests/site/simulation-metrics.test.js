import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import * as fc from 'fast-check';
import { parseDiagram } from '../../site/js/notations/index.js';
import { calculate, calculateTrace, ignoredAttrs } from '../../site/js/simulation/metrics.js';
import { renderMetrics } from '../../site/js/components/simulation-metrics-view.js';
import { render } from '../../site/js/components/model-panel-view.js';

const NL = String.fromCharCode(10);
const model = (...rows) => parseDiagram(rows.join(NL));
const doc = () => new JSDOM('<body></body>').window.document;

const FORK = model(
  'diagram bpmn "x"',
  'start s',
  'parallel f',
  'task a "A" duration=3 cost=10 resource=r',
  'task b duration=5 resource=r',
  'parallel j',
  'end e',
  'flow s -> f',
  'flow f -> a',
  'flow f -> b',
  'flow a -> j',
  'flow b -> j',
  'flow j -> e',
);
const FREE = model(
  'diagram bpmn "x"',
  'start s',
  'parallel f',
  'task a duration=3 cost=1.5',
  'task b duration=5 cost=0.25',
  'parallel j',
  'end e',
  'flow s -> f',
  'flow f -> a',
  'flow f -> b',
  'flow a -> j',
  'flow b -> j',
  'flow j -> e',
);

test('sequential tasks: cycle time is the sum, no waiting, cost adds up', () => {
  const m = model('diagram bpmn "x"', 'start s', 'task a duration=2 cost=4', 'task b duration=3 cost=1', 'end e', 'flow s -> a', 'flow a -> b', 'flow b -> e');
  const r = calculate(m);
  assert.deepEqual([r.status, r.cycleTime, r.waitTime, r.cost, r.steps], ['done', 5, 0, 5, 3]);
  assert.deepEqual(r.resources, []);
  assert.equal(r.elements[0].count, 1);
});

test('parallel branches: the join waits for the slower branch', () => {
  const r = calculate(FREE);
  assert.equal(r.cycleTime, 5);
  assert.equal(r.waitTime, 2);
  assert.equal(r.cost, 1.75);
});

test('a shared resource of capacity 1 serialises tasks and is fully loaded', () => {
  const r = calculate(FORK);
  assert.deepEqual([r.cycleTime, r.waitTime, r.cost], [8, 8, 10]);
  assert.deepEqual(r.resources, [{ name: 'r', capacity: 1, busy: 8, load: 1 }]);
});

test('capacity 2 lets the tasks overlap and lowers the load', () => {
  const m = model(
    'diagram bpmn "x"',
    'start s',
    'parallel f',
    'task a duration=4 resource=r capacity=2',
    'task b duration=4 resource=r',
    'parallel j',
    'end e',
    'flow s -> f',
    'flow f -> a',
    'flow f -> b',
    'flow a -> j',
    'flow b -> j',
    'flow j -> e',
  );
  const r = calculate(m);
  assert.deepEqual([r.cycleTime, r.waitTime], [4, 0]);
  assert.deepEqual(r.resources[0], { name: 'r', capacity: 2, busy: 8, load: 1 });
});

test('a Petri net: weights and the initial marking drive the clock', () => {
  const m = model('diagram petri "x"', 'place p tokens=2', 'place q', 'transition t duration=3 cost=2', 'arc p -> t weight=2', 'arc t -> q');
  const r = calculate(m);
  assert.deepEqual([r.status, r.cycleTime, r.cost, r.steps], ['deadlock', 3, 2, 1]);
});

test('a loop stops at the limit and reports it', () => {
  const m = model('diagram bpmn "x"', 'start s', 'task a duration=1', 'exclusive x', 'end e', 'flow s -> a', 'flow a -> x', 'flow x -> a', 'flow x -> e');
  const r = calculate(m, {}, 10);
  assert.equal(r.status, 'limit');
  assert.ok(r.cycleTime > 0);
});

test('a resource with no time spent has the load 0', () => {
  const m = model('diagram bpmn "x"', 'start s', 'task a resource=r', 'end e', 'flow s -> a', 'flow a -> e');
  assert.deepEqual(calculate(m).resources, [{ name: 'r', capacity: 1, busy: 0, load: 0 }]);
});

test('bad numbers are taken as 0 and reported', () => {
  const m = model('diagram bpmn "x"', 'start s', 'task a duration=abc cost=-1 capacity', 'end e', 'flow s -> a', 'flow a -> e');
  assert.deepEqual(ignoredAttrs(m), [
    { id: 'a', attr: 'duration' },
    { id: 'a', attr: 'cost' },
  ]);
  const r = calculate(m);
  assert.deepEqual([r.cycleTime, r.cost], [0, 0]);
  assert.equal(r.resources.length, 0);
  assert.equal(calculateTrace(m, { trace: [], status: 'done', step: 0 }).cycleTime, 0);
});

test('property: cycle time is never below the longest task and cost is the sum of executed costs', () => {
  fc.assert(
    fc.property(fc.array(fc.tuple(fc.nat(50), fc.nat(50)), { minLength: 1, maxLength: 8 }), (tasks) => {
      const rows = ['diagram bpmn "x"', 'start s', ...tasks.map(([d, c], i) => `task t${i} duration=${d} cost=${c}`), 'end e'];
      const chain = ['s', ...tasks.map((_, i) => `t${i}`), 'e'];
      chain.slice(1).forEach((id, i) => rows.push(`flow ${chain[i]} -> ${id}`));
      const r = calculate(model(...rows));
      assert.equal(
        r.cycleTime,
        tasks.reduce((sum, [d]) => sum + d, 0),
      );
      assert.equal(
        r.cost,
        tasks.reduce((sum, [, c]) => sum + c, 0),
      );
      assert.equal(r.waitTime, 0);
    }),
    { numRuns: 40 },
  );
});

test('the view: totals, tables and notes in both languages', () => {
  const code = ['diagram bpmn "x"', 'start s', 'task a duration=2 resource=r', 'task b duration=x', 'end e', 'flow s -> a', 'flow a -> b', 'flow b -> e'].join(
    NL,
  );
  const ru = renderMetrics({ root: doc(), lang: 'ru', code });
  assert.match(ru.textContent, /Время цикла/);
  assert.equal(ru.querySelectorAll('table').length, 2);
  assert.match(ru.textContent, /Не число/);
  const en = renderMetrics({ root: doc(), lang: 'en', code });
  assert.match(en.textContent, /Cycle time/);
  const none = renderMetrics({ root: doc(), lang: 'en', code: ['diagram bpmn "x"', 'start s', 'task a', 'end e', 'flow s -> a', 'flow a -> e'].join(NL) });
  assert.match(none.textContent, /No resources/);
  const loop = renderMetrics({
    root: doc(),
    lang: 'en',
    code: ['diagram bpmn "x"', 'start s', 'task a duration=1', 'exclusive x', 'end e', 'flow s -> a', 'flow a -> x', 'flow x -> a', 'flow x -> e'].join(NL),
  });
  assert.match(loop.textContent, /step limit/);
  const dead = renderMetrics({ root: doc(), lang: 'en', code: ['diagram petri "x"', 'place p', 'transition t', 'arc p -> t'].join(NL) });
  assert.match(dead.textContent, /deadlock/);
  assert.equal(renderMetrics({ root: doc(), lang: 'en', code: 'diagram class "x"' }), null);
});

test('the tab "Model" shows the calculation after the simulation', () => {
  const document = doc();
  const body = document.createElement('div');
  render({
    root: document,
    lang: 'en',
    body,
    code: ['diagram bpmn "x"', 'start s', 'task a duration=1', 'end e', 'flow s -> a', 'flow a -> e'].join(NL),
    highlight: () => {},
  });
  assert.ok(body.querySelector('.simulation-metrics'));
});
