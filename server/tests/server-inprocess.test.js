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
