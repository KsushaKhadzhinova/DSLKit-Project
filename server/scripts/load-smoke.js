'use strict';
// Load smoke (AR18): starts the server in this process on a throw-away PostgreSQL database and drives a short load at it over HTTP.
// Only the local server is ever loaded: the address is always 127.0.0.1 and the port is chosen by the system.
// Run: DATABASE_URL=postgres://... node scripts/load-smoke.js   (LOAD_CLIENTS, LOAD_SECONDS, LOAD_P95_MS change the defaults)
const crypto = require('node:crypto');

const DEFAULTS = { clients: 50, seconds: 30, p95Ms: 1500 };

// p-th percentile (0..100) of a list of numbers, nearest-rank; 0 for an empty list.
function percentile(values, p) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)];
}

// One line per step plus the verdict: the run fails on any 5xx, any failed request or a p95 over the limit.
function summarize(samples, p95Limit) {
  const steps = {};
  for (const s of samples) (steps[s.step] ??= []).push(s);
  const rows = Object.entries(steps).map(([step, list]) => ({
    step,
    count: list.length,
    p50: percentile(
      list.map((s) => s.ms),
      50,
    ),
    p95: percentile(
      list.map((s) => s.ms),
      95,
    ),
    serverErrors: list.filter((s) => s.status >= 500).length,
    failed: list.filter((s) => s.status === 0 || (s.status >= 400 && s.status < 500)).length,
  }));
  const p95 = percentile(
    samples.map((s) => s.ms),
    95,
  );
  const problems = [];
  const errors = rows.reduce((n, r) => n + r.serverErrors, 0);
  const failed = rows.reduce((n, r) => n + r.failed, 0);
  if (samples.length === 0) problems.push('no requests were made');
  if (errors > 0) problems.push(`${errors} responses with a 5xx status`);
  if (failed > 0) problems.push(`${failed} requests failed (network error or 4xx)`);
  if (p95 > p95Limit) problems.push(`p95 ${p95} ms is over the limit ${p95Limit} ms`);
  return { rows, total: samples.length, p95, ok: problems.length === 0, problems };
}

const intEnv = (name, fallback) => {
  const n = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(n) || n < 1) throw new Error(`${name} must be a positive integer`);
  return n;
};

async function createDatabaseFor(baseUrl) {
  const { Client } = require('pg');
  const name = `dslkit_load_${crypto.randomBytes(6).toString('hex')}`;
  const admin = new Client({ connectionString: baseUrl });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  await admin.end();
  const url = new URL(baseUrl);
  url.pathname = `/${name}`;
  const drop = async () => {
    const c = new Client({ connectionString: baseUrl });
    await c.connect();
    await c.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await c.end();
  };
  return { url: url.toString(), drop };
}

async function main() {
  const adminUrl = process.env.DATABASE_URL || process.env.TEST_PG_URL;
  if (!adminUrl) throw new Error('DATABASE_URL (an admin connection string of a PostgreSQL server) is required');
  const clients = intEnv('LOAD_CLIENTS', DEFAULTS.clients);
  const seconds = intEnv('LOAD_SECONDS', DEFAULTS.seconds);
  const p95Limit = intEnv('LOAD_P95_MS', DEFAULTS.p95Ms);

  const { createApp } = require('../src/app');
  const { loadConfig } = require('../src/config');
  const { createDatabase } = require('../src/db');
  const pg = await createDatabaseFor(adminUrl);
  const high = 1_000_000;
  const config = loadConfig(
    {
      NODE_ENV: 'test',
      DATABASE_URL: pg.url,
      JWT_SECRET: crypto.randomBytes(24).toString('hex'),
      BCRYPT_ROUNDS: process.env.LOAD_BCRYPT_ROUNDS || '6',
    },
    {
      // One machine is one address: the per-address limits would stop the run, they are tested elsewhere.
      loginRateMax: high,
      loginFailedPerIpMax: high,
      registerRateMax: high,
      refreshRateMax: high,
      generalRateMax: high,
      projectsPerDay: high,
      projectsPerUser: high,
    },
  );
  const db = await createDatabase(config);
  const letters = new Map();
  const silent = { error() {}, info() {} };
  const mailer = {
    sendEmailConfirmation: async (mail) => void letters.set(mail.to, new URL(mail.link).hash.replace('#token=', '')),
    sendRegistrationNotice: async () => {},
    sendPasswordReset: async () => {},
    sendProjectInvitation: async () => {},
  };
  const { app } = createApp({ config, db, logger: silent, mailer });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;

  const samples = [];
  async function call(step, method, path, { token, body } = {}) {
    const headers = {};
    if (token) headers.authorization = `Bearer ${token}`;
    if (body !== undefined) headers['content-type'] = 'application/json';
    const started = performance.now();
    let status = 0;
    let json = null;
    try {
      const res = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      status = res.status;
      json = await res.json().catch(() => null);
    } catch {
      status = 0;
    }
    samples.push({ step, status, ms: Math.round(performance.now() - started) });
    return { status, json };
  }

  let stop = false;
  async function client(index) {
    const email = `load${index}-${crypto.randomBytes(3).toString('hex')}@example.test`;
    const password = `Aa1-${crypto.randomBytes(9).toString('hex')}`;
    await call('register', 'POST', '/api/auth/register', { body: { email, displayName: `Load ${index}` } });
    const confirmed = await call('confirm', 'POST', '/api/auth/confirm-email', { body: { token: letters.get(email), password } });
    if (!confirmed.json?.accessToken) return;
    while (!stop) {
      const login = await call('login', 'POST', '/api/auth/login', { body: { email, password } });
      const token = login.json?.accessToken;
      if (!token) continue;
      const created = await call('create', 'POST', '/api/projects', {
        token,
        body: { title: `Load ${index}`, notation: 'flowchart', source: 'flow\n  start -> end\n' },
      });
      const id = created.json?.project?.id;
      if (id) await call('read', 'GET', `/api/projects/${id}`, { token });
      await call('list', 'GET', '/api/projects', { token });
    }
  }

  const timer = setTimeout(() => {
    stop = true;
  }, seconds * 1000);
  await Promise.all(Array.from({ length: clients }, (_, i) => client(i)));
  clearTimeout(timer);

  server.closeAllConnections?.();
  await new Promise((resolve) => server.close(resolve));
  await db.sequelize.close();
  await pg.drop();

  const result = summarize(samples, p95Limit);
  console.log(`Load smoke: ${clients} clients, ${seconds} s, ${result.total} requests, p95 ${result.p95} ms (limit ${p95Limit} ms)`);
  console.table(result.rows);
  if (!result.ok) {
    for (const p of result.problems) console.error(`FAIL: ${p}`);
    process.exitCode = 1;
  } else console.log('OK');
}

if (require.main === module)
  main().catch((err) => {
    console.error(`Load smoke failed: ${err.message}`);
    process.exit(1);
  });

module.exports = { percentile, summarize };
