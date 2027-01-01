import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { parseDiagram } from '../../site/js/notations/index.js';
import {
  monteCarlo,
  createRandom,
  sample,
  problemsOf,
  quantile,
  clampRuns,
  clampSeed,
  isRandom,
  runOnce,
  MAX_RUNS,
  DEFAULT_RUNS,
  DEFAULT_SEED,
} from '../../site/js/simulation/montecarlo.js';
import { renderMetrics } from '../../site/js/components/simulation-metrics-view.js';

const NL = String.fromCharCode(10);
const model = (...rows) => parseDiagram(rows.join(NL));
const doc = () => new JSDOM('<body></body>').window.document;

const CHOICE = model(
  'diagram bpmn "x"',
  'start s',
  'exclusive g',
  'task a "A" duration=2 cost=1 weight=3',
  'task b "B" dist=uniform min=4 max=8 cost=5',
  'end e',
  'flow s -> g',
  'flow g -> a',
  'flow g -> b',
  'flow a -> e',
  'flow b -> e',
);
const PLAIN = model('diagram bpmn "x"', 'start s', 'task a duration=2', 'end e', 'flow s -> a', 'flow a -> e');
const LOOP = model('diagram bpmn "x"', 'start s', 'exclusive g', 'task a duration=1', 'end e', 'flow s -> g', 'flow g -> a', 'flow a -> g', 'flow g -> e');

test('the same seed gives the same result, another seed another', () => {
  const one = monteCarlo(CHOICE, { runs: 200, seed: 7 });
  assert.deepEqual(monteCarlo(CHOICE, { runs: 200, seed: 7 }), one);
  assert.notDeepEqual(monteCarlo(CHOICE, { runs: 200, seed: 8 }).cycleTime, one.cycleTime);
  assert.equal(one.outcomes.done, 100);
  assert.equal(one.runs, 200);
});

test('the quantiles are ordered and stay inside the possible range', () => {
  const { cycleTime, cost } = monteCarlo(CHOICE, { runs: 200, seed: 3 });
  const [p5, p50, p95] = cycleTime.quantiles.map((item) => item.value);
  assert.ok(p5 <= p50 && p50 <= p95);
  assert.ok(cycleTime.min >= 2 && cycleTime.max <= 8);
  assert.ok(cost.min >= 1 && cost.max <= 5);
});

test('runs and seed are clamped, a model that cannot be played gives null', () => {
  assert.equal(monteCarlo(CHOICE, { runs: 999999 }).runs, MAX_RUNS);
  assert.equal(monteCarlo(CHOICE, { runs: 0 }).runs, 1);
  assert.equal(monteCarlo(CHOICE, {}).runs, DEFAULT_RUNS);
  assert.equal(monteCarlo(CHOICE, { seed: -1 }).seed, DEFAULT_SEED);
  assert.equal(clampRuns(Number.NaN), DEFAULT_RUNS);
  assert.equal(clampSeed(5.9), 5);
  assert.equal(monteCarlo(model('diagram class "x"'), {}), null);
});

test('a loop ends with the step limit and is counted in the outcomes', () => {
  const result = monteCarlo(LOOP, { runs: 50, seed: 1 });
  assert.equal(result.outcomes.done + result.outcomes.limit + result.outcomes.deadlock, 100);
});

test('distributions stay in their bounds and fall back to duration when incomplete', () => {
  const random = createRandom(5);
  for (let i = 0; i < 300; i += 1) {
    const uniform = sample({ dist: 'uniform', min: '1', max: '3' }, random);
    const triangle = sample({ dist: 'triangular', min: '1', duration: '2', max: '5' }, random);
    const normal = sample({ dist: 'normal', duration: '2', sd: '5' }, random);
    const exp = sample({ dist: 'exp', duration: '2' }, random);
    assert.ok(uniform >= 1 && uniform <= 3);
    assert.ok(triangle >= 1 && triangle <= 5);
    assert.ok(normal >= 0 && exp >= 0);
  }
  assert.ok(sample({ dist: 'triangular', min: '1', duration: '1', max: '1' }, random) === 1);
  assert.equal(sample({ dist: 'triangular', min: '0', duration: '0', max: '4' }, () => 0.5) > 0, true);
  assert.equal(sample({ dist: 'uniform', duration: '4' }, random), 4);
  assert.equal(sample({ dist: 'wat', duration: '4' }, random), 4);
  assert.equal(sample({}, random), 0);
  assert.equal(sample({ duration: true }, random), 0);
});

test('incomplete distributions are reported', () => {
  const bad = model('diagram bpmn "x"', 'start s', 'task a dist=normal', 'task b dist=wat', 'end e', 'flow s -> a', 'flow a -> b', 'flow b -> e');
  assert.deepEqual(problemsOf(bad), ['a', 'b']);
  assert.deepEqual(problemsOf(CHOICE), []);
});

test('quantile interpolates and isRandom tells random models', () => {
  assert.equal(quantile([1, 2, 3, 4], 0.5), 2.5);
  assert.equal(quantile([5], 0.95), 5);
  assert.equal(isRandom(PLAIN), false);
  assert.equal(isRandom(CHOICE), true);
  assert.equal(isRandom(model('diagram bpmn "x"', 'start s', 'task a dist=exp duration=1', 'end e', 'flow s -> a', 'flow a -> e')), true);
  assert.equal(runOnce(PLAIN, createRandom(1)).cycleTime, 2);
});

test('weights steer the branch', () => {
  const heavy = model(
    'diagram bpmn "x"',
    'start s',
    'exclusive g',
    'task a duration=1 weight=1000',
    'task b duration=9',
    'end e',
    'flow s -> g',
    'flow g -> a',
    'flow g -> b',
    'flow a -> e',
    'flow b -> e',
  );
  assert.ok(monteCarlo(heavy, { runs: 300, seed: 2 }).cycleTime.quantiles[1].value === 1);
});

test('the section shows the tables for a random model only', () => {
  const root = doc();
  const code =
    CHOICE.source ??
    [
      'diagram bpmn "x"',
      'start s',
      'exclusive g',
      'task a "A" duration=2 weight=3',
      'task b "B" dist=uniform min=4 max=8',
      'task c dist=normal',
      'end e',
      'flow s -> g',
      'flow g -> a',
      'flow g -> b',
      'flow a -> e',
      'flow b -> c',
      'flow c -> e',
    ].join(NL);
  const section = renderMetrics({ root, lang: 'en', code });
  assert.ok(section.textContent.includes('Monte Carlo'));
  assert.ok(section.textContent.includes('P95'));
  assert.ok(section.textContent.includes('dist'));
  assert.ok(renderMetrics({ root, lang: 'ru', code }).textContent.includes('Монте-Карло'));
  const plain = renderMetrics({ root, lang: 'en', code: ['diagram bpmn "x"', 'start s', 'task a duration=2', 'end e', 'flow s -> a', 'flow a -> e'].join(NL) });
  assert.ok(!plain.textContent.includes('Monte Carlo'));
});
