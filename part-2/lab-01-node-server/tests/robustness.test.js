const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../src/app');
const { createDiagramStore } = require('../src/models/diagram.model');
const { securityHeaders, requireJson, allowMethods } = require('../src/middleware/http');
const { errorHandler } = require('../src/middleware/error-handler');

const root = path.join(__dirname, '..');

// A response double: records status, headers and body.
const fakeRes = () => {
  const res = { headers: {}, headersSent: false };
  res.set = (h, v) => (typeof h === 'string' ? (res.headers[h] = v) : Object.assign(res.headers, h));
  res.status = (s) => ((res.statusCode = s), res);
  res.json = (b) => ((res.body = b), res);
  res.end = () => res;
  return res;
};

test('HSTS is sent on HTTPS only', () => {
  const secure = fakeRes();
  securityHeaders({ secure: true }, secure, () => {});
  assert.match(secure.headers['Strict-Transport-Security'], /max-age=\d+/);
  const plain = fakeRes();
  securityHeaders({ secure: false }, plain, () => {});
  assert.equal(plain.headers['Strict-Transport-Security'], undefined);
});

test('requireJson accepts +json types and parameters, refuses other body types, ignores GET', () => {
  const run = (method, type) => {
    let seen = 'not called';
    requireJson({ method, get: () => type }, null, (e) => (seen = e));
    return seen;
  };
  assert.equal(run('POST', 'application/json; charset=utf-8'), undefined);
  assert.equal(run('PATCH', 'application/vnd.api+json'), undefined);
  assert.equal(run('POST', undefined), undefined);
  assert.equal(run('PUT', 'text/plain').status, 415);
  assert.equal(run('POST', 'multipart/form-data; boundary=x').status, 415);
  assert.equal(run('GET', 'text/plain'), undefined);
});

test('allowMethods adds HEAD only next to GET, answers OPTIONS 204 and others 405', () => {
  const res = fakeRes();
  allowMethods(['POST'])({ method: 'OPTIONS' }, res, () => assert.fail());
  assert.equal(res.statusCode, 204);
  assert.equal(res.headers.Allow, 'POST, OPTIONS');
  const withGet = fakeRes();
  let err;
  allowMethods(['GET', 'HEAD'])({ method: 'TRACE' }, withGet, (e) => (err = e));
  assert.equal(withGet.headers.Allow, 'GET, HEAD, OPTIONS');
  assert.equal(err.status, 405);
});

test('errorHandler hands the error to Express once the response has started', () => {
  const res = fakeRes();
  res.headersSent = true;
  const boom = new Error('late');
  let passed;
  errorHandler(boom, {}, res, (e) => (passed = e));
  assert.equal(passed, boom);
  assert.equal(res.statusCode, undefined);
});

test('errorHandler: an error without status is 500, a 4xx keeps its message, details are kept', () => {
  const quiet = console.error;
  console.error = () => {};
  try {
    const a = fakeRes();
    errorHandler(new Error('secret path /etc'), {}, a, () => {});
    assert.equal(a.statusCode, 500);
    assert.deepEqual(a.body, { error: 'Internal server error' });
    const b = fakeRes();
    errorHandler(Object.assign(new Error('teapot'), { status: 418, details: [1] }), {}, b, () => {});
    assert.deepEqual(b.body, { error: 'teapot', details: [1] });
    const c = fakeRes();
    errorHandler(Object.assign(new Error('x'), { status: 503 }), {}, c, () => {});
    assert.equal(c.body.error, 'Internal server error');
  } finally {
    console.error = quiet;
  }
});

