import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { initDocs } from '../../site/js/components/docs.js';
import { DOCS as EN } from '../../site/js/docs/content.en.js';
import { DOCS as RU } from '../../site/js/docs/content.ru.js';
import { initEditorProjects } from '../../site/js/components/editor-projects.js';
import { initQuota } from '../../site/js/components/quota.js';
import { showCode } from '../../site/js/components/code-lines.js';
import { can } from '../../site/js/auth/permissions.js';
import { createAccountStore } from '../../site/js/storage/accounts.js';
import { createProjectStore, quotaLabel } from '../../site/js/storage/projects.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';
import { hashCode } from '../../tools/dev-code.js';

const memory = () => createStorage(createMemoryBackend());
const at = 1_700_000_000_000;

test('a developer and an admin have no daily limit, a user and a guest have one', () => {
  assert.equal(can({ role: 'developer' }, 'diagram.unlimited'), true);
  assert.equal(can({ role: 'admin' }, 'diagram.unlimited'), true);
  assert.equal(can({ role: 'user' }, 'diagram.unlimited'), false);
  assert.equal(can(null, 'diagram.unlimited'), false);
  assert.equal(quotaLabel(7, 'ru', true), 'Бета: сегодня создано 7, без дневного лимита');
  assert.equal(quotaLabel(7, 'en', true), 'Beta: 7 created today, no daily limit');
});

test('the admin code gives the role admin, the developer code gives developer, another code gives nothing', async () => {
  const storage = memory();
  const store = createAccountStore({ storage, developerHash: hashCode('dev-code-1'), adminHash: hashCode('admin-code-1') });
  await store.register({ name: 'Boss', email: 'boss@example.com', password: 'correct horse' });
  assert.deepEqual(await store.becomeDeveloper('nothing'), { ok: false, error: 'invalid' });
  assert.equal((await store.becomeDeveloper('dev-code-1')).user.role, 'developer');
  assert.equal(store.leaveDeveloper(), true);
  assert.equal(store.current().role, 'user');
  assert.equal((await store.becomeDeveloper('admin-code-1')).user.role, 'admin');
  assert.equal(can(store.current(), 'diagram.unlimited'), true);
  // The only admin cannot give the role away.
  assert.deepEqual(await store.becomeDeveloper('dev-code-1'), { ok: false, error: 'last-admin' });
  assert.equal(store.leaveDeveloper(), false);
  assert.equal(store.current().role, 'admin');
});

const quotaPage = (storage) => {
  const window = new JSDOM(readFileSync('site/app/welcome.html', 'utf8'), { url: 'http://localhost/' }).window;
  initQuota({ root: window.document, storage, now: () => at });
  return window.document.querySelector('.app-nav__quota-text').textContent;
};

test('the quota block says "no daily limit" for an admin and counts for a user', async () => {
  const storage = memory();
  const store = createAccountStore({ storage, adminHash: hashCode('admin-code-2') });
  await store.register({ name: 'Boss', email: 'boss2@example.com', password: 'correct horse' });
  assert.match(quotaPage(storage), /создано 0 из 20/);
  await store.becomeDeveloper('admin-code-2');
  assert.match(quotaPage(storage), /без дневного лимита/);
});

const editor = (storage) => {
  const window = new JSDOM(readFileSync('site/app/editor.html', 'utf8'), { url: 'http://localhost/app/editor.html' }).window;
  const api = initEditorProjects({ root: window.document, storage, now: () => at, seed: false, setTimer: () => 0, clearTimer: () => {}, navigate: () => {} });
  return { window, api, note: () => window.document.querySelector('.editor-status__saved').textContent };
};

test('the editor does not save a 21st new project of the day and says why', () => {
  const storage = memory();
  const store = createProjectStore({ storage, now: () => at, unlimited: true });
  for (let index = 0; index < 20; index += 1) store.save({ title: `n${index}`, notation: 'idef0', source: 's' });
  const t = editor(storage);
  showCode(t.window.document, t.window.document.querySelector('.code__lines'), 'diagram idef0 "Sixth"');
  assert.equal(t.api.save(), null);
  assert.match(t.note(), /Лимит беты/);
  assert.equal(store.list().length, 20);
});

test('the documentation says that the admin role exists without the right to edit', async () => {
  const storage = memory();
  const store = createAccountStore({ storage, adminHash: hashCode('admin-code-3') });
  await store.register({ name: 'Boss', email: 'boss3@example.com', password: 'correct horse' });
  await store.becomeDeveloper('admin-code-3');
  const window = new JSDOM(readFileSync('site/app/docs.html', 'utf8'), { url: 'http://localhost/app/docs.html' }).window;
  initDocs({ root: window.document, storage, developerHash: hashCode('nope'), defaults: { ru: RU, en: EN } });
  assert.equal(window.document.querySelector('[data-docs-edit]').hidden, true);
});

test('the daily quota renews at 00:00 UTC: a diagram made one second before midnight does not count after it', () => {
  const midnight = Date.UTC(2026, 11, 20);
  let clock = midnight - 1000;
  const store = createProjectStore({ storage: memory(), now: () => clock });
  store.save({ title: 'late', notation: 'idef0', source: 's' });
  assert.equal(store.createdOn(), 1);
  clock = midnight;
  assert.equal(store.createdOn(), 0);
  store.save({ title: 'early', notation: 'idef0', source: 's' });
  assert.equal(store.createdOn(), 1);
  assert.equal(store.createdOn(midnight - 1), 1);
});
