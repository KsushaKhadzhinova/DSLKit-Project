import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServerApi } from '../../site/js/storage/server-api.js';
import { createSync } from '../../site/js/storage/server-sync.js';
import { createProjectStore } from '../../site/js/storage/projects.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';
import { createFakeServer } from './fake-server.js';

// Faults are injected only here, between the client and the fake server; no live address is touched.
const account = { email: 'a@example.test', password: 'Passw0rd-x', displayName: 'Ann' };
const OWNER = 'srv-resilience';
const only = (path) => (url) => new URL(url, 'http://x').pathname.replace(/^\/api/, '').startsWith(path);

const open = async (apiOptions = {}) => {
  const server = createFakeServer();
  const plan = { before: null, after: null };
  const fetchImpl = async (url, init) => {
    const early = plan.before ? await plan.before(url, init) : undefined;
    if (early !== undefined) return early;
    const response = await server.fetchImpl(url, init);
    return plan.after ? plan.after(response, url, init) : response;
  };
  const storage = createStorage(createMemoryBackend());
  const clock = { t: 1_700_000_000_000 };
  const now = () => clock.t;
  const api = createServerApi({ storage, fetchImpl, now, ...apiOptions });
  const registered = await api.register(account);
  assert.equal(registered.ok, true);
  const store = createProjectStore({ storage, now, owner: OWNER, unlimited: true });
  const sync = createSync({ api, store, storage, owner: OWNER, now });
  const save = (title, source, id) => store.save({ ...(id ? { id } : {}), title, notation: 'idef0', source });
  return { server, plan, api, store, sync, save, clock };
};

test('the answer of a save is lost after the server applied it: the retry adopts the revision, no false conflict, nothing is lost', async () => {
  for (const textStyle of [undefined, 'mono']) {
    const b = await open();
    const p = b.store.save({ title: 'Doc', notation: 'idef0', source: 'v1', ...(textStyle ? { textStyle } : {}) });
    b.sync.changed(p.id);
    assert.equal((await b.sync.flush()).ok, true);
    b.store.save({ id: p.id, title: 'Doc', notation: 'idef0', source: 'v2', ...(textStyle ? { textStyle } : {}) });
    b.sync.changed(p.id);
    b.plan.after = (response, url, init) => {
      if (init.method === 'PATCH') throw new TypeError('connection reset');
      return response;
    };
    const lost = await b.sync.flush();
    assert.equal(lost.error, 'offline');
    assert.equal(b.sync.pending(), 1, 'the save stays queued');
    assert.equal(b.server.projects[0].source, 'v2', 'the server did apply it');
    b.plan.after = null;
    assert.deepEqual(await b.sync.flush(), { ok: true, conflicts: [], rejected: [] });
    assert.equal(b.sync.pending(), 0);
    assert.equal(b.server.projects[0].rev, 2, 'not saved twice');
    // The taken-over revision is the base of the next save.
    b.store.save({ id: p.id, title: 'Doc', notation: 'idef0', source: 'v3', ...(textStyle ? { textStyle } : {}) });
    b.sync.changed(p.id);
    assert.deepEqual(await b.sync.flush(), { ok: true, conflicts: [], rejected: [] });
    assert.equal(b.server.projects[0].source, 'v3');
    assert.equal(b.server.projects[0].rev, 3);
  }
});

test('a real difference on the server is still a conflict when an answer was lost before', async () => {
  const b = await open();
  const p = b.save('Doc', 'v1');
  b.sync.changed(p.id);
  await b.sync.flush();
  await b.api.update(b.server.projects[0].id, { source: 'theirs' });
  b.save('Doc', 'mine', p.id);
  b.sync.changed(p.id);
  const result = await b.sync.flush();
  assert.equal(result.conflicts.length, 1);
  assert.equal(b.server.projects[0].source, 'theirs');
});

test('the answer of a creation is cut in the middle: the retry finds the project by its client id, no duplicate', async () => {
  const b = await open();
  const p = b.save('Once', 'v1');
  b.sync.changed(p.id);
  b.plan.after = (response, url, init) => (init.method === 'POST' && only('/projects')(url) ? new Response('{"project":{"id":"00', { status: 201 }) : response);
  assert.equal((await b.sync.flush()).error, 'offline');
  assert.equal(b.server.projects.length, 1);
  assert.equal(b.sync.pending(), 1);
  b.plan.after = null;
  assert.equal((await b.sync.flush()).ok, true);
  assert.equal(b.server.projects.length, 1, 'one project, not two');
  assert.equal(b.sync.pending(), 0);
});

