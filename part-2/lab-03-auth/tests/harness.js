const { createApp } = require('../src/app');
const { createModels } = require('../src/models');
const { createTempDatabase } = require('./helpers');

const SECRET = 'test-secret-test-secret-test-secret-123';
const PASSWORD = 'correct horse 42';
// Four rounds keep bcrypt fast enough for tests.
// The rate limits are high here so ordinary tests are never throttled; the security tests start their own server with small ones.
const SETTINGS = { jwtSecret: SECRET, bcryptRounds: 4, generalRateMax: 1000000, loginRateMax: 10000, registerRateMax: 10000, resetRateMax: 10000, refreshRateMax: 10000, loginMaxAttempts: 10000 };

// Starts the real app on a free port over a migrated temporary SQLite database.
const startServer = async (settings = {}) => {
  const db = createTempDatabase();
  db.cli('db:migrate');
  const models = createModels(db.config);
  // The mailer of the tests keeps the messages in a list, so a test can read the reset token the way a user reads the mail.
  const outbox = [];
  const mailer = async (message) => outbox.push(message);
  const server = createApp(models, { ...SETTINGS, mailer, ...settings }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://localhost:${server.address().port}`;

  const call = async (method, path, { body, token, raw, headers = {} } = {}) => {
    const sent = { ...headers };
    if (body !== undefined && method !== 'GET') sent['Content-Type'] = 'application/json';
    if (token) sent.Authorization = `Bearer ${token}`;
    const res = await fetch(base + path, { method, headers: sent, body: raw ?? (body === undefined || method === 'GET' ? undefined : JSON.stringify(body)) });
    const text = await res.text();
    return { res, body: text ? JSON.parse(text) : undefined };
  };

  // Registers the user, optionally sets the role directly in the database, logs in and returns the token.
  const tokenFor = async (email, role = 'user') => {
    await call('POST', '/auth/register', { body: { email, password: PASSWORD } });
    if (role !== 'user') await models.User.update({ role }, { where: { email } });
    return (await call('POST', '/auth/login', { body: { email, password: PASSWORD } })).body.token;
  };

  const close = async () => {
    // Row updates of the request log still run after a response, so they get a moment before the database closes.
    await new Promise((resolve) => setTimeout(resolve, 150));
    server.close();
    await models.sequelize.close();
    db.cleanup();
  };

  return { models, call, tokenFor, close, outbox, port: server.address().port };
};

// The parts of an error answer that depend on the case; code, message and requestId are checked in journal.test.js.
const shown = ({ code: _code, message: _message, requestId: _id, ...rest }) => rest;

module.exports = { shown, startServer, SECRET, PASSWORD };
