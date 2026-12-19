import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServerApi } from '../../site/js/storage/server-api.js';
import { createMigration, createSync } from '../../site/js/storage/server-sync.js';
import { createProjectStore } from '../../site/js/storage/projects.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';
import { createFakeServer } from './fake-server.js';

const memory = () => createStorage(createMemoryBackend());
const account = { email: 'a@example.test', password: 'Passw0rd-x', displayName: 'Ann' };
const OWNER = 'srv-1';

const browser = async (server, { storage = memory(), signIn = true } = {}) => {
  let t = 1_700_000_000_000;
  const now = () => (t += 1000);
  const api = createServerApi({ storage, fetchImpl: server.fetchImpl, now: () => Date.now() });
  if (signIn) await api.login(account).then((r) => (r.ok ? r : api.register(account)));
  const store = createProjectStore({ storage, now, owner: OWNER, unlimited: true });
  const sync = createSync({ api, store, storage, owner: OWNER, now });
  return { api, store, sync, storage, now };
};
const save = (b, title, source = 's') => b.store.save({ title, notation: 'idef0', source });

test('a saved project is sent once and keeps its local id on the server as clientId', async () => {
  const server = createFakeServer();
  const b = await browser(server);
  const p = save(b, 'First', 'code 1');
  b.sync.changed(p.id);
  assert.equal(b.sync.pending(), 1);
  assert.deepEqual(await b.sync.flush(), { ok: true, conflicts: [], rejected: [] });
  assert.equal(b.sync.pending(), 0);
  assert.equal(server.projects.length, 1);
  assert.equal(server.projects[0].clientId, p.id);
  const q = b.store.save({ id: p.id, title: 'First', notation: 'idef0', source: 'code 2' });
  b.sync.changed(q.id);
  b.sync.changed(q.id);
  assert.equal(b.sync.pending(), 1, 'the same change is queued once');
  await b.sync.flush();
  assert.equal(server.projects[0].source, 'code 2');
  assert.equal(server.projects[0].rev, 2);
});

test('an empty title and a long one are sent in a form the server takes; a project that is gone or a seed is not sent', async () => {
  const server = createFakeServer();
  const b = await browser(server);
  b.store.seed([{ title: 'Seed', notation: 'idef0', source: 's', age: 0 }]);
  const long = save(b, 'x'.repeat(120));
  const blank = b.store.adopt({ id: 'pblank', title: '', notation: 'idef0', source: 's', updated: 1 });
  assert.equal(blank, true);
  [long.id, 'pblank', 'gone'].forEach((id) => b.sync.changed(id));
  assert.equal((await b.sync.push(b.store.list().find((item) => item.seed).id)).ok, true);
  await b.sync.flush();
  assert.deepEqual(server.projects.map((p) => p.title).sort(), ['Untitled', 'x'.repeat(80)]);
});

test('offline: the change waits in the queue, nothing is lost, the next flush sends it', async () => {
  const server = createFakeServer();
  const b = await browser(server);
  const p = save(b, 'Offline');
  b.sync.changed(p.id);
  server.state.down = true;
  assert.equal((await b.sync.flush()).error, 'offline');
  assert.equal(b.sync.pending(), 1);
  server.state.down = false;
  assert.equal((await b.sync.flush()).ok, true);
  assert.equal(server.projects.length, 1);
});

test('a lost answer of the upload does not duplicate the project (the client id)', async () => {
  const server = createFakeServer();
  const b = await browser(server);
  const p = save(b, 'Once');
  await b.api.create({ title: 'Once', notation: 'idef0', source: 's', clientId: p.id });
  b.sync.changed(p.id);
  await b.sync.flush();
  assert.equal(server.projects.length, 1);
});

