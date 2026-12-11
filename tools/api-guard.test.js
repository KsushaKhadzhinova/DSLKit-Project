import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { createAiHandler } from './ai-api.js';
import { API_RATE_MAX, API_RATE_WINDOW_MS, clientAddress } from './api-guard.js';
import { staticServer } from './server.js';

const root = mkdtempSync(join(tmpdir(), 'guard-'));
writeFileSync(join(root, 'index.html'), '<h1>home</h1>');
const servers = [];
after(() => servers.forEach((server) => server.close()));

const start = async ({ authorize, trust } = {}) => {
  const lines = [];
  const clock = { time: 0 };
  const accountApi = (req, res) => res.end('account');
  accountApi.get = () => trust;
  const ai = createAiHandler({ env: {}, authorize });
  const server = staticServer(root, undefined, accountApi, ai, { now: () => clock.time, logger: { log: (line) => lines.push(JSON.parse(line)) } });
  servers.push(server);
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (path, headers = {}) =>
    fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ source: 'diagram dfd' }) });
  return { call, lines, clock };
};
const remote = { 'X-Forwarded-For': '203.0.113.7' };

test('render and validate of a public server are limited per client and logged without the source', async () => {
  const { call, lines, clock } = await start({ trust: (_address, hop) => hop === 0 });
  assert.equal((await call('/api/validate?token=secret', remote)).status, 200);
  for (let i = 1; i < API_RATE_MAX; i += 1) await (await call('/api/render', remote)).text();
  const refused = await call('/api/render', remote);
  assert.equal(refused.status, 429);
  assert.equal(refused.headers.get('retry-after'), String(API_RATE_WINDOW_MS / 1000));
  assert.ok(refused.headers.get('content-security-policy'));
  assert.equal((await call('/api/validate', { 'X-Forwarded-For': '203.0.113.8' })).status, 200);
  clock.time = API_RATE_WINDOW_MS;
  assert.equal((await call('/api/validate', remote)).status, 200);
  assert.deepEqual(lines[0], { method: 'POST', path: '/api/validate', status: 200, userId: null, durationMs: 0 });
  assert.ok(lines.some((line) => line.status === 429));
});

test('the outside drawing proxy needs an account, also when the path is written with dots', async () => {
  const authorize = async (req) => {
    if (req.headers.authorization === 'Bearer broken') throw new Error('database');
    return req.headers.authorization === 'Bearer good' ? 5 : null;
  };
  const { call, lines } = await start({ authorize });
  for (const headers of [remote, { ...remote, Authorization: 'Bearer broken' }]) {
    assert.equal((await call('/api/external/mermaid', headers)).status, 401);
  }
  // An unknown language is answered by the API itself, so no outside service is called here.
  assert.equal((await call('/api/external/unknown', { ...remote, Authorization: 'Bearer good' })).status, 404);
  assert.equal(lines.at(-1).userId, 5);
  assert.equal((await call('/api/external/unknown')).status, 404);
});

test('without a check of accounts the proxy is closed to remote visitors', async () => {
  const { call } = await start();
  assert.equal((await call('/api/external/mermaid', remote)).status, 401);
});

test('the client address follows only trusted proxies', () => {
  const req = { socket: { remoteAddress: '10.0.0.1' }, headers: { 'x-forwarded-for': '1.1.1.1, 2.2.2.2' } };
  assert.equal(clientAddress(req), '10.0.0.1');
  assert.equal(
    clientAddress(req, (_address, hop) => hop === 0),
    '2.2.2.2',
  );
  assert.equal(
    clientAddress(req, () => true),
    '1.1.1.1',
  );
});
