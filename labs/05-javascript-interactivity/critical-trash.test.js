import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LIMIT, TRASH_DAYS, createProjectStore } from '../../site/js/storage/projects.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

// Critical path of the trash: delete, restore, the purge after 30 days and the limit of 200 projects that counts the trash.
const DAY = 86_400_000;
const setup = () => {
  const storage = createStorage(createMemoryBackend());
  const clock = { at: 1_700_000_000_000 };
  const store = createProjectStore({ storage, now: () => clock.at, unlimited: true });
  return { storage, clock, store };
};
const add = (store, title, source = `diagram graph\nvertex ${title}`) => store.save({ title, notation: 'graph', source });

test('a deleted project goes to the trash, keeps its code, and restoring brings it back unchanged', () => {
  const { store } = setup();
  const kept = add(store, 'Kept');
  const gone = add(store, 'Gone', 'diagram graph\nvertex precious');
  assert.equal(store.trash(gone.id), true);
  assert.deepEqual(
    store.list().map((item) => item.id),
    [kept.id],
  );
  assert.equal(store.get(gone.id), null);
  assert.equal(store.listTrash()[0].source, 'diagram graph\nvertex precious');
  assert.equal(store.restore(gone.id), true);
  assert.equal(store.get(gone.id).source, 'diagram graph\nvertex precious');
  assert.equal(store.get(gone.id).title, 'Gone');
  assert.deepEqual(store.listTrash(), []);
});

test('a save does not bring a trashed project back to life, and "delete for good" removes it', () => {
  const { store } = setup();
  const project = add(store, 'A');
  store.trash(project.id);
  assert.equal(store.save({ id: project.id, title: 'A', notation: 'graph', source: 'x' }), undefined);
  assert.deepEqual(store.list(), []);
  assert.equal(store.remove(project.id), true);
  assert.deepEqual(store.listTrash(), []);
});

test('the trash is erased after exactly 30 days, not before', () => {
  const { store, clock } = setup();
  const project = add(store, 'A');
  store.trash(project.id);
  clock.at += TRASH_DAYS * DAY - 1;
  assert.equal(store.purgeExpired(), 0);
  assert.equal(store.listTrash().length, 1);
  clock.at += 1;
  assert.equal(store.listTrash().length, 0);
  assert.equal(store.purgeExpired(), 1);
  assert.equal(store.restore(project.id), false);
});

test('the limit of 200 projects counts the trash; a full store refuses and drops nothing, an expired trash makes room', () => {
  const { store, clock } = setup();
  assert.equal(LIMIT, 200);
  const first = add(store, 'p0');
  for (let index = 1; index < LIMIT; index += 1) assert.ok(add(store, `p${index}`).id);
  assert.equal(store.list().length, LIMIT);
  assert.equal(add(store, 'over'), 'full');
  store.trash(first.id);
  // The trashed project still takes its place: 199 listed + 1 in the trash is a full store.
  assert.equal(store.list().length, LIMIT - 1);
  assert.equal(add(store, 'over'), 'full');
  assert.equal(store.listTrash().length, 1);
  assert.equal(store.list().length, LIMIT - 1, 'nothing was dropped to make room');
  // After 30 days the trashed project is gone for good and the place is free.
  clock.at += TRASH_DAYS * DAY;
  const room = add(store, 'room');
  assert.ok(room && room.id);
  assert.equal(store.list().length, LIMIT);
  assert.equal(store.listTrash().length, 0);
});

test('a damaged list of projects in the storage does not crash the store and does not lose what is readable', () => {
  const { storage } = setup();
  storage.set('projects', { not: 'a list' });
  const store = createProjectStore({ storage, unlimited: true });
  assert.deepEqual(store.list(), []);
  assert.deepEqual(store.listTrash(), []);
  assert.equal(store.purgeExpired(), 0);
  assert.ok(add(store, 'after').id);
});