test('a newer revision on the server is a conflict: the queue goes on, the answer carries the server project; rebase and force resolve it', async () => {
  const server = createFakeServer();
  const b = await browser(server);
  const p = save(b, 'Shared', 'mine 1');
  b.sync.changed(p.id);
  await b.sync.flush();
  const other = await browser(server, {});
  await other.api.update(server.projects[0].id, { source: 'theirs' });
  b.store.save({ id: p.id, title: 'Shared', notation: 'idef0', source: 'mine 2' });
  b.sync.changed(p.id);
  const result = await b.sync.flush();
  assert.equal(result.ok, true);
  assert.equal(result.conflicts.length, 1);
  assert.equal(result.conflicts[0].remote.source, 'theirs');
  assert.equal(result.conflicts[0].remoteRev, 2);
  assert.equal(server.projects[0].source, 'theirs', 'nothing was overwritten');
  b.sync.rebase(p.id, 2);
  b.sync.changed(p.id);
  assert.equal((await b.sync.flush()).conflicts.length, 0);
  assert.equal(server.projects[0].source, 'mine 2');
  b.sync.rebase('unknown', 5);
});

test('"take theirs" writes the server project over the local one', async () => {
  const server = createFakeServer();
  const b = await browser(server);
  const p = save(b, 'T', 'mine');
  b.sync.changed(p.id);
  await b.sync.flush();
  await b.api.update(server.projects[0].id, { source: 'theirs' });
  assert.equal(b.sync.accept(p.id, { ...b.store.raw(p.id), source: 'theirs' }, 2), true);
  assert.equal(b.store.raw(p.id).source, 'theirs');
  assert.equal(b.sync.accept('nomap', { id: 'nomap', title: 'n', notation: 'x', source: 's', updated: 1 }, 1), true);
  const full = createProjectStore({ storage: memory(), owner: 'x' });
  for (let i = 0; i < 200; i += 1) full.adopt({ id: `f${i}`, title: 't', notation: 'x', source: 's', updated: i });
  const none = createSync({ api: b.api, store: full, storage: memory(), owner: 'x' });
  assert.equal(none.accept('new', { id: 'new', title: 't', notation: 'x', source: 's', updated: 1 }, 1), false);
});

test('a save never undoes a trash or a delete from another device: it is held, and only the answer of the user restores or recreates', async () => {
  const server = createFakeServer();
  const b = await browser(server);
  const p = save(b, 'Back', 'v1');
  b.sync.changed(p.id);
  await b.sync.flush();
  await b.api.trash(server.projects[0].id);
  b.store.save({ id: p.id, title: 'Back', notation: 'idef0', source: 'v2' });
  b.sync.changed(p.id);
  const held = await b.sync.flush();
  assert.deepEqual(held.conflicts, [{ id: p.id, gone: 'trashed' }]);
  assert.notEqual(server.projects[0].trashedAt, undefined, 'still in the trash');
  assert.equal(server.projects[0].source, 'v1');
  assert.equal((await b.sync.revive(p.id)).ok, true);
  assert.equal(server.projects[0].trashedAt, undefined);
  assert.equal(server.projects[0].source, 'v2');
  assert.equal(b.sync.pending(), 0);
  await b.api.remove(server.projects[0].id);
  b.store.save({ id: p.id, title: 'Back', notation: 'idef0', source: 'v3' });
  b.sync.changed(p.id);
  assert.deepEqual((await b.sync.flush()).conflicts, [{ id: p.id, gone: 'deleted' }]);
  assert.equal(server.projects.length, 0, 'not created again by a plain save');
  b.sync.release(p.id);
  assert.equal(b.sync.pending(), 0);
  b.sync.changed(p.id);
  await b.sync.flush();
  assert.equal((await b.sync.revive(p.id)).ok, true);
  assert.equal(server.projects.length, 1);
  assert.equal(server.projects[0].source, 'v3');
});

test('a project that the server holds in the trash is restored, one deleted on the server is uploaded again, when the user forces the save', async () => {
  const server = createFakeServer();
  const b = await browser(server);
  const p = save(b, 'Back', 'v1');
  b.sync.changed(p.id);
  await b.sync.flush();
  await b.api.trash(server.projects[0].id);
  b.store.save({ id: p.id, title: 'Back', notation: 'idef0', source: 'v2' });
  assert.equal((await b.sync.push(p.id, { force: true })).ok, true);
  assert.equal(server.projects[0].trashedAt, undefined);
  assert.equal(server.projects[0].source, 'v2');
  assert.equal((await b.sync.push(p.id, { force: true })).ok, true);
  await b.api.trash(server.projects[0].id);
  assert.equal((await b.sync.push(p.id, { force: true })).ok, true);
  await b.api.remove(server.projects[0].id);
  assert.equal(server.projects.length, 0);
  b.store.save({ id: p.id, title: 'Back', notation: 'idef0', source: 'v3' });
  assert.equal((await b.sync.push(p.id, { force: true })).ok, true);
  assert.equal(server.projects[0].source, 'v3');
});

