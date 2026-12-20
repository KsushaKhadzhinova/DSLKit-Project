import assert from 'node:assert/strict';
import { test } from 'node:test';
import { codeMetrics, metricRows, modelMetrics } from '../../site/js/utils/model-metrics.js';

const NL = String.fromCharCode(10);
const src = (...lines) => lines.join(NL);

test('counts elements, links, density, depth and problems of a graph', () => {
  const metrics = codeMetrics(src('diagram dag "T"', 'task a "A"', 'task b "B"', 'task c "C"', 'task d "D"', 'depend a -> b', 'depend b -> c'));
  assert.equal(metrics.nodes, 4);
  assert.equal(metrics.links, 2);
  assert.equal(metrics.depth, 2);
  assert.equal(metrics.isolated, 1);
  assert.equal(metrics.maxDegree, 2);
  assert.equal(metrics.density, 0.167);
  assert.equal(metrics.cyclic, false);
});

test('a cycle is reported and its depth is 0; links to unknown elements are not counted', () => {
  const metrics = modelMetrics({
    nodes: [{ id: 'a' }, { id: 'b' }],
    edges: [
      { from: 'a', to: 'b' },
      { from: 'b', to: 'a' },
      { from: 'a', to: 'zz' },
    ],
  });
  assert.equal(metrics.cyclic, true);
  assert.equal(metrics.depth, 0);
  assert.equal(metrics.links, 2);
  assert.deepEqual(modelMetrics({ nodes: [{ id: 'a' }], edges: [{ from: 'a', to: 'a' }] }).cyclic, true);
});

test('shared sub-paths are measured once and an empty model gives zeros', () => {
  const model = {
    entities: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
    relations: [
      { from: 'a', to: 'b' },
      { from: 'a', to: 'c' },
      { from: 'b', to: 'c' },
    ],
  };
  assert.equal(modelMetrics(model).depth, 2);
  assert.deepEqual(modelMetrics({}), { nodes: 0, links: 0, density: 0, depth: 0, cyclic: false, isolated: 0, maxDegree: 0, errors: 0, warnings: 0 });
});

test('counts the errors and the warnings and gives the rows in both languages', () => {
  const metrics = modelMetrics({ nodes: [], problems: [{ severity: 'error' }, { severity: 'warning' }, { severity: 'warning' }] });
  assert.equal(metrics.errors, 1);
  assert.equal(metrics.warnings, 2);
  assert.deepEqual(metricRows(metrics, 'en')[0], ['Elements', '0']);
  assert.deepEqual(metricRows({ ...metrics, cyclic: true }, 'ru')[4], ['Есть цикл', 'да']);
  assert.deepEqual(metricRows(metrics, 'en')[4], ['Has a cycle', 'no']);
});
