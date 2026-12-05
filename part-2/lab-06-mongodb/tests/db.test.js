const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { connect } = require('../src/db');

test('takes the address from MONGODB_URI, then from the MONGO_URI alias, and says when there is none', async (t) => {
  const saved = { ...process.env };
  t.after(() => Object.assign(process.env, saved));
  const opened = t.mock.method(mongoose, 'connect', async () => {});
  process.env.MONGODB_URI = 'mongodb://main';
  await connect();
  delete process.env.MONGODB_URI;
  process.env.MONGO_URI = 'mongodb://alias';
  await connect();
  assert.deepEqual(
    opened.mock.calls.map((call) => call.arguments[0]),
    ['mongodb://main', 'mongodb://alias'],
  );
  delete process.env.MONGO_URI;
  await assert.rejects(connect(), /MONGODB_URI is not set/);
});
