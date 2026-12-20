const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../src/app');

test('a request over the limit gets 429 with a JSON body, also for static files', async () => {
  const { httpServer, io } = createServer({ tokenSecret: 'short', rateLimits: { limit: 2 } });
  await new Promise((resolve) => httpServer.listen(0, resolve));
  const base = `http://localhost:${httpServer.address().port}`;
  try {
    assert.equal((await fetch(`${base}/health`)).status, 200);
    assert.equal((await fetch(`${base}/limits.json`)).status, 200);
    const res = await fetch(`${base}/index.html`);
    assert.equal(res.status, 429);
    assert.deepEqual(await res.json(), { error: 'Too many requests, try again later' });
  } finally {
    io.close();
    httpServer.close();
  }
});
