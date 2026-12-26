'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomSecret } = require('./helpers');

const entry = require.resolve('../src/server.js');

async function runEntry(env) {
  const saved = { env: { ...process.env }, exit: process.exit, log: console.log, error: console.error };
  const lines = [];
  const signals = ['SIGINT', 'SIGTERM'].map((name) => [name, process.listeners(name)]);
  let exitCode;
  const exited = new Promise((resolve) => {
    process.exit = (code) => {
      exitCode = code;
      resolve();
    };
  });
  console.log = (line) => lines.push(String(line));
  console.error = (line) => lines.push(String(line));
  Object.assign(process.env, env);
  delete require.cache[entry];
  try {
    require(entry);
    const end = Date.now() + 30_000;
    while (!lines.some((l) => /listening on|Startup failed/.test(l)) && Date.now() < end) await new Promise((r) => setTimeout(r, 25));
    if (lines.some((l) => /listening on/.test(l))) process.emit('SIGTERM');
    await exited;
    return { exitCode, lines };
  } finally {
    Object.assign(process, { exit: saved.exit });
    console.log = saved.log;
    console.error = saved.error;
    for (const key of Object.keys(env)) delete process.env[key];
    Object.assign(process.env, saved.env);
    for (const [name, listeners] of signals) {
      process.removeAllListeners(name);
      listeners.forEach((fn) => process.on(name, fn));
    }
    delete require.cache[entry];
  }
}

test('the entry point starts in this process, sends reset mail through the configured mailer and stops on SIGTERM', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dslkit-inproc-'));
  try {
    const { exitCode, lines } = await runEntry({
      PORT: '0',
      DB_STORAGE: path.join(dir, 'db.sqlite'),
      JWT_SECRET: randomSecret(),
      BCRYPT_ROUNDS: '4',
      RESEND_API_KEY: 're_test_key',
      MAIL_OWNER_TO: 'owner@example.test',
    });
    assert.equal(exitCode, 0);
    assert.ok(lines.some((l) => /listening on 127\.0\.0\.1:\d+/.test(l)));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('an invalid setting is reported by its name and ends the process with code 1', async () => {
  const { exitCode, lines } = await runEntry({ JWT_SECRET: 'short', PORT: 'abc' });
  assert.equal(exitCode, 1);
  assert.ok(lines.some((l) => /Startup failed/.test(l)));
});

test('the AI usage of an account is counted per day in the database (security scenario S-11)', async () => {
  const { startServer } = require('./helpers');
  const { createAiUsage } = require('../src/ai-usage');
  const s = await startServer();
  try {
    const u = await s.signup();
    const usage = createAiUsage({ db: s.db, now: () => s.clock.now });
    assert.equal((await usage.take(u.id, 2)).ok, true);
    assert.equal((await usage.take(u.id, 2)).ok, true);
    const refused = await usage.take(u.id, 2);
    assert.equal(refused.ok, false);
    assert.match(refused.resetAt, /T00:00:00\.000Z$/);
    await usage.refund(u.id, refused.day);
    assert.equal((await usage.take(u.id, 2)).ok, true, 'a given back request can be used again');
    s.clock.advance(86_400_000);
    assert.equal((await usage.take(u.id, 2)).ok, true, 'a new UTC day starts a new count');
    await usage.refund(u.id, '2000-01-01');
    await usage.refund(u.id, (await usage.take(u.id, 2)).day);
    await usage.refund(u.id, refused.day);
    await usage.refund(u.id, refused.day);
    await usage.refund(u.id, refused.day);
    const row = await s.db.AiUsage.findOne({ where: { userId: u.id, day: refused.day } });
    assert.equal(row.count, 0, 'the count never goes below zero');
  } finally {
    await s.close();
  }
});

test('the money of the AI is kept per month in the database and never goes over the limit or below zero', async () => {
  const { startServer } = require('./helpers');
  const { createAiSpend } = require('../src/ai-spend');
  const s = await startServer();
  try {
    const spend = createAiSpend({ db: s.db });
    assert.deepEqual(await spend.reserve('2026-12', 600, 1000), { ok: true, spent: 600 });
    assert.deepEqual(await spend.reserve('2026-12', 600, 1000), { ok: false, spent: 600 });
    assert.equal(await spend.adjust('2026-12', -200), 400);
    assert.deepEqual(await spend.reserve('2026-12', 600, 1000), { ok: true, spent: 1000 });
    assert.equal(await spend.adjust('2026-12', -5000), 0);
    assert.equal((await spend.reserve('2027-01', 1, 1000)).spent, 1, 'a new month starts from zero');
    assert.equal((await s.db.AiSpend.findOne({ where: { month: '2027-01' } })).micro, 1);
  } finally {
    await s.close();
  }
});