test('a restore that fails during a save is reported, a rejected project stays queued and is told', async () => {
  const server = createFakeServer();
  const b = await browser(server);
  const p = save(b, 'Big', 's');
  b.sync.changed(p.id);
  await b.sync.flush();
  await b.api.trash(server.projects[0].id);
  const failing = createSync({
    api: { ...b.api, restore: async () => ({ ok: false, error: 'internal_error' }) },
    store: b.store,
    storage: b.storage,
    owner: OWNER,
  });
  assert.equal((await failing.push(p.id)).error, 'gone');
  assert.equal((await failing.push(p.id, { force: true })).error, 'internal_error');
  const huge = save(b, 'Huge', 'x'.repeat(200_001));
  b.sync.changed(huge.id);
  const result = await b.sync.flush();
  assert.deepEqual(result.rejected, [huge.id]);
  assert.equal(b.sync.pending(), 1, 'the local text stays protected from a pull');
});

test('trash, restore and delete reach the server in order; a project that never reached it is skipped', async () => {
  const server = createFakeServer();
  const b = await browser(server);
  const p = save(b, 'Bin');
  const never = save(b, 'Never sent');
  b.sync.changed(p.id);
  await b.sync.flush();
  b.store.trash(p.id);
  b.sync.trashed(p.id);
  b.sync.trashed(never.id);
  await b.sync.flush();
  assert.notEqual(server.projects[0].trashedAt, undefined);
  b.store.restore(p.id);
  b.sync.restored(p.id);
  await b.sync.flush();
  assert.equal(server.projects[0].trashedAt, undefined);
  b.store.remove(p.id);
  b.sync.removed(p.id);
  b.store.remove(never.id);
  b.sync.removed(never.id);
  assert.equal(b.sync.pending(), 2);
  await b.sync.flush();
  assert.equal(server.projects.length, 0);
});

test('a trashed project that was never sent goes up with the trash mark; a failing step stops the queue', async () => {
  const server = createFakeServer();
  const b = await browser(server);
  const p = save(b, 'Late');
  b.store.trash(p.id);
  assert.equal((await b.sync.push(p.id)).ok, true, 'trashed locally and never sent: nothing to send');
  b.store.restore(p.id);
  const q = save(b, 'Q');
  server.state.failWith = { status: 500, code: 'internal_error' };
  b.sync.changed(q.id);
  assert.equal((await b.sync.flush()).error, 'internal_error');
  assert.equal(b.sync.pending(), 1);
});

test('a failing trash, restore or delete stops the queue and stays in it', async () => {
  const server = createFakeServer();
  const b = await browser(server);
  const p = save(b, 'Step');
  b.sync.changed(p.id);
  await b.sync.flush();
  server.state.failWith = { status: 500, code: 'internal_error' };
  b.sync.trashed(p.id);
  assert.equal((await b.sync.flush()).error, 'internal_error');
  b.sync.removed(p.id);
  assert.equal(b.sync.pending(), 2);
  server.state.failWith = null;
  b.store.trash(p.id);
  assert.equal((await b.sync.flush()).ok, true);
  assert.equal(server.projects.length, 0);
  const q = save(b, 'Step 2');
  b.sync.changed(q.id);
  await b.sync.flush();
  b.sync.removed(q.id);
  server.state.failWith = { status: 500, code: 'internal_error' };
  assert.equal((await b.sync.flush()).error, 'internal_error');
});

