import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHistory } from '../../site/js/board/history.js';
import { NOTATIONS, parseDiagram } from '../../site/js/notations/index.js';
import { createProjectStore } from '../../site/js/storage/projects.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const DAY = 86_400_000;
const setup = () => {
  const clock = { at: 1_800_000_000_000 };
  const store = createProjectStore({ storage: createStorage(createMemoryBackend()), now: () => clock.at, unlimited: true });
  return { clock, store };
};

test('A3-2: a project that stayed in the trash too long is not restored', () => {
  const { clock, store } = setup();
  const made = store.save({ title: 'Old', notation: 'graph', source: '' });
  store.trash(made.id);
  clock.at += 31 * DAY;
  assert.equal(store.restore(made.id), false);
  assert.equal(store.list().length, 0);
  assert.equal(store.restore('missing'), false);
});

test('A3-2: a project in the trash is restored within its days, a listed one stays as it is', () => {
  const { clock, store } = setup();
  const made = store.save({ title: 'New', notation: 'graph', source: '' });
  assert.equal(store.restore(made.id), true);
  store.trash(made.id);
  clock.at += 29 * DAY;
  assert.equal(store.restore(made.id), true);
  assert.equal(store.list().length, 1);
});

test('A3-3: trashing again keeps the first date', () => {
  const { clock, store } = setup();
  const made = store.save({ title: 'T', notation: 'graph', source: '' });
  store.trash(made.id);
  const first = store.raw(made.id).trashedAt;
  clock.at += 20 * DAY;
  store.trash(made.id);
  assert.equal(store.raw(made.id).trashedAt, first);
});

test('A3-4: save refuses a blank title and keeps an empty one as untitled', () => {
  const { store } = setup();
  assert.equal(store.save({ title: '   ', notation: 'graph', source: '' }), null);
  assert.equal(store.save({ title: '', notation: 'graph', source: '' }).title, '');
});

test('A3-5: the same state does not drop the redo, a new one does', () => {
  const history = createHistory();
  history.record('a');
  history.record('b');
  assert.equal(history.undo('c'), 'b');
  history.record('a');
  assert.equal(history.size().redo, 1);
  history.record('z');
  assert.equal(history.size().redo, 0);
});

test('A3-7: the Mermaid export of a Gantt task keeps the text of its name', () => {
  const source = 'diagram gantt "T"\ntask a "Phase: one" days=3\ntask b "Fix [bug] #1; now" days=2\ndepends a -> b';
  const text = NOTATIONS.gantt.generators.mermaid(parseDiagram(source));
  assert.doesNotMatch(text, /\S {2,}\S/);
  assert.match(text, /Phase#58; one/);
  assert.match(text, /Fix \[bug\] #35;1#59; now/);
});
