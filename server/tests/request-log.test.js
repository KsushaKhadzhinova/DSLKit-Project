'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { LOG_QUEUE_MAX, requestId, requestLog } = require('../src/middleware');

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
  const log = requestLog({ db, now: () => 0, logger: { error: (text) => errors.push(text), info() {} } });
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

test('every request has an id: a plain one from the caller is kept, anything else is replaced; the log line is JSON with it', () => {
  const lines = [];
  const log = requestLog({
    db: { RequestLog: { bulkCreate: async () => {} } },
    now: () => 0,
    logger: { error() {}, info: (text) => lines.push(JSON.parse(text)) },
  });
  const run = (header) => {
    const headers = new Map();
    const req = { id: undefined, originalUrl: '/api/projects?x=1', method: 'GET', get: () => header };
    const res = Object.assign(new EventEmitter(), { statusCode: 201, set: (name, value) => headers.set(name, value) });
    requestId(req, res, () => {});
    log(req, res, () => {});
    res.emit('finish');
    return { req, headers };
  };
  assert.equal(run('abc-12345.xyz').req.id, 'abc-12345.xyz');
  assert.equal(run('abc-12345.xyz').headers.get('X-Request-Id'), 'abc-12345.xyz');
  for (const bad of [undefined, 'short', 'has space in it', 'x'.repeat(65), 'line\nbreak-injected']) assert.match(run(bad).req.id, /^[0-9a-f-]{36}$/);
  assert.deepEqual(lines[0], { requestId: 'abc-12345.xyz', method: 'GET', path: '/api/projects', status: 201, userId: null, durationMs: 0 });
});
