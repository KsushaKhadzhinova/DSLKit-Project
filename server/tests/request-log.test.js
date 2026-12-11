'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { LOG_QUEUE_MAX, requestLog } = require('../src/middleware');

const settle = () => new Promise((resolve) => setImmediate(resolve));

test('the request log writes one batch at a time, bounds the queue and skips health checks', async () => {
  const batches = [];
  const errors = [];
  let release;
  const db = {
    RequestLog: {
      bulkCreate: (rows) => {
        batches.push(rows.length);
        return new Promise((resolve, reject) => (release = { resolve, reject }));
      },
    },
  };
  const log = requestLog({ db, now: () => 0, logger: { error: (text) => errors.push(text) } });
  const hit = (originalUrl) => {
    const res = Object.assign(new EventEmitter(), { statusCode: 200 });
    log({ originalUrl, method: 'GET' }, res, () => {});
    res.emit('finish');
  };
  hit('/api/health');
  assert.deepEqual(batches, []);
  for (let i = 0; i < LOG_QUEUE_MAX + 6; i += 1) hit('/api/projects');
  assert.deepEqual(batches, [1], 'nothing else is written while one write runs');
  release.reject(new Error('down'));
  await settle();
  assert.deepEqual(batches, [1, LOG_QUEUE_MAX]);
  assert.deepEqual(errors, ['request log failed: down', 'request log full, 5 entries dropped']);
  release.resolve();
  await settle();
  hit('/api/projects');
  assert.deepEqual(batches, [1, LOG_QUEUE_MAX, 1]);
  release.resolve();
});