test('pull brings new projects, newer revisions and the trash state, keeps local changes that wait, and queues what only exists here', async () => {
  const server = createFakeServer();
  const a = await browser(server);
  const p = save(a, 'From A', 'a1');
  a.sync.changed(p.id);
  await a.sync.flush();
  const b = await browser(server, {});
  assert.equal((await b.sync.pull()).changed, 1);
  assert.equal(b.store.get(p.id).source, 'a1', 'the same local id on every device');
  assert.equal((await b.sync.pull()).changed, 0, 'nothing new');
  a.store.save({ id: p.id, title: 'From A', notation: 'idef0', source: 'a2' });
  a.sync.changed(p.id);
  await a.sync.flush();
  assert.equal((await b.sync.pull()).changed, 1);
  assert.equal(b.store.get(p.id).source, 'a2');
  a.store.trash(p.id);
  a.sync.trashed(p.id);
  await a.sync.flush();
  assert.equal((await b.sync.pull()).changed, 1);
  assert.equal(b.store.get(p.id), null);
  assert.equal(b.store.listTrash().length, 1);
  a.store.restore(p.id);
  a.sync.restored(p.id);
  await a.sync.flush();
  await b.sync.pull();
  assert.equal(b.store.get(p.id).source, 'a2');
  b.store.save({ id: p.id, title: 'From A', notation: 'idef0', source: 'b-local' });
  b.sync.changed(p.id);
  await a.api.update(server.projects[0].id, { source: 'a3' });
  await b.sync.pull();
  assert.equal(b.store.get(p.id).source, 'b-local');
  b.store.seed([{ title: 'Seed', notation: 'idef0', source: 's', age: 0 }]);
  const only = save(b, 'Only B');
  await b.sync.pull();
  assert.equal(b.sync.pending(), 2);
  assert.ok(only);
});

test('pull of a project without a client id uses the server id, an id that exists already is linked, the local record keeps its flags', async () => {
  const server = createFakeServer();
  const b = await browser(server);
  const remote = await b.api.create({ title: 'Plain', notation: 'idef0', source: 'plain' });
  await b.sync.pull();
  assert.equal(b.store.get(remote.project.id).title, 'Plain');
  const local = save(b, 'Linked', 'v');
  b.store.adopt({ ...b.store.raw(local.id), published: true });
  await b.api.create({ title: 'Linked', notation: 'idef0', source: 'newer', clientId: local.id });
  await b.sync.pull();
  assert.equal(b.store.raw(local.id).source, 'newer');
  assert.equal(b.store.raw(local.id).published, true);
});

test('pull reports a server that cannot be reached or refuses, and a full store adopts nothing', async () => {
  const server = createFakeServer();
  const b = await browser(server);
  server.state.down = true;
  assert.equal((await b.sync.pull()).error, 'offline');
  server.state.down = false;
  const live = b.api.list;
  const trashFails = createSync({
    api: { ...b.api, list: async ({ trashed } = {}) => (trashed ? { ok: false, error: 'internal_error' } : live()) },
    store: b.store,
    storage: b.storage,
    owner: OWNER,
  });
  assert.equal((await trashFails.pull()).error, 'internal_error');
  await b.api.create({ title: 'One', notation: 'idef0', source: 's' });
  const full = createProjectStore({ storage: memory(), owner: 'x' });
  for (let i = 0; i < 200; i += 1) full.adopt({ id: `f${i}`, title: 't', notation: 'x', source: 's', updated: i });
  const sync = createSync({ api: b.api, store: full, storage: memory(), owner: 'x' });
  assert.equal((await sync.pull()).changed, 0);
});

test('a damaged queue or map is treated as empty', async () => {
  const server = createFakeServer();
  const b = await browser(server);
  b.storage.set(`server.queue.${OWNER}`, 'broken');
  b.storage.set(`server.map.${OWNER}`, [1]);
  assert.equal(b.sync.pending(), 0);
  b.storage.set(`server.queue.${OWNER}`, [{ op: 5 }, null, { op: 'save', id: 'x' }]);
  assert.equal(b.sync.pending(), 1);
  assert.equal((await b.sync.flush()).ok, true);
});

test('flush runs one at a time', async () => {
  const server = createFakeServer();
  const b = await browser(server);
  const p = save(b, 'Twice');
  b.sync.changed(p.id);
  const [x, y] = await Promise.all([b.sync.flush(), b.sync.flush()]);
  assert.equal(x, y);
  assert.equal(server.projects.length, 1);
});

