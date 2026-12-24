import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { initEditorProjects } from '../../site/js/components/editor-projects.js';
import { createServerApi } from '../../site/js/storage/server-api.js';
import { createSync } from '../../site/js/storage/server-sync.js';
import { createProjectStore } from '../../site/js/storage/projects.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';
import { createFakeServer } from './fake-server.js';

const editor = readFileSync('site/app/editor.html', 'utf8');
const memory = () => createStorage(createMemoryBackend());

test('a free project opens with the free line, saves as free, and goes back to strict when the line is removed', () => {
  const storage = memory();
  const store = createProjectStore({ storage });
  const saved = store.save({ title: 'F', notation: 'bpmn', source: 'diagram bpmn "F"\ntask a "A"', mode: 'free' });
  const dom = new JSDOM(editor, { url: `http://localhost/app/editor.html?p=${saved.id}` });
  initEditorProjects({ root: dom.window.document, storage, navigate: () => {}, seed: false });
  const lines = () => [...dom.window.document.querySelectorAll('.code__line code')].map((line) => line.textContent);
  assert.equal(lines().at(-1), '// dslkit-mode: free');
  dom.window.document.querySelector('.app-page--editor').dispatchEvent(new dom.window.CustomEvent('dslkit:save', { bubbles: true }));
  assert.equal(store.get(saved.id).mode, 'free');
  const strict = store.save({ title: 'S', notation: 'bpmn', source: 'diagram bpmn "S"' });
  const other = new JSDOM(editor, { url: `http://localhost/app/editor.html?p=${strict.id}` });
  initEditorProjects({ root: other.window.document, storage, navigate: () => {}, seed: false });
  other.window.document.querySelector('.app-page--editor').dispatchEvent(new other.window.CustomEvent('dslkit:save', { bubbles: true }));
  assert.equal(store.get(strict.id).mode, undefined);
});

test('the mode travels to the server and comes back with the project', async () => {
  const server = createFakeServer();
  const storage = memory();
  const account = { email: 'a@example.test', password: 'Passw0rd-x', displayName: 'Ann' };
  const api = createServerApi({ storage, fetchImpl: server.fetchImpl, now: () => Date.now() });
  await api.login(account).then((r) => (r.ok ? r : api.register(account)));
  const store = createProjectStore({ storage, owner: 'srv-1', unlimited: true });
  const sync = createSync({ api, store, storage, owner: 'srv-1', now: Date.now });
  const free = store.save({ title: 'F', notation: 'idef0', source: 's', mode: 'free' });
  const strict = store.save({ title: 'S', notation: 'idef0', source: 's' });
  sync.changed(free.id);
  sync.changed(strict.id);
  await sync.flush();
  assert.deepEqual(server.projects.map((p) => p.mode ?? 'strict').sort(), ['free', 'strict']);
  const fresh = memory();
  const second = createServerApi({ storage: fresh, fetchImpl: server.fetchImpl, now: () => Date.now() });
  await second.login(account);
  const copy = createProjectStore({ storage: fresh, owner: 'srv-1', unlimited: true });
  await createSync({ api: second, store: copy, storage: fresh, owner: 'srv-1', now: Date.now }).pull();
  assert.deepEqual(
    copy
      .list()
      .map((p) => p.mode)
      .sort(),
    ['free', undefined],
  );
});
