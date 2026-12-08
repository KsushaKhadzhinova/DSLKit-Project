const test = require('node:test');
const assert = require('node:assert/strict');
const { createScheduler } = require('../src/dwh/scheduler');
const { readDwhConfig, DEFAULTS } = require('../src/dwh/config');

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (condition) => {
  for (let attempt = 0; attempt < 400 && !condition(); attempt += 1) await pause(10);
  assert.ok(condition(), 'the condition was not met in time');
};

test('the scheduler rejects a missing task and a bad interval', () => {
  assert.throws(() => createScheduler({ intervalMs: 10 }), TypeError);
  assert.throws(() => createScheduler({ task: () => {}, intervalMs: 0 }), RangeError);
  assert.throws(() => createScheduler({ task: () => {}, intervalMs: Number.NaN }), RangeError);
});

test('the scheduler runs at start and then on every interval, and stops cleanly', async () => {
  const results = [];
  let calls = 0;
  const scheduler = createScheduler({ task: async () => ++calls, intervalMs: 15, onResult: (value) => results.push(value) });
  assert.equal(scheduler.isStarted(), false);
  scheduler.start();
  scheduler.start();
  assert.equal(scheduler.isStarted(), true);
  await until(() => calls >= 3);
  await scheduler.stop();
  assert.equal(scheduler.isStarted(), false);
  assert.deepEqual(
    results,
    Array.from({ length: calls }, (_, index) => index + 1),
  );
  const before = calls;
  await pause(60);
  assert.equal(calls, before);
});

test('runOnStart=false waits for the first interval', async () => {
  let calls = 0;
  const scheduler = createScheduler({ task: () => ++calls, intervalMs: 40, runOnStart: false });
  scheduler.start();
  assert.equal(calls, 0);
  await until(() => calls >= 1);
  await scheduler.stop();
});

test('a run that is still going is never started twice', async () => {
  let calls = 0;
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const scheduler = createScheduler({
    task: async () => {
      calls += 1;
      await gate;
    },
    intervalMs: 10,
  });
  scheduler.start();
  const first = scheduler.runNow();
  assert.equal(scheduler.isRunning(), true);
  await pause(50);
  assert.equal(scheduler.runNow(), first);
  assert.equal(calls, 1);
  release();
  await scheduler.stop();
  assert.equal(scheduler.isRunning(), false);
});

test('a failing task goes to onError and the next run still happens', async () => {
  const errors = [];
  let calls = 0;
  const scheduler = createScheduler({
    task: async () => {
      calls += 1;
      if (calls === 1) throw new Error('first run failed');
    },
    intervalMs: 15,
    onError: (error) => errors.push(error.message),
  });
  scheduler.start();
  await until(() => calls >= 2);
  await scheduler.stop();
  assert.deepEqual(errors, ['first run failed']);
});

test('without handlers a failing task is swallowed and a synchronous throw is caught too', async () => {
  const scheduler = createScheduler({
    task: () => {
      throw new Error('sync');
    },
    intervalMs: 1000,
  });
  await scheduler.runNow();
  assert.equal(scheduler.isRunning(), false);
  await scheduler.stop();
});

test('the settings have safe defaults', () => {
  assert.deepEqual(readDwhConfig({}), { enabled: false, runOnStart: true, intervalMinutes: 60, windowDays: 7, retentionDays: 30 });
  assert.deepEqual(readDwhConfig({ DWH_INTERVAL_MINUTES: '', DWH_ENABLED: '' }), readDwhConfig({}));
  assert.equal(DEFAULTS.intervalMinutes, 60);
  assert.equal(typeof readDwhConfig().enabled, 'boolean');
});

test('the settings are read from the environment and checked', () => {
  assert.deepEqual(
    readDwhConfig({ DWH_ENABLED: 'true', DWH_RUN_ON_START: 'false', DWH_INTERVAL_MINUTES: '5', DWH_WINDOW_DAYS: '0', DWH_REQUEST_LOG_RETENTION_DAYS: '14' }),
    { enabled: true, runOnStart: false, intervalMinutes: 5, windowDays: 0, retentionDays: 14 },
  );
  for (const bad of [
    { DWH_ENABLED: 'yes' },
    { DWH_RUN_ON_START: '1' },
    { DWH_INTERVAL_MINUTES: '0' },
    { DWH_INTERVAL_MINUTES: '1441' },
    { DWH_INTERVAL_MINUTES: '1.5' },
    { DWH_WINDOW_DAYS: '-1' },
    { DWH_WINDOW_DAYS: 'abc' },
    { DWH_REQUEST_LOG_RETENTION_DAYS: '1' },
  ]) {
    assert.throws(() => readDwhConfig(bad), /must be/, JSON.stringify(bad));
  }
});
