import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { showCode } from '../../site/js/components/code-lines.js';
import { initEditorTools } from '../../site/js/components/editor-tools.js';
import { createProjectStore } from '../../site/js/storage/projects.js';
import { createServerApi } from '../../site/js/storage/server-api.js';
import { createSync } from '../../site/js/storage/server-sync.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';
import { createFakeServer } from './fake-server.js';

const memory = () => createStorage(createMemoryBackend());
const account = { email: 'a@example.test', password: 'Passw0rd-x', displayName: 'Ann' };

const browser = async (server) => {
  const storage = memory();
  const api = createServerApi({ storage, fetchImpl: server.fetchImpl });
  if (!(await api.login(account)).ok) await api.register(account);
  const store = createProjectStore({ storage, owner: 'srv-1', unlimited: true });
  return { api, store, sync: createSync({ api, store, storage, owner: 'srv-1' }) };
};

test('a project deleted for good elsewhere does not stop the queue on trash or restore', async () => {
  const server = createFakeServer();
  const a = await browser(server);
  const make = (title) => {
    const project = a.store.save({ title, notation: 'idef0', source: title });
    a.sync.changed(project.id);
    return project;
  };
  const trashed = make('trashed');
  const restored = make('restored');
  await a.sync.flush();
  server.projects.length = 0;
  a.store.trash(trashed.id);
  a.sync.trashed(trashed.id);
  a.sync.restored(restored.id);
  const next = make('next');
  assert.equal((await a.sync.flush()).ok, true);
  assert.equal(a.sync.pending(), 0);
  assert.deepEqual(server.projects.map((item) => item.clientId).sort(), [restored.id, next.id].sort());
});

const html = readFileSync('site/app/editor.html', 'utf8');
const editor = (storage, query = '') => {
  const { window } = new JSDOM(html, { url: `http://localhost/app/editor.html${query}` });
  const { document } = window;
  const lines = document.querySelector('.code__lines');
  const tools = initEditorTools({ root: document, storage });
  const type = (text) => showCode(document, lines, text);
  const save = () => document.querySelector('.app-page--editor').dispatchEvent(new window.CustomEvent('dslkit:save'));
  return { window, document, tools, type, save };
};

test('every project has a version history of its own', () => {
  const storage = memory();
  const a = editor(storage, '?p=a');
  a.type('text of A');
  a.save();
  const b = editor(storage, '?p=b');
  assert.equal(b.tools.commits().length, 0, 'nothing of A can be restored into B');
  b.type('text of B');
  b.save();
  assert.deepEqual(
    editor(storage, '?p=a')
      .tools.commits()
      .map((item) => item.text),
    ['text of A'],
  );
  assert.equal(editor(storage).tools.commits().length, 0);
});

test('versions of a new diagram follow it into its project; older ones without an owner do not', () => {
  const storage = memory();
  storage.set('git-commits', [{ id: 'old', message: 'before', text: 'unknown project', at: 1 }]);
  const page = editor(storage);
  page.type('draft');
  page.save();
  page.window.history.replaceState(null, '', '?p=fresh');
  assert.deepEqual(
    page.tools.commits().map((item) => item.text),
    ['draft'],
  );
  assert.deepEqual(
    editor(storage)
      .tools.commits()
      .map((item) => item.text),
    ['unknown project'],
  );
  assert.equal(editor(storage, '?tpl=t1').tools.commits().length, 0);
});

test('the history of all projects together stays bounded', () => {
  const storage = memory();
  storage.set(
    'git-commits',
    Array.from({ length: 500 }, (_, i) => ({ id: `c${i}`, message: 'm', text: 't', at: i, slot: 'other' })),
  );
  const page = editor(storage, '?p=a');
  page.type('mine');
  page.save();
  assert.equal(storage.get('git-commits').length, 500);
  assert.equal(page.tools.commits().length, 1);
});

test('emptying the trash does not give the daily limit back', () => {
  const storage = memory();
  const store = createProjectStore({ storage });
  const make = () => store.save({ title: 'P', notation: 'idef0', source: 's' });
  for (let i = 0; i < 2; i += 1) {
    const project = make();
    store.trash(project.id);
    store.remove(project.id);
  }
  for (let i = 0; i < 18; i += 1) assert.ok(make());
  assert.equal(make(), null);
  assert.equal(createProjectStore({ storage }).createdOn(), 20);
  store.remove(store.list()[0].id);
  assert.equal(make(), null);
  assert.equal(store.createdOn(Date.now() + 86_400_000), 0);
});
