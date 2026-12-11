import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mock, test } from 'node:test';
import { JSDOM } from 'jsdom';
import { initSecurity } from '../../site/js/components/security.js';
import { openServer } from '../../site/js/components/server-session.js';
import { createAccountStore, currentUser } from '../../site/js/storage/accounts.js';
import { aiFetch } from '../../site/js/storage/ai-fetch.js';
import { createProjectStore } from '../../site/js/storage/projects.js';
import { createServerApi } from '../../site/js/storage/server-api.js';
import { createSync } from '../../site/js/storage/server-sync.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';
import { createFakeServer } from './fake-server.js';

const memory = () => createStorage(createMemoryBackend());
const account = { email: 'a@example.test', password: 'Passw0rd-x', displayName: 'Ann' };
const settle = () => new Promise((resolve) => setTimeout(resolve, 25));

const browser = async (server, storage = memory()) => {
  const api = createServerApi({ storage, fetchImpl: server.fetchImpl });
  const signed = await api.login(account);
  const { user } = signed.ok ? signed : await api.register(account);
  const owner = `srv-${user.id}`;
  createAccountStore({ storage, crypto: globalThis.crypto }).adoptServerUser({ user });
  let t = 1_700_000_000_000;
  const store = createProjectStore({ storage, now: () => (t += 1000), owner, unlimited: true });
  return { api, storage, store, owner, sync: createSync({ api, store, storage, owner }) };
};
const save = (b, source, id) => {
  const project = b.store.save({ id, title: 'P', notation: 'idef0', source, force: true });
  b.sync.changed(project.id);
  return project;
};
const page = (server) => {
  const { window } = new JSDOM(readFileSync('site/app/settings.html', 'utf8'), { url: 'http://localhost/' });
  window.fetch = server.fetchImpl;
  return window;
};

test('an unanswered conflict survives later loads: the local text is never replaced and is offered again', async () => {
  const server = createFakeServer();
  const a = await browser(server);
  const p = save(a, 'first');
  await a.sync.flush();
  await a.api.update(server.projects[0].id, { source: 'from B' });
  save(a, 'offline edit of A', p.id);
  const other = save(a, 'another project');
  for (let load = 0; load < 3; load += 1) {
    await a.sync.pull();
    const result = await a.sync.flush();
    assert.equal(result.conflicts[0].remote.source, 'from B');
    assert.equal(a.store.raw(p.id).source, 'offline edit of A');
  }
  assert.equal(server.projects.find((item) => item.clientId === other.id).source, 'another project', 'the rest of the queue went on');
  a.sync.accept(p.id, { ...a.store.raw(p.id), source: 'from B' }, 2);
  assert.equal(a.sync.pending(), 0);
});

test('a lost answer of the upload: the newer text follows, but not over a change of another device', async () => {
  const server = createFakeServer();
  const a = await browser(server);
  const p = a.store.save({ title: 'P', notation: 'idef0', source: 'second' });
  await a.api.create({ title: 'P', notation: 'idef0', source: 'first', clientId: p.id });
  a.sync.changed(p.id);
  await a.sync.flush();
  assert.equal(server.projects[0].source, 'second');
  const q = a.store.save({ title: 'Q', notation: 'idef0', source: 'mine' });
  const lost = await a.api.create({ title: 'Q', notation: 'idef0', source: 'first', clientId: q.id });
  await a.api.update(lost.project.id, { source: 'theirs' });
  a.sync.changed(q.id);
  const result = await a.sync.flush();
  assert.equal(result.conflicts[0].remote.source, 'theirs');
  assert.equal(server.projects[1].source, 'theirs');
});

test('a body that is too large is a refusal, also as a page of a proxy', async () => {
  const server = createFakeServer();
  const a = await browser(server);
  const proxied = createServerApi({
    storage: a.storage,
    fetchImpl: (url, init) =>
      init.method === 'POST' && url.endsWith('/projects') ? new Response('<h1>413</h1>', { status: 413 }) : server.fetchImpl(url, init),
  });
  const sync = createSync({ api: proxied, store: a.store, storage: a.storage, owner: a.owner });
  const p = a.store.save({ title: 'P', notation: 'idef0', source: 's' });
  sync.changed(p.id);
  assert.deepEqual((await sync.flush()).rejected, [p.id]);
});

test('without a session the changes are still queued, and the ended session and each problem are told once', async () => {
  const server = createFakeServer();
  const a = await browser(server);
  const user = currentUser(a.storage);
  a.api.forget();
  const window = page(server);
  const toasts = [];
  window.document.addEventListener('dslkit:toast', (event) => toasts.push(event.detail.text));
  const connected = openServer({ root: window.document, storage: a.storage, user, store: a.store });
  const p = a.store.save({ title: 'Kept', notation: 'idef0', source: 's' });
  connected.sync.changed(p.id);
  for (let i = 0; i < 2; i += 1) connected.announce(await connected.sync.flush());
  assert.equal(connected.sync.pending(), 1);
  assert.equal(toasts.length, 1);
  const trouble = { ok: true, conflicts: [{ id: p.id }, { id: 'open' }], rejected: ['gone'] };
  connected.announce(trouble, 'open');
  connected.announce(trouble, 'open');
  assert.equal(toasts.length, 3);
  assert.match(toasts[1], /«Kept»/);
  assert.doesNotMatch(toasts[1], /open/);
  assert.match(toasts[2], /gone/);
  window.close();
});

test('the account of the server is deleted from the settings with the password, with everything this browser kept', async () => {
  const server = createFakeServer();
  const a = await browser(server);
  save(a, 'private');
  const window = page(server);
  const navigate = mock.fn();
  initSecurity({ root: window.document, storage: a.storage, crypto: globalThis.crypto, navigate });
  const form = window.document.querySelector('#server-delete-form');
  const send = async (password) => {
    form.querySelector('input').value = password;
    form.dispatchEvent(new window.Event('submit', { cancelable: true }));
    await settle();
    return form.querySelector('[role="status"]').textContent;
  };
  assert.match(await send('wrong'), /Пароль неверный/);
  server.state.down = true;
  assert.match(await send(account.password), /Сервер не ответил/);
  server.state.down = false;
  assert.equal(navigate.mock.calls.length, 0);
  assert.match(await send(account.password), /Аккаунт удалён/);
  assert.equal(navigate.mock.calls.length, 1);
  assert.equal(server.users.length, 0);
  assert.equal(currentUser(a.storage), null);
  assert.equal(a.store.list().length, 0);
  assert.equal(a.sync.pending(), 0);
  assert.equal(createAccountStore({ storage: a.storage, crypto: globalThis.crypto }).forgetServerAccount(), false);
  window.close();
});

test('the AI requests that ask the model carry the token of the server session', async () => {
  const server = createFakeServer();
  const a = await browser(server);
  const seen = [];
  const view = {
    fetch: (url, init) => {
      if (url.startsWith('/api/ai/')) {
        seen.push(init?.headers?.Authorization ?? null);
        return Promise.resolve(new Response('{}'));
      }
      return server.fetchImpl(url, init);
    },
  };
  const call = aiFetch(view, a.storage);
  await call('/api/ai/status');
  await call('/api/ai/generate', { method: 'POST', headers: {} });
  await call('/api/ai/clarify', { method: 'POST', headers: {} });
  a.api.forget();
  await aiFetch(view, a.storage)('/api/ai/generate', { method: 'POST', headers: {} });
  assert.equal(seen[0], null);
  assert.match(seen[1], /^Bearer a/);
  assert.equal(seen[2], seen[1]);
  assert.equal(seen[3], null);
});
