'use strict';
const crypto = require('node:crypto');
const { createApp } = require('../src/app');
const { loadConfig } = require('../src/config');
const { createDatabase } = require('../src/db');

// With TEST_PG_URL (an admin connection string) every test server gets its own throw-away PostgreSQL database.
async function pgDatabase() {
  if (!process.env.TEST_PG_URL) throw new Error('TEST_PG_URL is required: the tests run on PostgreSQL (see server/README.md, "Tests")');
  const { Client } = require('pg');
  const name = `dslkit_t_${crypto.randomBytes(6).toString('hex')}`;
  const admin = new Client({ connectionString: process.env.TEST_PG_URL });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  await admin.end();
  const url = new URL(process.env.TEST_PG_URL);
  url.pathname = `/${name}`;
  const drop = async () => {
    const c = new Client({ connectionString: process.env.TEST_PG_URL });
    await c.connect();
    await c.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await c.end();
  };
  return { url: url.toString(), drop };
}

// Every secret and password is generated per run, nothing sensitive is a literal.
const randomSecret = () => crypto.randomBytes(24).toString('hex');
const strongPassword = () => `Aa1-${crypto.randomBytes(9).toString('hex')}`;
let counter = 0;
const uniqueEmail = (prefix = 'user') => `${prefix}${++counter}-${crypto.randomBytes(3).toString('hex')}@example.test`;

const HIGH_LIMITS = {
  loginRateMax: 100000,
  loginFailedPerIpMax: 100000,
  registerRateMax: 100000,
  refreshRateMax: 100000,
  generalRateMax: 100000,
  invitationRateMax: 100000,
  commentRateMax: 100000,
  billingRateMax: 100000,
  projectsPerDay: 100000,
  passwordResetRequestRateMax: 100000,
  passwordResetConfirmRateMax: 100000,
};

async function startServer({ env = {}, limits = {}, mailer, billingFetch, logger, readyTimeoutMs, failInvitations = false, jobHandlers, jobOptions } = {}) {
  const mails = [];
  const letters = [];
  const clock = {
    now: 1_800_000_000_000,
    advance(ms) {
      this.now += ms;
    },
  };
  const pg = await pgDatabase();
  const config = loadConfig(
    {
      NODE_ENV: 'test',
      DATABASE_URL: pg.url,
      JWT_SECRET: randomSecret(),
      CORS_ORIGINS: 'http://localhost:5173,http://127.0.0.1:5173',
      BCRYPT_ROUNDS: '4',
      ...env,
    },
    { ...HIGH_LIMITS, ...limits },
  );
  const db = await createDatabase(config);
  const capture = {
    sendPasswordReset: async (mail) => void mails.push(mail),
    sendEmailConfirmation: async (mail) => void letters.push({ ...mail, kind: 'confirm' }),
    sendRegistrationNotice: async (mail) => void letters.push({ ...mail, kind: 'notice' }),
    sendCommentNotice: async (mail) => void letters.push({ ...mail, kind: 'comment' }),
    sendProjectInvitation: async (mail) => {
      if (failInvitations) throw new Error('down');
      letters.push({ ...mail, kind: 'invite' });
    },
  };
  const { app, jobs, quotaFor, confirmed } = createApp({
    config,
    db,
    now: () => clock.now,
    logger: logger ?? { error() {}, info() {} },
    mailer: mailer ?? capture,
    billingFetch,
    readyTimeoutMs,
    jobHandlers,
    jobOptions,
  });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;

  async function api(method, path, { token, body, headers = {}, raw } = {}) {
    const init = { method, headers: { ...headers } };
    if (token) init.headers.authorization = `Bearer ${token}`;
    if (raw !== undefined) init.body = raw;
    else if (body !== undefined) {
      init.headers['content-type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    const res = await fetch(base + path, init);
    const text = await res.text();
    let json;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { status: res.status, body: json, text, headers: res.headers };
  }

  // The token in the link of the last confirmation letter sent to the address.
  const confirmToken = (email) => {
    const mail = letters.findLast((m) => m.kind === 'confirm' && m.to === email);
    return new URL(mail.link).hash.replace('#token=', '');
  };

  // Registers through the API and confirms the address; elevated roles are set in the database like an admin would.
  async function signup(role = 'user', name = 'Test User') {
    const email = uniqueEmail(role);
    const password = strongPassword();
    const registered = await api('POST', '/api/auth/register', { body: { email, displayName: name } });
    if (registered.status !== 202) throw new Error(`signup failed: ${registered.status} ${registered.text}`);
    const res = await api('POST', '/api/auth/confirm-email', { body: { token: confirmToken(email), password } });
    if (res.status !== 200) throw new Error(`confirm failed: ${res.status} ${res.text}`);
    if (role !== 'user') await db.User.update({ role }, { where: { id: res.body.user.id } });
    return { id: res.body.user.id, email, password, role, token: res.body.accessToken, refreshToken: res.body.refreshToken };
  }

  const close = async () => {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    await db.sequelize.close().catch(() => {});
    if (pg) await pg.drop();
  };
  return { api, app, base, clock, config, db, jobs, mails, letters, quotaFor, confirmed, signup, confirmToken, close };
}

const validProject = (over = {}) => ({ title: 'Flow', description: 'demo', notation: 'flowchart', source: 'a -> b', visibility: 'private', ...over });

module.exports = { pgDatabase, startServer, strongPassword, randomSecret, uniqueEmail, validProject };
