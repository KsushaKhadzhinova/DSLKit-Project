import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServerApi } from '../../site/js/storage/server-api.js';
import { createMigration, createSync } from '../../site/js/storage/server-sync.js';
import { adoptGuestWork, createProjectStore } from '../../site/js/storage/projects.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';
import { createFakeServer } from './fake-server.js';

const memory = () => createStorage(createMemoryBackend());
// A storage whose write of the listed keys is refused for as long as `refuse` holds them.
const refusing = (refuse) => {
  const inner = memory();
  return { ...inner, get: inner.get, remove: inner.remove, set: (key, value) => (refuse.has(key) ? false : inner.set(key, value)) };
};
const sample = [{ title: 'One', notation: 'idef0', source: 'a', age: 0 }];
const account = { email: 'a@example.test', password: 'Passw0rd-x', displayName: 'Ann' };
const OWNER = 'srv-1';
const browser = async (server, storage = memory()) => {
  let t = 1_700_000_000_000;
  const now = () => (t += 1000);
  const api = createServerApi({ storage, fetchImpl: server.fetchImpl, now: () => Date.now() });
  await api.login(account).then((r) => (r.ok ? r : api.register(account)));
  const store = createProjectStore({ storage, now, owner: OWNER, unlimited: true });
  return { api, store, storage, now, sync: createSync({ api, store, storage, owner: OWNER, now }) };
};

test('the examples are marked as loaded only after they were written', () => {
  const refuse = new Set(['projects']);
  const storage = refusing(refuse);
  const store = createProjectStore({ storage });
  assert.equal(store.seed(sample), false, 'the refused write is reported');
  assert.equal(storage.get('seeded', false), false, 'no mark, so the next visit tries again');
  refuse.clear();
  assert.equal(store.seed(sample), true);
  assert.equal(storage.get('seeded', false), true);
  assert.equal(store.seed(sample), false);
});

test('a refused mark after the write is reported, and a list with projects still gets its mark', () => {
  const refuse = new Set(['seeded']);
  const storage = refusing(refuse);
  const store = createProjectStore({ storage });
  assert.equal(store.seed(sample), false);
  assert.equal(store.list().length, 1);
  const busy = refusing(new Set(['seeded']));
  const other = createProjectStore({ storage: busy });
  other.save({ title: 'Mine', notation: 'idef0', source: 'x' });
  assert.equal(other.seed(sample), false);
  assert.equal(busy.get('seeded', false), false);
  const free = memory();
  const third = createProjectStore({ storage: free });
  third.save({ title: 'Mine', notation: 'idef0', source: 'x' });
  assert.equal(third.seed(sample), false);
  assert.equal(free.get('seeded', false), true);
});

test('a repeated move of guest work does not duplicate what the account holds', () => {
  const refuse = new Set();
  const storage = refusing(refuse);
  storage.set('projects', [{ id: 'a', title: 'Mine', notation: 'idef0', source: 'x', updated: 1 }]);
  // The account copy is written, the guest copy cannot be changed: the first run is interrupted halfway.
  const real = storage.set;
  storage.set = (key, value) => (key === 'projects' ? false : real(key, value));
  assert.equal(adoptGuestWork({ storage, owner: 'u1' }), 1);
  storage.set = real;
  assert.equal(storage.get('projects').length, 1, 'the guest copy is still there');
  assert.equal(adoptGuestWork({ storage, owner: 'u1' }), 0, 'nothing is new');
  assert.equal(storage.get('projects.u1').length, 1, 'no second copy with the same id');
  assert.deepEqual(storage.get('projects'), [], 'the guest copy is released');
});

test('a refused write into the account keeps the guest work, and the retry moves it once', () => {
  const refuse = new Set(['projects.u1', 'templates.u1']);
  const storage = refusing(refuse);
  storage.set('projects', [{ id: 'a', title: 'Mine', notation: 'idef0', source: 'x', updated: 1 }]);
  storage.set('templates', [{ id: 't', title: 'Tpl', notation: 'idef0', source: 'x' }]);
  assert.equal(adoptGuestWork({ storage, owner: 'u1' }), 0, 'nothing moved');
  assert.equal(storage.get('projects').length, 1, 'the guest project stays');
  assert.equal(storage.get('templates').length, 1, 'the guest template stays');
  refuse.clear();
  assert.equal(adoptGuestWork({ storage, owner: 'u1' }), 2);
  assert.equal(adoptGuestWork({ storage, owner: 'u1' }), 0, 'a second run finds nothing');
  assert.equal(storage.get('projects.u1').length, 1);
  assert.equal(storage.get('templates.u1').length, 1);
});

test('a repeated move of guest templates does not duplicate them when the guest copy stayed', () => {
  const storage = memory();
  const tpl = { id: 't', title: 'Tpl', notation: 'idef0', source: 'x' };
  storage.set('templates', [tpl]);
  storage.set('templates.u1', [tpl]);
  assert.equal(adoptGuestWork({ storage, owner: 'u1' }), 0);
  assert.equal(storage.get('templates.u1').length, 1);
  assert.deepEqual(storage.get('templates'), []);
});

test('migration stops when the mark of a sent project cannot be written, and the retry does not duplicate it', async () => {
  const server = createFakeServer();
  const refuse = new Set();
  const b = await browser(server, refusing(refuse));
  const guest = createProjectStore({ storage: b.storage, owner: null, now: b.now });
  const g = guest.save({ title: 'G', notation: 'idef0', source: 'g' });
  const migration = createMigration({ guest, store: b.store, sync: b.sync, storage: b.storage, owner: OWNER });
  refuse.add(`server.migrated.${OWNER}`);
  const failed = await migration.upload();
  assert.deepEqual([failed.ok, failed.error, failed.sent, failed.left], [false, 'full', 0, 1]);
  refuse.clear();
  assert.deepEqual(await migration.upload(), { ok: true, sent: 1, left: 0 });
  assert.equal(server.projects.length, 1, 'the same id is not created twice');
  assert.equal(b.store.list().filter((item) => item.id === g.id).length, 1);
});

test('pull: a project that is neither alive nor in the trash on the server is queued, the user is asked, the text stays', async () => {
  const server = createFakeServer();
  const a = await browser(server);
  const p = a.store.save({ title: 'Shared', notation: 'idef0', source: 'text' });
  a.sync.changed(p.id);
  await a.sync.flush();
  const lost = a.store.save({ title: 'Lost locally', notation: 'idef0', source: 'l' });
  a.sync.changed(lost.id);
  await a.sync.flush();
  const b = await browser(server);
  await b.sync.pull();
  b.sync.removed(p.id);
  await b.sync.flush();
  a.store.remove(lost.id);
  assert.equal((await a.sync.pull()).gone, 1, 'the project of the other device is marked, the one removed here is skipped');
  assert.equal(a.sync.pending(), 1);
  const sent = await a.sync.flush();
  assert.deepEqual(sent.conflicts, [{ id: p.id, gone: 'deleted' }]);
  assert.equal(a.store.get(p.id).source, 'text', 'the local text is not lost');
  assert.equal((await a.sync.pull()).gone, 0, 'the question waits in the queue and is not asked twice');
});
