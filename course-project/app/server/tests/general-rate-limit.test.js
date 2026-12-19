const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');

test('requests over the general ceiling get 429 with a JSON body, the health probe included', async () => {
  const models = { sequelize: { authenticate: async () => undefined } };
  const server = createApp(models, { jwtSecret: 'test-secret-test-secret-test-secret-123', generalRateMax: 2 }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://localhost:${server.address().port}`;
  try {
    assert.equal((await fetch(`${base}/health`)).status, 200);
    assert.equal((await fetch(`${base}/health`)).status, 200);
    const res = await fetch(`${base}/health`);
    assert.equal(res.status, 429);
    assert.deepEqual(await res.json(), { error: 'Too many requests, try again later' });
  } finally {
    server.close();
  }
});
