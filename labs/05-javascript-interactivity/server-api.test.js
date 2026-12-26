import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_BASE, PUBLIC_API_BASE, apiOrigin, apiUrl, createServerApi, resolveBase } from '../../site/js/storage/server-api.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';
import { createFakeServer } from './fake-server.js';

const memory = () => createStorage(createMemoryBackend());
const setup = (over = {}) => {
  const server = createFakeServer();
  const storage = memory();
  let t = 1_000_000;
  const clock = { now: () => t, advance: (ms) => (t += ms) };
  const api = createServerApi({ storage, fetchImpl: server.fetchImpl, now: clock.now, ...over });
  return { server, storage, clock, api };
};
// The server of the confirmation flow: the account is made by the link of the letter, where the password is chosen.
const join = async (api, server, who = account) => {
  server.state.confirmRequired = true;
  const { password, ...rest } = who;
  assert.deepEqual(await api.register(rest), { ok: true, pending: true });
  return api.confirmEmail({ token: server.state.links.at(-1).token, password });
};
const account = { email: 'a@example.test', password: 'Passw0rd-x', displayName: 'Ann' };

test('the base address: the same-origin default, a path, or an http(s) address; anything else falls back', () => {
  assert.equal(resolveBase({}), DEFAULT_BASE);
  assert.equal(resolveBase({ DSLKIT_API_BASE: '' }), DEFAULT_BASE);
  assert.equal(resolveBase({ DSLKIT_API_BASE: 5 }), DEFAULT_BASE);
  assert.equal(resolveBase({ DSLKIT_API_BASE: '/v1/api/' }), '/v1/api');
  assert.equal(resolveBase({ DSLKIT_API_BASE: '/' }), DEFAULT_BASE);
  assert.equal(resolveBase({ DSLKIT_API_BASE: '//evil.test/api' }), DEFAULT_BASE);
  assert.equal(resolveBase({ DSLKIT_API_BASE: 'https://api.example.test/api/' }), 'https://api.example.test/api');
  assert.equal(resolveBase({ DSLKIT_API_BASE: 'http://127.0.0.1:4100/api' }), 'http://127.0.0.1:4100/api');
  assert.equal(resolveBase({ DSLKIT_API_BASE: 'javascript:alert(1)' }), DEFAULT_BASE);
  assert.equal(resolveBase({ DSLKIT_API_BASE: 'not a url' }), DEFAULT_BASE);
  assert.equal(resolveBase(), DEFAULT_BASE);
  const document = { querySelector: () => ({ getAttribute: () => '/configured/api' }) };
  assert.equal(resolveBase({ document }), '/configured/api');
  assert.equal(resolveBase({ document, DSLKIT_API_BASE: '/override/api' }), '/override/api');
  assert.equal(resolveBase({ document: { querySelector: () => null } }), DEFAULT_BASE);
});

test('no server: every call says offline and nothing throws', async () => {
  const none = createServerApi({ storage: memory(), fetchImpl: null });
  assert.equal(await none.available(), false);
  assert.deepEqual(await none.login(account), { ok: false, error: 'offline', status: 0 });
  const down = setup();
  down.server.state.down = true;
  assert.equal(await down.api.available(), false);
  assert.equal((await down.api.register(account)).error, 'offline');
  assert.equal(down.api.signedIn(), false);
});

test('a host without the API (HTML answers) is no server, a JSON answer of another service is no server', async () => {
  const html = createServerApi({ storage: memory(), fetchImpl: async () => new Response('<html>', { status: 404 }) });
  assert.equal(await html.available(), false);
  const page = createServerApi({ storage: memory(), fetchImpl: async () => new Response('<html>', { status: 200 }) });
  assert.equal(await page.available(), false);
  assert.equal((await page.login(account)).error, 'offline');
  const other = createServerApi({ storage: memory(), fetchImpl: async () => new Response('{"hello":1}', { status: 200 }) });
  assert.equal(await other.available(), false);
  assert.equal((await other.register(account)).error, 'offline');
  assert.equal((await other.login(account)).error, 'offline', 'an answer without a session is not a sign-in');
  assert.equal(other.signedIn(), false);
  const empty = createServerApi({ storage: memory(), fetchImpl: async () => new Response('', { status: 200 }) });
  assert.equal(await empty.available(), false);
  const odd = createServerApi({ storage: memory(), fetchImpl: async () => new Response('{"x":1}', { status: 500 }) });
  assert.equal((await odd.login(account)).error, 'http');
});

test('a request that hangs ends by the timeout', async () => {
  const api = createServerApi({
    storage: memory(),
    timeoutMs: 5,
    fetchImpl: (_url, init) => new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted')))),
  });
  assert.equal((await api.login(account)).error, 'offline');
});

