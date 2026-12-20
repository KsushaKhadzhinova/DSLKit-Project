import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FLAKES, decide, matchFlake } from './ci-retry.js';

const job = (name, failedSteps, log) => ({ name, failedSteps, log });
const WINDOW = job('Work folder lab-04-react-state', ['Test the folder'], 'ReferenceError: window is not defined');

test('every known flake is matched by its job, step and log line', () => {
  assert.equal(matchFlake(WINDOW).id, 'lab-04-window-not-defined');
  const timing = '✖ a wrong password for a known and for an unknown email take about the same time (5991ms)';
  assert.equal(matchFlake(job('Work folder lab-03-auth', ['Test the folder'], timing)).id, 'timing-lock-and-equal-time');
  const lock = '✖ a successful login resets the failed attempts and a lock ends after its time (3195ms)';
  assert.equal(matchFlake(job('Course app server', ['Run npm test'], lock)).id, 'timing-lock-and-equal-time');
  assert.equal(matchFlake(job('Work folder lab-06-mongodb', ['Test the folder'], 'Error: server never started listening')).id, 'lab-06-server-never-listening');
  assert.equal(matchFlake(job('Editor server', ['Initialize containers'], 'toomanyrequests: rate limit')).id, 'runner-or-network');
  assert.equal(FLAKES.length, 4);
});

test('the same message in another job or step is not a flake', () => {
  assert.equal(matchFlake(job('Work folder lab-05-react-api', ['Test the folder'], 'ReferenceError: window is not defined')), undefined);
  assert.equal(matchFlake(job('Work folder lab-04-react-state', ['Install the folder'], 'ReferenceError: window is not defined')), undefined);
  assert.equal(matchFlake(job('Work folder lab-04-react-state', ['Test the folder'], 'AssertionError: expected 1 to be 2')), undefined);
});

test('real reds are never retried: coverage, lint, tests of the code, format, audit', () => {
  const reds = [
    job('Site tests, format, audit', ['Run npm test'], 'ℹ Error: 99.99% branch coverage does not meet threshold of 100%.'),
    job('Work folder lab-03-auth', ['Test the folder'], 'ℹ Error: 99.89% branch coverage does not meet threshold of 100%.'),
    job('Site tests, format, audit', ['Run npm run lint'], '12:5 error no-unused-vars'),
    job('Site tests, format, audit', ['Run npm run format:check'], 'Code style issues found'),
    job('Work folder lab-02-sequelize', ['Test the folder'], '✖ a regex is vulnerable to ReDoS'),
    job('Work folder lab-02-sequelize', ['Known vulnerabilities in the production libraries'], 'high severity ECONNRESET'),
  ];
  for (const red of reds) assert.equal(decide([red]).retry, false, red.name);
});

test('one real red among flakes blocks the retry; no failed job means no retry', () => {
  const lint = job('Site tests, format, audit', ['Run npm run lint'], 'error');
  const mixed = decide([WINDOW, lint]);
  assert.equal(mixed.retry, false);
  assert.deepEqual(mixed.verdicts, [
    { job: WINDOW.name, flake: 'lab-04-window-not-defined' },
    { job: lint.name, flake: undefined },
  ]);
  assert.equal(decide([]).retry, false);
  assert.equal(decide([WINDOW, WINDOW]).retry, true);
});
