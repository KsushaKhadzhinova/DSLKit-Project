const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');
const { createModels } = require('../src/models');
const { createTempDatabase } = require('./helpers');

const db = createTempDatabase();
let server;
let base;
let models;

before(async () => {
  db.cli('db:migrate');
  models = createModels({ dialect: 'sqlite', storage: db.storage, logging: false });
  server = createApp(models, { limit: 2 }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://localhost:${server.address().port}`;
});

after(async () => {
  server.close();
  await models.sequelize.close();
  db.cleanup();
});

test('a third request inside the window gets 429 with a JSON body', async () => {
  assert.equal((await fetch(`${base}/health`)).status, 200);
  assert.equal((await fetch(`${base}/diagrams`)).status, 200);
  const res = await fetch(`${base}/diagrams`);
  assert.equal(res.status, 429);
  assert.deepEqual(await res.json(), { error: 'Too many requests, try again later' });
});
