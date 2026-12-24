// A board among the projects: the store, the server, the list of projects and the text editor.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { initDashboard } from '../../site/js/components/dashboard.js';
import { initEditorProjects } from '../../site/js/components/editor-projects.js';
import { previewUrl } from '../../site/js/components/project-preview.js';
import { createProjectStore } from '../../site/js/storage/projects.js';
import { createSync } from '../../site/js/storage/server-sync.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const memory = () => createStorage(createMemoryBackend());
const SOURCE = '{"v":1,"items":[{"id":"i1","type":"sticky","x":0,"y":0,"w":10,"h":10,"text":"A"}]}';
const board = (store) => store.save({ title: 'Plan', notation: 'board', kind: 'board', source: SOURCE });
const page = (file, query = '') => new JSDOM(readFileSync(file, 'utf8'), { url: `http://localhost/app/page.html${query}` }).window;

test('the kind of a board stays with its project', () => {
  const store = createProjectStore({ storage: memory() });
  const saved = board(store);
  assert.equal(saved.kind, 'board');
  assert.equal(store.save({ id: saved.id, title: 'New', notation: 'board', source: SOURCE }).kind, 'board');
  const diagram = store.save({ title: 'D', notation: 'erd', source: '' });
  assert.equal(store.save({ id: diagram.id, title: 'D', notation: 'erd', kind: 'board', source: '' }).kind, undefined);
});

test('the server gets the kind with the creation only and gives it back', async () => {
  const storage = memory();
  const store = createProjectStore({ storage });
  const saved = board(store);
  const sent = [];
  const answer = (body, rev) => ({ ok: true, project: { id: 'srv', rev, ...body } });
  const api = {
    create: async (body) => (sent.push(body), answer(body, 1)),
    update: async (id, body) => (sent.push(body), answer(body, 2)),
    list: async ({ trashed } = {}) => ({
      ok: true,
      items: trashed
        ? []
        : [{ id: 'other', clientId: 'far', title: 'Far', notation: 'board', kind: 'board', source: SOURCE, rev: 1, createdAt: '', updatedAt: '' }],
    }),
  };
  const sync = createSync({ api, store, storage, owner: 'u' });
  await sync.push(saved.id);
  await sync.push(saved.id);
  assert.equal(sent[0].kind, 'board');
  assert.ok(!('kind' in sent[1]));
  await sync.pull();
  assert.equal(store.get('far').kind, 'board');
});

test('the card of a board has a picture, leads to the board and offers no template', () => {
  const window = page('site/app/dashboard.html');
  const { document } = window;
  const storage = memory();
  const saved = board(createProjectStore({ storage }));
  initDashboard({ root: document, storage });
  const card = document.querySelector(`[data-project="${saved.id}"]`);
  assert.equal(card.querySelector('.project-card__link').getAttribute('href'), `board.html?p=${saved.id}`);
  assert.equal(card.querySelector('.project-card__tag').textContent, 'Доска');
  assert.equal(card.querySelector('[data-act="template"]'), null);
  assert.ok(card.querySelector('.project-card__image').src.startsWith('data:image/svg+xml'));
  assert.ok(document.querySelector('.app-nav__link[href="board.html"]'));
  assert.equal(previewUrl('{"v":1,"items":[]}', 'board'), null);
});

test('the text editor sends a board to its own page and does not list it among the files', () => {
  const window = page('site/app/editor.html');
  const storage = memory();
  const saved = board(createProjectStore({ storage }));
  const went = [];
  window.history.replaceState(null, '', `?p=${saved.id}`);
  initEditorProjects({ root: window.document, storage, navigate: (url) => went.push(url) });
  assert.deepEqual(went, [`board.html?p=${saved.id}`]);
  assert.equal(window.document.querySelector(`[data-project="${saved.id}"]`), null);
});