test('saves added during a request remain queued, including a newer save of the same project', async () => {
  const b = await browser(createFakeServer());
  const first = save(b, 'First', 'original');
  const second = save(b, 'Second', 'separate');
  const sent = [];
  let release;
  const wait = new Promise((resolve) => {
    release = resolve;
  });
  const api = {
    create: async (project) => {
      sent.push(project.source);
      if (project.clientId === first.id) await wait;
      return { ok: true, project: { id: project.clientId, rev: 1 } };
    },
    update: async (_id, project) => {
      sent.push(project.source);
      return { ok: true, project: { rev: 2 } };
    },
  };
  const sync = createSync({ api, store: b.store, storage: b.storage, owner: OWNER });
  sync.changed(first.id);
  const flushing = sync.flush();
  b.store.save({ id: first.id, title: 'First', notation: 'idef0', source: 'newer' });
  sync.changed(first.id);
  sync.changed(second.id);
  release();
  assert.equal((await flushing).ok, true);
  assert.deepEqual(sent, ['original', 'newer', 'separate']);
  assert.equal(sync.pending(), 0);
});

test('migration: upload copies the guest projects into the account, marks them, and a retry sends only the rest', async () => {
  const server = createFakeServer();
  const b = await browser(server);
  const guest = createProjectStore({ storage: b.storage, owner: null, now: b.now });
  guest.seed([{ title: 'Seed', notation: 'idef0', source: 's', age: 0 }]);
  const one = guest.save({ title: 'G1', notation: 'idef0', source: 'g1' });
  const two = guest.save({ title: 'G2', notation: 'idef0', source: 'g2' });
  guest.trash(two.id);
  const three = guest.save({ title: 'G3', notation: 'idef0', source: 'g3' });
  const migration = createMigration({ guest, store: b.store, sync: b.sync, storage: b.storage, owner: OWNER });
  assert.deepEqual(
    migration
      .pending()
      .map((item) => item.id)
      .sort(),
    [one.id, three.id].sort(),
  );
  server.state.failWith = { status: 500, code: 'internal_error' };
  const failed = await migration.upload();
  assert.deepEqual([failed.ok, failed.error, failed.sent, failed.left], [false, 'internal_error', 0, 2]);
  assert.equal(guest.list().length, 3, 'the guest copies stay in the browser');
  server.state.failWith = null;
  const done = await migration.upload();
  assert.deepEqual([done.ok, done.sent, done.left], [true, 2, 0]);
  assert.equal(server.projects.length, 2);
  assert.equal(migration.pending().length, 0);
  assert.deepEqual(await migration.upload(), { ok: true, sent: 0, left: 0 });
  assert.equal(b.store.get(one.id).source, 'g1');
});

test('migration: "keep" is remembered, a conflict counts as taken, a full account stops', async () => {
  const server = createFakeServer();
  const b = await browser(server);
  const guest = createProjectStore({ storage: b.storage, owner: null, now: b.now });
  const g = guest.save({ title: 'K', notation: 'idef0', source: 'k' });
  const migration = createMigration({ guest, store: b.store, sync: b.sync, storage: b.storage, owner: OWNER });
  migration.keep();
  assert.deepEqual(migration.pending(), []);
  b.storage.remove(`server.migrate.${OWNER}`);
  b.storage.set(`server.migrated.${OWNER}`, 'broken');
  assert.equal(migration.pending().length, 1);
  const conflicting = { ...b.sync, push: async () => ({ ok: false, error: 'conflict' }) };
  assert.equal((await createMigration({ guest, store: b.store, sync: conflicting, storage: b.storage, owner: OWNER }).upload()).ok, true);
  const full = createProjectStore({ storage: memory(), owner: 'x' });
  for (let i = 0; i < 200; i += 1) full.adopt({ id: `f${i}`, title: 't', notation: 'x', source: 's', updated: i });
  const stuck = await createMigration({ guest, store: full, sync: b.sync, storage: memory(), owner: 'x' }).upload();
  assert.deepEqual([stuck.ok, stuck.error, stuck.left], [false, 'full', 1]);
  assert.ok(g);
});
