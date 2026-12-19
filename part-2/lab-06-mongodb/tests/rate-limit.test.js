const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');

const noop = async () => undefined;

test('a request over the limit gets 429 with a JSON body before any controller runs', async () => {
  const models = { Diagram: {}, RequestLog: { create: noop } };
  const server = createApp(models, { isReady: () => true, rateLimits: { limit: 1 } }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://localhost:${server.address().port}`;
  try {
    assert.equal((await fetch(`${base}/diagrams/not-an-id`)).status, 400);
    const res = await fetch(`${base}/diagrams/not-an-id`);
    assert.equal(res.status, 429);
    assert.deepEqual(await res.json(), { error: 'Too many requests, try again later' });
  } finally {
    server.close();
  }
});