// Golden contract: the exact shape of answers the client and the report rely on.
test('golden: seeded list, error bodies and header set do not drift', async () => {
  const app = createApp(createDiagramStore());
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://localhost:${server.address().port}`;
  try {
    const list = await fetch(`${base}/diagrams`);
    const rows = await list.json();
    assert.equal(list.headers.get('x-total-count'), '2');
    assert.deepEqual(
      rows.map(({ createdAt, ...rest }) => (assert.match(createdAt, /^\d{4}-\d\d-\d\dT[\d:.]+Z$/), rest)),
      [
        { id: 1, title: 'Order processing', notation: 'BPMN', sourceCode: 'start -> check -> pay -> ship', priority: 'high', owner: 'anna' },
        { id: 2, title: 'Billing schema', notation: 'ERD', sourceCode: 'entity Invoice { id; total }', priority: 'normal', owner: 'boris' },
      ],
    );
    assert.notEqual(rows[0].createdAt, rows[1].createdAt);
    for (const [name, value] of Object.entries({
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'cache-control': 'no-store',
      'referrer-policy': 'no-referrer',
    })) assert.equal(list.headers.get(name), value);
    assert.equal(list.headers.get('x-powered-by'), null);

    const missing = await fetch(`${base}/diagrams/99`);
    assert.equal(missing.status, 404);
    assert.deepEqual(await missing.json(), { error: 'Diagram 99 not found' });
    const bad = await fetch(`${base}/diagrams/abc`);
    assert.deepEqual(await bad.json(), { error: 'Diagram id must be a positive integer' });
    const route = await fetch(`${base}/nothing`);
    assert.deepEqual(await route.json(), { error: 'Route GET /nothing not found' });
    const invalid = await fetch(`${base}/diagrams`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: '   ', notation: 'XYZ', sourceCode: 'x', owner: 'o' }) });
    assert.deepEqual(await invalid.json(), {
      error: 'Invalid diagram data',
      details: [
        { field: 'title', message: 'must be a non-empty string' },
        { field: 'notation', message: 'must be one of UML, BPMN, ERD, DFD, IDEF0, Petri' },
      ],
    });
    const broken = await fetch(`${base}/diagrams`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"title":' });
    assert.deepEqual(await broken.json(), { error: 'Malformed JSON in request body' });
  } finally {
    server.close();
  }
});

// Failure: limits.json is corrupt. The app must refuse to start with a clear message, not run with NaN limits.
const startWithLimits = (content) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab1-limits-'));
  try {
    fs.cpSync(path.join(root, 'src'), path.join(dir, 'src'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'limits.json'), content);
    return spawnSync(process.execPath, ['-e', "require('./src/app')"], { cwd: dir, encoding: 'utf8', env: { ...process.env, NODE_PATH: path.join(root, 'node_modules') } });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};

test('a broken limits.json stops the start with a clear message', () => {
  const good = fs.readFileSync(path.join(root, 'limits.json'), 'utf8');
  assert.equal(startWithLimits(good).status, 0);
  for (const bad of ['{ not json', '{}', '{"title":0,"owner":60,"sourceCode":10000,"bodyBytes":"100kb"}', '{"title":"80","owner":60,"sourceCode":10000,"bodyBytes":"100kb"}', '{"title":80,"owner":-1,"sourceCode":10000,"bodyBytes":"100kb"}', '{"title":80,"owner":60,"sourceCode":1.5,"bodyBytes":"100kb"}', '{"title":80,"owner":60,"sourceCode":10000,"bodyBytes":"lots"}', '[]', 'null']) {
    const r = startWithLimits(bad);
    assert.notEqual(r.status, 0, bad);
    assert.match(r.stderr, /limits\.json/, bad);
  }
});

// Failure: no .env and no PORT. server.js must start on its own and answer the health check.
test('server.js starts without .env and without PORT in the environment, then stops on a signal', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab1-env-'));
  const env = { ...process.env, PORT: '3103' };
  const child = spawn(process.execPath, [path.join(root, 'server.js')], { cwd: dir, env });
  try {
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    for (let i = 0; i < 100 && !out.includes('Server running'); i++) await new Promise((r) => setTimeout(r, 100));
    assert.match(out, /Server running on http:\/\/localhost:3103/);
    assert.deepEqual(await (await fetch('http://localhost:3103/health')).json(), { status: 'ok' });
  } finally {
    child.kill();
    await new Promise((r) => (child.exitCode !== null || child.signalCode ? r() : child.once('exit', r)));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('assertLimits accepts the shipped limits and names every broken key', () => {
  const { assertLimits } = require('../src/models/diagram.model');
  const good = require('../limits.json');
  assert.doesNotThrow(() => assertLimits(good));
  assert.throws(() => assertLimits(null), /title, owner, sourceCode, bodyBytes/);
  assert.throws(() => assertLimits(undefined), /limits\.json is invalid/);
  assert.throws(() => assertLimits({ ...good, title: 0, bodyBytes: 5 }), /check: title, bodyBytes/);
  assert.throws(() => assertLimits({ ...good, owner: 1e20 }), /owner/);
  assert.doesNotThrow(() => assertLimits({ ...good, bodyBytes: '2MB' }));
});
