const test = require('node:test');
const assert = require('node:assert/strict');
const { cpSync, mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { createApp } = require('../src/app');
const { createModels } = require('../src/models');
const { createRequestLogger } = require('../src/middleware/request-log');
const { securityHeaders, requireJson, allowMethods } = require('../src/middleware/http');
const { errorHandler, isDbUnavailable } = require('../src/middleware/error-handler');
const { createTempDatabase } = require('./helpers');

const BODY = { title: 'Log check', notation: 'UML', sourceCode: 'a -> b', owner: 'tester' };

// The log is mandatory: when it cannot be written, the request ends with 500 and the logged action must not happen.
const withServer = async (run) => {
  const db = createTempDatabase();
  db.cli('db:migrate');
  const models = createModels({ dialect: 'sqlite', storage: db.storage, logging: false });
  const server = createApp(models, { limit: 1_000_000 }).listen(0);
  await new Promise((done) => server.once('listening', done));
  const send = (method, path, body) =>
    fetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body && JSON.stringify(body),
    });
  try {
    await run({ models, send });
  } finally {
    server.close();
    await models.sequelize.close();
    db.cleanup();
  }
};

test('a broken log table gives 500 and neither creates, changes nor deletes anything', async (t) => {
  await withServer(async ({ models, send }) => {
    const kept = await models.Diagram.create(BODY);
    await models.sequelize.getQueryInterface().dropTable('RequestLogs');
    t.mock.method(console, 'error', () => {});
    const attempts = [
      ['POST', '/diagrams', BODY],
      ['PUT', `/diagrams/${kept.id}`, { ...BODY, title: 'changed' }],
      ['PATCH', `/diagrams/${kept.id}`, { title: 'changed' }],
      ['DELETE', `/diagrams/${kept.id}`],
      ['POST', '/projects', { name: 'never' }],
    ];
    for (const [method, path, body] of attempts) {
      const response = await send(method, path, body);
      assert.equal(response.status, 500, `${method} ${path}`);
      assert.deepEqual(await response.json(), { error: 'Internal server error' });
    }
    assert.equal(await models.Diagram.count(), 1);
    assert.equal((await models.Diagram.findByPk(kept.id)).title, BODY.title);
    assert.equal(await models.Project.count(), 0);
    assert.ok(console.error.mock.calls.length >= attempts.length, 'every failure is reported to the administrator');
  });
});

test('a response status that cannot be added to the log row is reported, not thrown', async (t) => {
  t.mock.method(console, 'error', () => {});
  let finish;
  const RequestLog = {
    create: async (row) => {
      assert.equal(row.ip, 'unknown');
      return { update: async () => Promise.reject(new Error('read only')) };
    },
  };
  await createRequestLogger({ RequestLog })({ method: 'GET', path: '/x' }, { statusCode: 200, on: (_event, handler) => (finish = handler) }, () => {});
  finish();
  await new Promise((done) => setImmediate(done));
  assert.match(console.error.mock.calls[0].arguments[0], /response status/);
});

test('HSTS is sent on HTTPS only and a request without Content-Type passes to the validators', () => {
  const headers = (secure) => {
    let sent;
    securityHeaders({ secure }, { set: (name, value) => (sent = typeof name === 'string' ? { ...sent, [name]: value } : { ...name }) }, () => {});
    return sent;
  };
  assert.match(headers(true)['Strict-Transport-Security'], /max-age=/);
  assert.equal(headers(false)['Strict-Transport-Security'], undefined);
  let passed;
  requireJson({ method: 'POST', get: () => undefined }, {}, (error) => (passed = error ?? true));
  assert.equal(passed, true);
});

test('an error after the response has started goes back to Express, and errors without a message are not an outage', () => {
  const error = new Error('late');
  let passed;
  errorHandler(error, {}, { headersSent: true }, (e) => (passed = e));
  assert.equal(passed, error);
  assert.equal(isDbUnavailable({}), false);
  assert.equal(isDbUnavailable({ parent: { code: 'ECONNREFUSED' } }), true);
});

test('without arguments the models take the block of NODE_ENV, development by default', async () => {
  const saved = { ...process.env };
  try {
    process.env.DATABASE_URL = '';
    process.env.SQLITE_STORAGE = ':memory:';
    for (const environment of [undefined, 'test']) {
      if (environment) process.env.NODE_ENV = environment;
      else delete process.env.NODE_ENV;
      const { sequelize } = createModels();
      assert.equal(sequelize.getDialect(), 'sqlite');
      await sequelize.close();
    }
  } finally {
    process.env = saved;
  }
});

test('a damaged limits.json stops the start with an error that names the file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dslkit-limits-'));
  try {
    cpSync(resolve(__dirname, '..', 'src', 'models', 'diagram.constants.js'), join(dir, 'src', 'models', 'diagram.constants.js'));
    writeFileSync(join(dir, 'limits.json'), '{ "title": 80,');
    assert.throws(() => require(join(dir, 'src', 'models', 'diagram.constants.js')), /limits\.json/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Allow lists HEAD only when GET is supported', () => {
  let allow;
  allowMethods(['DELETE'])({ method: 'OPTIONS' }, { set: (_name, value) => (allow = value), status: () => ({ end: () => {} }) }, () => {});
  assert.equal(allow, 'DELETE, OPTIONS');
});

test('a connection string from the environment builds a PostgreSQL connection', async () => {
  const saved = { ...process.env };
  try {
    process.env.DATABASE_URL = 'postgres://u:p@127.0.0.1:1/d';
    const { sequelize } = createModels({ use_env_variable: 'DATABASE_URL', dialect: 'postgres', logging: false });
    assert.equal(sequelize.getDialect(), 'postgres');
    await sequelize.close();
  } finally {
    process.env = saved;
  }
});
