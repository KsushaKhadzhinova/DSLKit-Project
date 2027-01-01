import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { readCode } from '../../site/js/components/code-lines.js';
import { initEditorTools } from '../../site/js/components/editor-tools.js';
import { initEditor } from '../../site/js/components/editor.js';
import { createAccountStore } from '../../site/js/storage/accounts.js';
import { createServerApi } from '../../site/js/storage/server-api.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';
import { createFakeServer } from './fake-server.js';

const html = readFileSync('site/app/editor.html', 'utf8');
const tick = () => new Promise((resolve) => setTimeout(resolve, 20));

const setup = async ({ signedIn = true, mapped = true, query = '?p=L1' } = {}) => {
  const server = createFakeServer();
  const storage = createStorage(createMemoryBackend());
  if (signedIn) {
    const api = createServerApi({ storage, fetchImpl: server.fetchImpl });
    const result = await api.register({ email: 'o@example.test', password: 'Passw0rd-x', displayName: 'Olga' });
    const { user } = createAccountStore({ storage, crypto: globalThis.crypto }).adoptServerUser({ user: result.user });
    if (mapped) storage.set(`server.map.${user.id}`, { L1: { id: 'p1', rev: 1 } });
  }
  const window = new JSDOM(html, { url: `http://localhost/app/editor.html${query}` }).window;
  const requested = [];
  window.fetch = async (address, init = {}) => {
    const path = new URL(address, 'http://x').pathname.replace(/^\/api/, '');
    if (path === '/projects/p1/versions') {
      requested.push(path);
      return new Response(JSON.stringify({ items: [{ rev: 2, title: 'Two', notation: 'flow', createdAt: '2027-01-02T00:00:00Z' }] }), { status: 200 });
    }
    if (path === '/projects/p1/versions/2') return new Response(JSON.stringify({ version: { rev: 2, source: 'diagram flow "Old"' } }), { status: 200 });
    return server.fetchImpl(address, init);
  };
  initEditor({ root: window.document, storage, setTimer: () => 0, clearTimer: () => {} });
  initEditorTools({ root: window.document, storage });
  return { window, document: window.document, requested };
};
const openTab = async (f) => {
  f.document.querySelector('[data-problems-tab="versions"]').dispatchEvent(new f.window.MouseEvent('click', { bubbles: true }));
  await tick();
};

test('a project of the server shows its server versions and restores one into the editor', async () => {
  const f = await setup();
  await openTab(f);
  const section = f.document.querySelector('.server-versions');
  assert.equal(section.hidden, false);
  assert.equal(section.querySelectorAll('li').length, 1);
  section.querySelector('[data-act=restore]').click();
  await tick();
  assert.equal(readCode(f.document.querySelector('.code__lines')), 'diagram flow "Old"');
  await openTab(f);
  assert.equal(f.requested.length, 2, 'the list is read again, the section is built once');
  assert.equal(f.document.querySelectorAll('.server-versions').length, 1);
  f.document.querySelector('[data-problems-tab="problems"]').dispatchEvent(new f.window.MouseEvent('click', { bubbles: true }));
  assert.equal(f.document.querySelector('.server-versions').hidden, true);
});

test('a guest, a project that is not synced and a page without a project get no server versions', async () => {
  for (const options of [{ signedIn: false }, { mapped: false }, { query: '' }]) {
    const f = await setup(options);
    await openTab(f);
    assert.equal(f.document.querySelector('.server-versions'), null);
  }
});