test('the probe is asked once, a failed probe again after half a minute', async () => {
  const { api, server, clock } = setup();
  server.state.down = true;
  assert.equal(await api.available(), false);
  assert.equal(await api.available(), false);
  assert.equal(server.state.calls.length, 1);
  server.state.down = false;
  assert.equal(await api.available(), false, 'still within the half minute');
  clock.advance(31_000);
  assert.equal(await api.available(), true);
  assert.equal(await api.available(), true);
  assert.equal(server.state.calls.filter((c) => c === 'GET /health').length, 2);
});

test('a registration or confirmation answer that is neither a confirmation nor a session is offline, an empty answer too', async () => {
  for (const reply of ['{"status":"ok"}', 'null']) {
    const api = createServerApi({ storage: memory(), fetchImpl: async () => new Response(reply, { status: 200 }) });
    assert.deepEqual(await api.register({ email: 'a@example.test', displayName: 'Ann' }), { ok: false, error: 'offline', status: 0 });
    assert.deepEqual(
      await api.confirmEmail({ token: 't', password: 'Passw0rd-x' }),
      { ok: false, error: 'offline', status: 0 },
      'the same for a sign-in by the link',
    );
  }
});

test('register and login keep the session; the access token is not stored, the refresh token is', async () => {
  const { api, storage, server } = setup();
  const registered = await join(api, server, account);
  assert.equal(registered.ok, true);
  assert.equal(registered.user.displayName, 'Ann');
  assert.equal(api.signedIn(), true);
  assert.equal(api.user().email, account.email);
  assert.deepEqual(Object.keys(storage.get('server.session')).sort(), ['user']);
  assert.deepEqual(await api.register({ email: account.email, displayName: 'Other' }), { ok: true, pending: true }, 'a taken address looks like a new one');
  assert.equal((await api.login({ ...account, password: 'wrong-pass1' })).error, 'invalid_credentials');
  assert.equal((await api.login(account)).ok, true);
  assert.equal(server.users.length, 1);
});

test('an expired access token is refreshed once, parallel calls share one refresh even without Web Locks', async () => {
  const { api, server, clock } = setup({ locks: null });
  await join(api, server, account);
  clock.advance(10 * 60_000);
  server.state.calls.length = 0;
  const [a, b] = await Promise.all([api.list(), api.list()]);
  assert.equal(a.ok && b.ok, true);
  assert.equal(server.state.calls.filter((c) => c === 'POST /auth/refresh').length, 1);
});

test('two tabs serialize refresh and each uses the currently stored token', async () => {
  let pending = Promise.resolve();
  const locks = {
    request: (_name, run) => {
      pending = pending.then(run);
      return pending;
    },
  };
  const { api, server, storage, clock } = setup({ locks });
  await join(api, server, account);
  clock.advance(10 * 60_000);
  const tab = createServerApi({ storage, fetchImpl: server.fetchImpl, now: clock.now, locks });
  const results = await Promise.all([api.list(), tab.list()]);
  assert.equal(
    results.every(({ ok }) => ok),
    true,
  );
  assert.equal(api.signedIn(), true);
  assert.equal(server.refresh.has(server.state.cookie), true);
});

test('a page cannot use another account session after a sign-in in a different tab', async () => {
  const { api, server, storage } = setup();
  const first = await join(api, server, account);
  const oldPage = createServerApi({ storage, fetchImpl: server.fetchImpl, expectedUserId: first.user.id });
  assert.equal((await oldPage.list()).ok, true);
  await join(api, server, { ...account, email: 'different@example.test' });
  assert.equal(oldPage.signedIn(), false);
  assert.equal((await oldPage.create({ title: 'Private work', notation: 'idef0', source: 'old' })).error, 'unauthorized');
  assert.equal(server.projects.length, 0);
});

test('a refresh queued behind another tab does not revive a session after logout', async () => {
  let resume;
  const locks = {
    request: (_name, run) =>
      new Promise((resolve) => {
        resume = () => resolve(run());
      }),
  };
  const { api, server, storage } = setup({ locks });
  await join(api, server, account);
  const tab = createServerApi({ storage, fetchImpl: server.fetchImpl, locks });
  const pending = tab.list();
  await api.logout();
  resume();
  assert.equal((await pending).error, 'unauthorized');
  assert.equal(server.state.calls.includes('POST /auth/refresh'), false);
});

