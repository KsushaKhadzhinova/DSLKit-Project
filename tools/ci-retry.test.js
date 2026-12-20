import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FLAKES, matchFlake, runWithRetry } from './ci-retry.js';

const ALL = Object.keys(FLAKES);
const WINDOW = ['Vitest caught 1 unhandled error', 'ReferenceError: window is not defined', 'Tests 40 passed'].join('\n');
const TIMING = [
  '✖ a wrong password for a known and for an unknown email take about the same time (5991.489694ms)',
  '2026-12-20T09:07:52Z ✖ failing tests:',
  'test at tests/security.test.js:304:1',
  '✖ a successful login resets the failed attempts and a lock ends after its time (3195.09ms)',
].join('\n');
const LISTEN = [
  '✖ failing tests:',
  '✖ server.js survives an unreachable MongoDB: health and API routes answer 503 cleanly (15152.7ms)',
  '  Error: server never started listening',
].join('\n');

test('each known flake is recognised by its message and its failed tests', () => {
  assert.equal(matchFlake(WINDOW, ALL), 'lab-04-window-not-defined');
  assert.equal(matchFlake(TIMING, ALL), 'timing-lock-and-equal-time');
  assert.equal(matchFlake(LISTEN, ALL), 'lab-06-server-never-listening');
});

test('only the allowed flakes of the step count', () => {
  assert.equal(matchFlake(WINDOW, ['lab-06-server-never-listening']), undefined);
  assert.equal(matchFlake(WINDOW, ['no-such-flake']), undefined);
  assert.equal(matchFlake('anything', []), undefined);
});

test('a real red next to a flake message is never retried', () => {
  const coverage = `${TIMING}\nℹ Error: 99.89% branch coverage does not meet threshold of 100%.`;
  assert.equal(matchFlake(coverage, ALL), undefined);
  assert.equal(matchFlake(`${WINDOW}\nERROR: Coverage for lines (99%) does not meet global threshold (100%)`, ALL), undefined);
  assert.equal(matchFlake(`${LISTEN}\n✖ a real feature test (3ms)`, ALL), undefined);
  assert.equal(matchFlake(`${WINDOW}\n FAIL  src/App.test.jsx > renders`, ALL), undefined);
  assert.equal(matchFlake(`${WINDOW}\n × renders 3ms`, ALL), undefined);
  assert.equal(matchFlake('AssertionError: expected 1 to be 2', ALL), undefined);
});

test('the step is rerun exactly once and only for a known flake', () => {
  const logs = [];
  const make = (...results) => {
    const calls = [];
    const run = () => (calls.push(1), results[calls.length - 1]);
    return { run, calls };
  };
  const ok = { status: 0, output: '' };
  let c = make(ok);
  assert.equal(
    runWithRetry('npm', ['test'], ALL, c.run, (m) => logs.push(m)),
    0,
  );
  assert.equal(c.calls.length, 1);
  c = make({ status: 1, output: WINDOW }, ok);
  assert.equal(
    runWithRetry('npm', ['test'], ALL, c.run, (m) => logs.push(m)),
    0,
  );
  assert.equal(c.calls.length, 2);
  assert.match(logs[0], /lab-04-window-not-defined/);
  c = make({ status: 1, output: WINDOW }, { status: 1, output: WINDOW }, ok);
  assert.equal(
    runWithRetry('npm', ['test'], ALL, c.run, () => {}),
    1,
  );
  assert.equal(c.calls.length, 2);
  c = make({ status: 3, output: 'lint error' });
  assert.equal(
    runWithRetry('npm', ['test'], ALL, c.run, () => {}),
    3,
  );
  assert.equal(c.calls.length, 1);
  c = make({ status: null, output: 'killed' });
  assert.equal(
    runWithRetry('npm', ['test'], ALL, c.run, () => {}),
    1,
  );
  c = make({ status: 1, output: WINDOW }, { status: null, output: '' });
  assert.equal(
    runWithRetry('npm', ['test'], ALL, c.run, () => {}),
    1,
  );
});

test('the default runner runs a real command and passes its output on', () => {
  assert.equal(runWithRetry(process.execPath, ['-e', 'process.exit(0)'], ALL), 0);
  assert.equal(runWithRetry(process.execPath, ['-e', 'process.exit(5)'], ALL), 5);
});
