'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomSecret, strongPassword, uniqueEmail } = require('./helpers');

const entry = path.join(__dirname, '..', 'src', 'server.js');

function run(env) {
  const child = spawn(process.execPath, [entry], { env: { PATH: process.env.PATH, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  const exited = new Promise((resolve) => child.on('exit', (code) => resolve(code)));
  return { child, exited, output: () => out };
}

async function waitForPort(process, ms = 45_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const port = process.output().match(/listening on 127\.0\.0\.1:(\d+)/)?.[1];
    if (port) return port;
    if (process.child.exitCode !== null) break;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`The server did not start: ${process.output()}`);
}

test('the real process starts on a file database, creates the first admin, serves logins and stops cleanly', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dslkit-smoke-'));
  const email = uniqueEmail('root');
  const password = strongPassword();
  const p = run({
    PORT: '0',
    DB_STORAGE: path.join(dir, 'nested', 'db.sqlite'),
    JWT_SECRET: randomSecret(),
    BCRYPT_ROUNDS: '4',
    ADMIN_EMAIL: email,
    ADMIN_PASSWORD: password,
  });
  try {
    const port = await waitForPort(p);
    assert.match(p.output(), /First administrator created/);
    const res = await fetch(`http://127.0.0.1:${port}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).user.role, 'admin');
  } finally {
    p.child.kill('SIGTERM');
    await p.exited;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the process refuses to start without a JWT secret and says why', async () => {
  const p = run({ PORT: '0', DB_STORAGE: ':memory:' });
  assert.equal(await p.exited, 1);
  assert.match(p.output(), /JWT_SECRET/);
});
test('the process serves the built website and account API on one origin', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dslkit-site-'));
  fs.writeFileSync(path.join(dir, 'index.html'), '<h1>DSLKit</h1>');
  const p = run({ PORT: '0', DB_STORAGE: ':memory:', JWT_SECRET: randomSecret(), SITE_ROOT: dir });
  try {
    const port = await waitForPort(p);
    const base = `http://127.0.0.1:${port}`;
    const page = await fetch(base);
    assert.equal(await page.text(), '<h1>DSLKit</h1>');
    assert.ok(page.headers.get('content-security-policy'));
    assert.deepEqual(await (await fetch(`${base}/api/health`)).json(), { status: 'ok', mail: false });
    assert.equal((await fetch(`${base}/api/notations`)).status, 200);
  } finally {
    p.child.kill('SIGTERM');
    await p.exited;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