test('a delayed refresh from an old session cannot overwrite a new account', async () => {
  const { api, server, storage } = setup();
  await join(api, server, account);
  let deliver;
  const oldPage = createServerApi({
    storage,
    fetchImpl: (...args) =>
      new Promise((resolve) => {
        deliver = () => resolve(server.fetchImpl(...args));
      }),
  });
  const pending = oldPage.list();
  const next = await join(api, server, { ...account, email: 'new@example.test' });
  deliver();
  assert.equal((await pending).error, 'unauthorized');
  assert.equal(api.user().id, next.user.id);
});

test('an invalid refresh answer leaves the saved session available for retry', async () => {
  const { api, server, storage } = setup();
  await join(api, server, account);
  const before = storage.get('server.session');
  const tab = createServerApi({ storage, fetchImpl: async () => new Response('{"status":"ok"}') });
  assert.equal((await tab.list()).error, 'offline');
  assert.deepEqual(storage.get('server.session'), before);
});

test('a 401 on a valid-looking token refreshes and retries; a dead refresh token ends the session', async () => {
  const { api, server, storage } = setup();
  await join(api, server, account);
  server.access.clear();
  assert.equal((await api.list()).ok, true, 'refreshed after the 401');
  server.access.clear();
  server.refresh.clear();
  assert.deepEqual(await api.list(), { ok: false, error: 'unauthorized', status: 401 });
  assert.equal(api.signedIn(), false);
  assert.equal(storage.get('server.session'), null);
  assert.equal((await api.list()).error, 'unauthorized');
});

test('an expired access token with a dead refresh token is unauthorized', async () => {
  const { api, server, clock } = setup();
  assert.equal(api.user(), null);
  await join(api, server, account);
  clock.advance(10 * 60_000);
  server.refresh.clear();
  assert.equal((await api.list()).error, 'unauthorized');
  assert.equal(api.signedIn(), false);
});

test('a refresh that finds no server keeps the session for later', async () => {
  const { api, server, clock } = setup();
  await join(api, server, account);
  clock.advance(10 * 60_000);
  server.state.down = true;
  assert.equal((await api.list()).error, 'offline');
  assert.equal(api.signedIn(), true);
});

test('a retry after the 401 that still fails is unauthorized, the session is kept', async () => {
  const { server } = setup();
  const fetchImpl = async (url, init) =>
    url.endsWith('/projects?mine=true&full=true&trashed=false&page=1&pageSize=50') ? new Response('{}', { status: 401 }) : server.fetchImpl(url, init);
  const api = createServerApi({ storage: memory(), fetchImpl });
  await join(api, server, account);
  assert.deepEqual(await api.list(), { ok: false, error: 'unauthorized', status: 401 });
});

test('projects: create, update with a revision, conflict, trash, restore, versions, remove', async () => {
  const { api, server } = setup();
  await join(api, server, account);
  const created = await api.create({ title: 'A', notation: 'idef0', source: 'x', clientId: 'p1' });
  assert.equal(created.ok, true);
  assert.equal(created.existing, false);
  assert.equal((await api.create({ title: 'A', notation: 'idef0', source: 'x', clientId: 'p1' })).existing, true);
  const id = created.project.id;
  assert.equal((await api.update(id, { source: 'y', baseRev: 1 })).project.rev, 2);
  const conflict = await api.update(id, { source: 'z', baseRev: 1 });
  assert.equal(conflict.error, 'rev_conflict');
  assert.equal(conflict.status, 409);
  assert.equal(conflict.data.current.source, 'y');
  assert.equal((await api.trash(id)).project.trashedAt !== null, true);
  assert.equal((await api.list()).items.length, 0);
  assert.equal((await api.list({ trashed: true })).items.length, 1);
  assert.equal((await api.restore(id)).project.trashedAt, null);
  assert.equal((await api.versions(id)).items.length, 1);
  assert.equal((await api.version(id, 1)).version.source, 'y');
  assert.equal((await api.versions('missing')).error, 'not_found');
  assert.equal((await api.version('missing', 1)).error, 'not_found');
  assert.equal((await api.remove(id)).ok, true);
  assert.equal((await api.remove(id)).ok, true, 'already gone is the wanted state');
  server.state.failWith = { status: 500, code: 'internal_error' };
  assert.equal((await api.remove(id)).error, 'internal_error');
});

test('the list is read page by page and stops on an error or on an empty page', async () => {
  const { api, server } = setup();
  await join(api, server, account);
  for (let i = 0; i < 55; i += 1) await api.create({ title: `P${i}`, notation: 'idef0', source: 's' });
  assert.equal((await api.list()).items.length, 55);
  server.state.failWith = { status: 500, code: 'internal_error' };
  assert.equal((await api.list()).error, 'internal_error');
  server.state.failWith = null;
  const lying = createServerApi({
    storage:
      api &&
      (() => {
        const s = memory();
        s.set('server.session', { refreshToken: 'r', user: { id: 'account-id' } });
        return s;
      })(),
    fetchImpl: async (url) =>
      new URL(url, 'https://dslkit.example.test').pathname === '/api/auth/refresh'
        ? new Response(JSON.stringify({ accessToken: 'a', expiresIn: 600, refreshToken: 'r2', user: { id: 'account-id' } }))
        : new Response(JSON.stringify({ items: [], total: 9 })),
  });
  assert.deepEqual(await lying.list(), { ok: true, items: [] });
});

