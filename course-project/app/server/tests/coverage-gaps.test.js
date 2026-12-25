const test = require('node:test');
const assert = require('node:assert/strict');
const { ForeignKeyConstraintError } = require('sequelize');
const { createCommentsController } = require('../src/controllers/comments.controller');
const { createModels } = require('../src/models');
const { defineUser } = require('../src/models/user');

const makeRes = () => {
  const res = { statusCode: 200 };
  res.status = (code) => ((res.statusCode = code), res);
  res.location = () => res;
  res.json = (body) => ((res.body = body), res);
  return res;
};

const makeController = (createError) =>
  createCommentsController({
    Diagram: { findByPk: async () => ({ id: 1 }) },
    Comment: {
      create: async () => {
        throw createError;
      },
    },
  });

const request = { diagramId: 7, commentFields: { text: 'hi' }, user: { id: 1 } };

test('create: a foreign key error on insert is answered as a missing diagram', async () => {
  let passed;
  await makeController(new ForeignKeyConstraintError({})).create(request, makeRes(), (err) => (passed = err));
  assert.equal(passed.status, 404);
  assert.match(passed.message, /Diagram 7 not found/);
});

test('create: any other error on insert is rethrown', async () => {
  const boom = new Error('boom');
  await assert.rejects(
    makeController(boom).create(request, makeRes(), () => {}),
    boom,
  );
});

test('createModels reads the connection url from the variable the config names', async () => {
  process.env.DSLKIT_TEST_DB_URL = 'sqlite::memory:';
  const { sequelize } = createModels({ use_env_variable: 'DSLKIT_TEST_DB_URL', logging: false });
  assert.equal(sequelize.getDialect(), 'sqlite');
  await sequelize.close();
  delete process.env.DSLKIT_TEST_DB_URL;
});

test('createModels falls back to the development config when no config is given', async () => {
  const saved = { env: process.env.NODE_ENV, storage: process.env.SQLITE_STORAGE };
  delete process.env.NODE_ENV;
  process.env.SQLITE_STORAGE = ':memory:';
  try {
    const { sequelize } = createModels();
    assert.ok(sequelize);
    await sequelize.close();
  } finally {
    if (saved.env !== undefined) process.env.NODE_ENV = saved.env;
    if (saved.storage === undefined) delete process.env.SQLITE_STORAGE;
    else process.env.SQLITE_STORAGE = saved.storage;
  }
});

test('User: a non-string email is stored as given, a string is trimmed and lowercased, the hash stays hidden', () => {
  const { sequelize, User } = createModels({ dialect: 'sqlite', storage: ':memory:', logging: false });
  assert.equal(User.build({ email: '  A@B.Com ' }).email, 'a@b.com');
  assert.equal(User.build({ email: 42 }).email, 42);
  const user = User.build({ id: 1, email: 'a@b.com', passwordHash: 'secret', role: 'user' });
  assert.equal('passwordHash' in user.toPublic(), false);
  assert.equal(JSON.stringify(user).includes('secret'), false);
  assert.equal(typeof defineUser, 'function');
  return sequelize.close();
});

const { createTagsController } = require('../src/controllers/tags.controller');
const { errorHandler } = require('../src/middleware/error-handler');
const { securityHeaders } = require('../src/middleware/http');
const { createRateLimiter } = require('../src/middleware/rate-limit');
const { createRequestLogger } = require('../src/middleware/request-log');
const { EventEmitter } = require('node:events');

test('tags list: a tag that no diagram uses is counted as 0', async () => {
  const controller = createTagsController({
    Tag: { findAndCountAll: async () => ({ count: 1, rows: [{ id: 5, toJSON: () => ({ id: 5, name: 'x' }) }] }) },
    DiagramTag: { findAll: async () => [] },
    Diagram: {},
  });
  const res = makeRes();
  res.set = () => res;
  await controller.list({ query: {} }, res, () => {});
  assert.deepEqual(res.body, [{ id: 5, name: 'x', diagrams: 0 }]);
});

test('tags update: an error that is not a unique violation is rethrown', async () => {
  const boom = new Error('boom');
  const controller = createTagsController({
    Tag: { findByPk: async () => ({ update: async () => Promise.reject(boom) }) },
    DiagramTag: {},
    Diagram: {},
  });
  await assert.rejects(
    controller.update({ tagId: 1, tagFields: {} }, makeRes(), () => {}),
    boom,
  );
});

test('errorHandler hands the error to Express once the response has started', () => {
  const err = new Error('late');
  let passed;
  errorHandler(err, {}, { headersSent: true }, (e) => (passed = e));
  assert.equal(passed, err);
});

test('securityHeaders adds HSTS on a secure request', () => {
  const headers = {};
  const res = new EventEmitter();
  res.set = (k, v) => ((headers[k] = v), res);
  res.setHeader = (k, v) => ((headers[k.toLowerCase()] = v), res);
  res.getHeader = (k) => headers[k.toLowerCase()];
  res.removeHeader = (k) => delete headers[k.toLowerCase()];
  let called = false;
  securityHeaders({ secure: true, headers: {}, get: () => undefined }, res, () => (called = true));
  assert.ok(called);
  assert.match(String(headers['strict-transport-security']), /max-age=15552000/);
});

test('rate limiter: a request without an address shares the unknown bucket', () => {
  const limiter = createRateLimiter({ windowMs: 1000, max: 1, now: () => 0 });
  const results = [];
  limiter({}, {}, (e) => results.push(e));
  limiter({}, {}, (e) => results.push(e));
  assert.equal(results[0], undefined);
  assert.equal(results[1].status, 429);
});

test('request log: a failed status update is reported and does not throw', async () => {
  const res = new EventEmitter();
  res.statusCode = 200;
  const logged = [];
  const original = console.error;
  console.error = (...args) => logged.push(args.join(' '));
  try {
    const middleware = createRequestLogger({ RequestLog: { create: async () => ({ update: async () => Promise.reject(new Error('db down')) }) } });
    await middleware({ method: 'GET', path: '/x', ip: '1.1.1.1' }, res, () => {});
    res.emit('finish');
    await new Promise((resolve) => setImmediate(resolve));
  } finally {
    console.error = original;
  }
  assert.match(logged.join('\n'), /Cannot save the response status.*db down/);
});

test('request log: a request without an address is written as unknown', async () => {
  let row;
  const middleware = createRequestLogger({
    RequestLog: {
      create: async (fields) => ((row = fields), { update: async () => {} }),
    },
  });
  await middleware({ method: 'GET', path: '/x' }, new EventEmitter(), () => {});
  assert.equal(row.ip, 'unknown');
});

// The PUT/DELETE race test reaches these branches only when the timing allows it, so they are pinned here without any timing.
test('diagram controller: a diagram that is gone between the route check and the handler answers 404 for every method', async () => {
  const { createDiagramsController } = require('../src/controllers/diagrams.controller');
  const controller = createDiagramsController({ Diagram: { findByPk: async () => null } });
  for (const name of ['get', 'replace', 'update', 'remove']) {
    let error;
    await controller[name]({ diagramId: 7, user: { id: 1, role: 'admin' } }, {}, (e) => (error = e));
    assert.equal(error.status, 404, name);
  }
});