test('500, 502, 503 and 504 while saving: a clear error, the save stays queued and the text stays local; the next try sends it', async () => {
  const cases = [
    [500, JSON.stringify({ error: { code: 'internal_error', message: 'x' } }), 'internal_error'],
    [503, JSON.stringify({ error: { code: 'service_unavailable', message: 'x' } }), 'service_unavailable'],
    [502, '<html><body>Bad Gateway</body></html>', 'offline'],
    [504, '<html><body>Gateway Timeout</body></html>', 'offline'],
  ];
  for (const [status, text, error] of cases) {
    const b = await open();
    const p = b.save('Keep', `text ${status}`);
    b.sync.changed(p.id);
    b.plan.before = (url) => (only('/projects')(url) ? new Response(text, { status }) : undefined);
    const result = await b.sync.flush();
    assert.equal(result.ok, false, String(status));
    assert.equal(result.error, error, String(status));
    assert.equal(b.sync.pending(), 1, 'kept in the queue');
    assert.equal(b.store.raw(p.id).source, `text ${status}`, 'the local text is intact');
    assert.equal(b.server.projects.length, 0);
    assert.equal(b.api.signedIn(), true, 'a server error does not end the session');
    b.plan.before = null;
    assert.equal((await b.sync.flush()).ok, true);
    assert.equal(b.server.projects.length, 1);
  }
});

test('a timeout and a body that stalls mid-answer are aborted; the client says offline and keeps the save', async () => {
  const b = await open({ projectTimeoutMs: 20 });
  const p = b.save('Slow', 'v1');
  b.sync.changed(p.id);
  const aborted = (signal) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));
  b.plan.before = (url, init) => (only('/projects')(url) ? aborted(init.signal) : undefined);
  assert.equal((await b.sync.flush()).error, 'offline');
  b.plan.before = (url, init) => (only('/projects')(url) ? { status: 200, ok: true, text: () => aborted(init.signal) } : undefined);
  assert.equal((await b.sync.flush()).error, 'offline');
  assert.equal(b.sync.pending(), 1);
  assert.equal(b.store.raw(p.id).source, 'v1');
  b.plan.before = null;
  assert.equal((await b.sync.flush()).ok, true);
  assert.equal(b.server.projects.length, 1);
});

test('a server error while refreshing the access token is not shown as an ended session', async () => {
  const b = await open();
  const down = (status, text) => (url) => (only('/auth/refresh')(url) ? new Response(text, { status }) : undefined);
  // The access token has run out: the refresh answers 500 (JSON) or 502 (a page of the proxy).
  b.clock.t += 3_600_000;
  b.plan.before = down(500, JSON.stringify({ error: { code: 'internal_error', message: 'x' } }));
  const error500 = await b.api.list();
  assert.equal(error500.error, 'internal_error');
  assert.equal(error500.status, 500);
  b.plan.before = down(502, '<html>Bad Gateway</html>');
  assert.equal((await b.api.list()).error, 'offline');
  assert.equal(b.api.signedIn(), true, 'the session is kept');
  // The server drops the token while the refresh is failing: still not "unauthorized".
  b.plan.before = null;
  assert.equal((await b.api.list()).ok, true);
  b.server.access.clear();
  b.plan.before = down(500, JSON.stringify({ error: { code: 'internal_error', message: 'x' } }));
  const again = await b.api.list();
  assert.equal(again.error, 'internal_error');
  assert.equal(b.api.signedIn(), true);
  // Once the server is back the same call works.
  b.plan.before = null;
  assert.equal((await b.api.list()).ok, true);
});

test('a refresh that the server refuses (401) still ends the session', async () => {
  const b = await open();
  b.clock.t += 3_600_000;
  b.server.refresh.clear();
  const result = await b.api.list();
  assert.deepEqual({ error: result.error, status: result.status }, { error: 'unauthorized', status: 401 });
  assert.equal(b.api.signedIn(), false);
  // The access token is dropped by the server and the refresh is refused too.
  const c = await open();
  c.server.access.clear();
  c.server.refresh.clear();
  const refused = await c.api.list();
  assert.deepEqual({ error: refused.error, status: refused.status }, { error: 'unauthorized', status: 401 });
  assert.equal(c.api.signedIn(), false);
});