test('logout ends the session here even when the server is away, and tells the server when it can', async () => {
  const { api, server } = setup();
  await join(api, server, account);
  const token = server.state.cookie;
  await api.logout();
  assert.equal(api.signedIn(), false);
  assert.equal(server.refresh.has(token), false);
  await api.logout();
  await join(api, server, { ...account, email: 'b@example.test' });
  server.state.down = true;
  await api.logout();
  assert.equal(api.signedIn(), false);
  api.forget();
});

test('the defaults: the fetch of the page, the clock of the page, the same-origin address', async () => {
  const seen = [];
  const before = globalThis.fetch;
  globalThis.fetch = async (url) => {
    seen.push(url);
    return new Response('{"status":"ok"}');
  };
  try {
    assert.equal(await createServerApi({ storage: memory() }).available(), true);
    globalThis.fetch = undefined;
    assert.equal(await createServerApi({ storage: memory() }).available(), false);
  } finally {
    globalThis.fetch = before;
  }
  assert.deepEqual(seen, ['/api/health']);
  const server = createFakeServer();
  assert.equal((await createServerApi({ storage: memory(), fetchImpl: server.fetchImpl }).register(account)).ok, true);
});

test('the published site talks to its API subdomain and other pages keep the same-origin default', () => {
  const page = (hostname, extra = {}) => ({ location: { hostname }, ...extra });
  assert.equal(resolveBase(page('dslkit.app')), PUBLIC_API_BASE);
  assert.equal(resolveBase(page('www.dslkit.app')), PUBLIC_API_BASE);
  assert.equal(resolveBase(page('localhost')), DEFAULT_BASE);
  assert.equal(resolveBase(page('dslkit.app', { DSLKIT_API_BASE: '/api' })), DEFAULT_BASE);
  assert.equal(apiOrigin(page('dslkit.app')), 'https://api.dslkit.app');
  assert.equal(apiOrigin(page('localhost')), '');
  assert.equal(apiUrl('/api/ai/status', page('dslkit.app')), 'https://api.dslkit.app/api/ai/status');
  assert.equal(apiUrl('/api/ai/status', page('localhost')), '/api/ai/status');
  assert.equal(apiUrl('https://kroki.io/x', page('dslkit.app')), 'https://kroki.io/x');
});

test('the refresh token is never stored; an older stored one is used once and dropped', async () => {
  const { api, storage, server, clock } = setup();
  await join(api, server, account);
  assert.equal(JSON.stringify(storage.get('server.session')).includes(server.state.cookie), false);
  const user = storage.get('server.session').user;
  const legacy = [...server.refresh.keys()].at(-1);
  storage.set('server.session', { refreshToken: legacy, user });
  server.state.cookie = undefined;
  clock.advance(20 * 60_000);
  assert.equal((await api.list()).ok, true);
  assert.deepEqual(Object.keys(storage.get('server.session')), ['user']);
  assert.equal(server.refresh.has(legacy), false);
});

test('a slow server is waited for: sign-in, the list and a save answer after 8 and 40 seconds', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { server, api, storage } = setup();
  const slow = (ms) =>
    createServerApi({
      storage,
      fetchImpl: (url, init) =>
        new Promise((resolve, reject) => {
          init.signal.addEventListener('abort', () => reject(new Error('aborted')));
          setTimeout(() => resolve(server.fetchImpl(url, init)), ms);
        }),
    });
  const after = async (promise, ms) => {
    for (let passed = 0; passed < ms; passed += 1000) {
      t.mock.timers.tick(1000);
      await new Promise((resolve) => setImmediate(resolve));
    }
    return promise;
  };
  await join(api, server, account);
  assert.equal((await after(slow(8000).login(account), 8000)).ok, true);
  let delay = 0;
  const saving = createServerApi({
    storage,
    fetchImpl: (url, init) =>
      new Promise((resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(new Error('aborted')));
        setTimeout(() => resolve(server.fetchImpl(url, init)), delay);
      }),
  });
  await after(saving.login(account), 1000);
  delay = 40_000;
  assert.equal((await after(saving.list(), 40_000)).ok, true);
  assert.equal((await after(saving.create({ name: 'A', source: 'diagram dfd', clientId: 'c1' }), 40_000)).ok, true);
});
