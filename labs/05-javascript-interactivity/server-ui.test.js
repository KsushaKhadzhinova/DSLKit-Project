import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mock, test } from 'node:test';
import { JSDOM } from 'jsdom';
import { readCode, showCode } from '../../site/js/components/code-lines.js';
import { initAuthForm, initAuthMenu } from '../../site/js/components/auth.js';
import { initDashboard } from '../../site/js/components/dashboard.js';
import { initEditorProjects } from '../../site/js/components/editor-projects.js';
import { initSecurity } from '../../site/js/components/security.js';
import { openServer } from '../../site/js/components/server-session.js';
import { SERVER_PREFIX, createAccountStore, currentUser } from '../../site/js/storage/accounts.js';
import { createProjectStore, createTemplateStore } from '../../site/js/storage/projects.js';
import { createServerApi } from '../../site/js/storage/server-api.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';
import { createFakeServer } from './fake-server.js';

const memory = () => createStorage(createMemoryBackend());
const html = Object.fromEntries(
  ['app/login.html', 'app/register.html', 'app/dashboard.html', 'app/editor.html', 'app/settings.html'].map((n) => [n, readFileSync(`site/${n}`, 'utf8')]),
);
const settle = () => new Promise((resolve) => setTimeout(resolve, 25));
const clock = () => {
  let t = 1_700_000_000_000;
  return () => (t += 60_000);
};
const person = { name: 'Ann', email: 'ann@example.test', password: 'Passw0rd-x' };
const page = (name, server, url = 'http://localhost/') => {
  const window = new JSDOM(html[name], { url }).window;
  if (server) window.fetch = server.fetchImpl;
  return window;
};
const fill = (document, values) => Object.entries(values).forEach(([id, value]) => (document.querySelector(`#${id}`).value = value));
const submit = async (window, navigate) => {
  window.document.querySelector('#auth-form').dispatchEvent(new window.Event('submit', { cancelable: true, bubbles: true }));
  for (let waited = 0; waited < 4000; waited += 25) {
    await settle();
    if (navigate.mock.calls.length > 0 || window.document.querySelector('#auth-error').textContent !== '') return;
  }
};
const form = (name, server, storage = memory()) => {
  const window = page(name, server);
  const navigate = mock.fn();
  initAuthForm({ root: window.document, storage, navigate, crypto: globalThis.crypto });
  return { window, document: window.document, navigate, storage, summary: () => window.document.querySelector('#auth-error').textContent };
};
const serverUser = async (server, storage = memory(), over = {}) => {
  const api = createServerApi({ storage, fetchImpl: server.fetchImpl });
  const result = await api.register({ email: person.email, password: person.password, displayName: person.name, ...over });
  const { user } = createAccountStore({ storage, crypto: globalThis.crypto }).adoptServerUser({ user: result.user });
  return { storage, user, api };
};

test('registration with a server: the account is made there, the browser gets a signed-in user, the guest work is not moved silently', async () => {
  const server = createFakeServer();
  const storage = memory();
  createProjectStore({ storage }).save({ title: 'Guest work', notation: 'idef0', source: 'g' });
  const f = form('app/register.html', server, storage);
  fill(f.document, { name: person.name, email: person.email, password: person.password, confirm: person.password });
  await submit(f.window, f.navigate);
  assert.equal(server.users.length, 1);
  assert.equal(f.navigate.mock.calls[0].arguments[0], 'welcome.html');
  const user = currentUser(storage);
  assert.equal(user.id, `${SERVER_PREFIX}${server.users[0].id}`);
  assert.equal(user.role, 'user');
  assert.equal(createProjectStore({ storage }).list().length, 1, 'the guest project stays where it is until the user chooses');
  assert.equal(createProjectStore({ storage, owner: user.id }).list().length, 0);
});

test('sign-in with a server, a wrong password, an account only of this browser, and the server errors', async () => {
  const server = createFakeServer();
  await serverUser(server);
  const f = form('app/login.html', server);
  fill(f.document, { email: person.email, password: person.password });
  await submit(f.window, f.navigate);
  assert.equal(f.navigate.mock.calls[0].arguments[0], 'dashboard.html');
  const wrong = form('app/login.html', server);
  fill(wrong.document, { email: person.email, password: 'Wrong-pass1' });
  await submit(wrong.window, wrong.navigate);
  assert.match(wrong.summary(), /Неверная почта или пароль/);
  const local = memory();
  await createAccountStore({ storage: local, crypto: globalThis.crypto }).register({ name: 'Loc', email: 'loc@example.test', password: 'correct horse' });
  createAccountStore({ storage: local, crypto: globalThis.crypto }).logout();
  const l = form('app/login.html', server, local);
  fill(l.document, { email: 'loc@example.test', password: 'correct horse' });
  await submit(l.window, l.navigate);
  assert.equal(l.navigate.mock.calls[0].arguments[0], 'dashboard.html');
  const taken = form('app/register.html', server);
  fill(taken.document, { name: person.name, email: person.email, password: person.password, confirm: person.password });
  await submit(taken.window, taken.navigate);
  assert.match(taken.summary(), /уже есть/);
  server.state.failWith = { status: 429, code: 'rate_limited' };
  const busy = form('app/register.html', server);
  fill(busy.document, { name: 'Bob', email: 'bob@example.test', password: person.password, confirm: person.password });
  await submit(busy.window, busy.navigate);
  assert.match(busy.summary(), /Сервер просит подождать/);
  server.state.failWith = { status: 500, code: 'internal_error' };
  const broken = form('app/register.html', server);
  fill(broken.document, { name: 'Bob', email: 'bob@example.test', password: person.password, confirm: person.password });
  await submit(broken.window, broken.navigate);
  assert.match(broken.summary(), /Сервер не принял/);
});

test('with the server down the forms work with the browser accounts and say nothing about the server', async () => {
  const server = createFakeServer();
  server.state.down = true;
  const f = form('app/register.html', server);
  fill(f.document, { name: person.name, email: person.email, password: person.password, confirm: person.password });
  await submit(f.window, f.navigate);
  assert.equal(f.navigate.mock.calls[0].arguments[0], 'welcome.html');
  assert.equal(currentUser(f.storage).id.startsWith(SERVER_PREFIX), false);
  assert.equal(f.summary(), '');
});

test('sign-out ends the session on the server too', async () => {
  const server = createFakeServer();
  const { storage, api } = await serverUser(server);
  const window = page('app/dashboard.html', server);
  const navigate = mock.fn();
  initAuthMenu({ root: window.document, storage, crypto: globalThis.crypto, navigate });
  window.document.querySelector('[data-auth-logout]').click();
  await settle();
  assert.equal(api.signedIn(), false);
  assert.equal(server.refresh.size, 0);
  assert.equal(currentUser(storage), null);
});

test('the account of the server: an admin keeps the role, a repeated sign-in keeps the creation time, a broken storage is told', async () => {
  const storage = memory();
  const store = createAccountStore({ storage, crypto: globalThis.crypto, now: clock() });
  const user = { id: 'abc', email: 'Adm@Example.test', displayName: 'Adm', role: 'admin' };
  const first = store.adoptServerUser({ user });
  assert.equal(first.user.role, 'admin');
  assert.equal(first.user.email, 'adm@example.test');
  assert.equal(store.adoptServerUser({ user: { ...user, role: 'editor' }, remember: false }).user.role, 'user');
  assert.equal(store.listAccounts().ok, false);
  assert.equal(store.adoptServerUser({ user }).user.role, 'admin');
  assert.equal(store.listAccounts().accounts.length, 1);
  store.logout();
  assert.equal((await store.login({ email: 'adm@example.test', password: 'whatever-1' })).ok, false);
  const broken = createAccountStore({ storage: { ...storage, set: () => false, volatile: false }, crypto: globalThis.crypto });
  assert.equal(broken.adoptServerUser({ user }).error, 'storage');
  const volatile = createAccountStore({ storage: { ...storage, volatile: true }, crypto: globalThis.crypto });
  assert.equal(volatile.adoptServerUser({ user }).error, 'storage');
});

test('server users see server settings while browser-only security controls stay hidden', async () => {
  const server = createFakeServer();
  const { storage } = await serverUser(server);
  const window = page('app/settings.html', server);
  assert.ok(initSecurity({ root: window.document, storage, crypto: globalThis.crypto }));
  assert.equal(window.document.querySelector('[data-security-guest]').hidden, true);
  assert.equal(window.document.querySelector('[data-security-user]').hidden, true);
  assert.equal(window.document.querySelector('[data-security-server]').hidden, false);
  window.close();
});

test('openServer: nothing for a guest or a browser account, a server account even without a session', async () => {
  const server = createFakeServer();
  const { document } = page('app/dashboard.html', server);
  const root = document;
  const storage = memory();
  const store = createProjectStore({ storage, owner: 'x' });
  assert.equal(openServer({ root, storage, user: null, store }), null);
  assert.equal(openServer({ root, storage, user: { id: 'u123' }, store }), null);
  assert.notEqual(openServer({ root, storage, user: { id: `${SERVER_PREFIX}1` }, store }), null);
  const { storage: signed, user } = await serverUser(server);
  assert.notEqual(
    openServer({ root, storage: signed, user, store: createProjectStore({ storage: signed, owner: user.id }), fetchImpl: server.fetchImpl }),
    null,
  );
});

test('ready: no server, an ended session (told once), and a pull with a send', async () => {
  const server = createFakeServer();
  const { storage, user } = await serverUser(server);
  const window = page('app/dashboard.html', server);
  const toasts = [];
  window.document.addEventListener('dslkit:toast', (event) => toasts.push(event.detail.text));
  const store = createProjectStore({ storage, owner: user.id, now: clock() });
  const connected = openServer({ root: window.document, storage, user, store });
  server.state.down = true;
  assert.deepEqual(await connected.ready(), { ok: false, error: 'offline' });
  server.state.down = false;
  const local = store.save({ title: 'Mine', notation: 'idef0', source: 's' });
  const done = await openServer({ root: window.document, storage, user, store, now: () => Date.now() }).ready();
  assert.equal(done.ok, true);
  assert.equal(server.projects.length, 1);
  assert.equal(server.projects[0].clientId, local.id);
  server.refresh.clear();
  server.access.clear();
  const ended = await openServer({ root: window.document, storage, user, store }).ready();
  assert.equal(ended.error, 'unauthorized');
  assert.match(toasts.join(), /Сессия на сервере закончилась/);
});

test('offerGuestWork: upload, keep, skip, a partial upload, and nothing to offer', async () => {
  const server = createFakeServer();
  const { storage, user } = await serverUser(server);
  const window = page('app/dashboard.html', server);
  const toasts = [];
  window.document.addEventListener('dslkit:toast', (event) => toasts.push(event.detail));
  const store = createProjectStore({ storage, owner: user.id, now: clock() });
  const connected = openServer({ root: window.document, storage, user, store });
  const answers = [];
  const dialogs = { choose: async () => answers.shift() };
  assert.equal(await connected.offerGuestWork(dialogs), null, 'no guest projects, no question');
  const guest = createProjectStore({ storage, now: clock() });
  guest.save({ title: 'G1', notation: 'idef0', source: 'g1' });
  guest.save({ title: 'G2', notation: 'idef0', source: 'g2' });
  answers.push('skip');
  assert.equal(await connected.offerGuestWork(dialogs), 'skip');
  answers.push(null);
  assert.equal(await connected.offerGuestWork(dialogs), null);
  assert.equal(server.projects.length, 0);
  server.state.failWith = { status: 500, code: 'internal_error' };
  answers.push('upload');
  await connected.offerGuestWork(dialogs);
  assert.equal(toasts.at(-1).kind, 'error');
  assert.match(toasts.at(-1).text, /осталось 2/);
  server.state.failWith = null;
  answers.push('upload');
  await connected.offerGuestWork(dialogs);
  assert.match(toasts.at(-1).text, /Загружено проектов: 2/);
  assert.equal(server.projects.length, 2);
  assert.equal(guest.list().length, 2, 'the guest copies stay');
  assert.equal(await connected.offerGuestWork(dialogs), null, 'everything is uploaded already');
  guest.save({ title: 'G3', notation: 'idef0', source: 'g3' });
  answers.push('keep');
  assert.equal(await connected.offerGuestWork(dialogs), 'keep');
  assert.equal(await connected.offerGuestWork(dialogs), null, 'keep is remembered');
});

test('guest templates are copied into a server account with the guest projects (UI-08)', async () => {
  const server = createFakeServer();
  const { storage, user } = await serverUser(server);
  const window = page('app/dashboard.html', server);
  const store = createProjectStore({ storage, owner: user.id, now: clock() });
  const connected = openServer({ root: window.document, storage, user, store });
  const dialogs = { choose: async () => 'upload' };
  createTemplateStore({ storage }).save({ title: 'Mine', notation: 'idef0', source: 's' });
  assert.equal(await connected.offerGuestWork(dialogs), 'upload');
  const own = createTemplateStore({ storage, owner: user.id }).list();
  assert.equal(own.length, 1);
  assert.equal(own[0].title, 'Mine');
  assert.equal(createTemplateStore({ storage }).list().length, 1, 'the guest copy stays');
  assert.equal(await connected.offerGuestWork(dialogs), null, 'nothing left to offer');
});

const dashboardFor = async (server, { storage, user }, over = {}) => {
  const window = page('app/dashboard.html', server, 'http://localhost/app/dashboard.html');
  const answers = over.answers ?? [];
  const dialogs = { confirm: async () => true, prompt: async () => 'Renamed', choose: async () => answers.shift() ?? null };
  const api = initDashboard({ root: window.document, storage, now: clock(), seed: false, dialogs, navigate: () => {} });
  await settle();
  const click = async (act, id) => {
    window.document.querySelector(`[data-project="${id}"] [data-act="${act}"]`).click();
    await settle();
  };
  return { window, api, click, server };
};

test('dashboard: projects of the server come in, trash / restore / rename / delete go out, the guest work is offered', async () => {
  const server = createFakeServer();
  const signed = await serverUser(server);
  const other = createServerApi({ storage: memory(), fetchImpl: server.fetchImpl });
  await other.login({ email: person.email, password: person.password });
  const remote = await other.create({ title: 'From elsewhere', notation: 'idef0', source: 'r', clientId: 'pelsewhere' });
  createProjectStore({ storage: signed.storage, now: clock() }).save({ title: 'Guest one', notation: 'idef0', source: 'g' });
  const d = await dashboardFor(server, signed, { answers: ['upload'] });
  const mine = createProjectStore({ storage: signed.storage, owner: signed.user.id });
  assert.equal(mine.get('pelsewhere').title, 'From elsewhere');
  assert.equal(server.projects.length, 2, 'the guest project was uploaded after the answer');
  const guestId = mine.list().find((item) => item.title === 'Guest one').id;
  await d.click('rename', 'pelsewhere');
  assert.equal(server.projects.find((p) => p.id === remote.project.id).title, 'Renamed');
  await d.click('remove', 'pelsewhere');
  assert.notEqual(server.projects.find((p) => p.id === remote.project.id).trashedAt, undefined);
  d.api.show('trash');
  await d.click('restore', 'pelsewhere');
  assert.equal(server.projects.find((p) => p.id === remote.project.id).trashedAt, undefined);
  await d.click('remove', 'pelsewhere');
  d.api.show('trash');
  await d.click('purge', 'pelsewhere');
  assert.equal(
    server.projects.some((p) => p.id === remote.project.id),
    false,
  );
  await d.click('remove', guestId);
  d.api.show('trash');
  d.window.document.querySelector('button.button--ghost[hidden]')?.removeAttribute('hidden');
  [...d.window.document.querySelectorAll('button')].find((b) => /Очистить корзину|Empty/.test(b.textContent)).click();
  await settle();
  assert.equal(server.projects.length, 0);
});

test('dashboard: offline server accounts keep seeing their local projects', async () => {
  const server = createFakeServer();
  const signed = await serverUser(server);
  createProjectStore({ storage: signed.storage, now: clock(), owner: signed.user.id }).save({
    title: 'Cached work',
    notation: 'idef0',
    source: 'local',
  });
  server.state.down = true;
  const { window } = await dashboardFor(server, signed);
  assert.match(window.document.querySelector('.project-list__item').textContent, /Cached work/);
});

test('dashboard: a copy of an example is queued for the server', async () => {
  const server = createFakeServer();
  const signed = await serverUser(server);
  const d = await dashboardFor(server, signed);
  d.api.show('shared');
  d.window.document.querySelector('[data-act="copy"]').click();
  await settle();
  assert.equal(server.projects.length, 1);
});

const editorFor = async (server, { storage, user }, search = '', answers = []) => {
  const window = page('app/editor.html', server, `http://localhost/app/editor.html${search}`);
  const timers = [];
  const dialogs = { choose: async () => answers.shift() ?? null };
  const toasts = [];
  window.document.addEventListener('dslkit:toast', (event) => toasts.push(`${event.detail.kind}: ${event.detail.text}`));
  const api = initEditorProjects({
    root: window.document,
    storage,
    now: clock(),
    seed: false,
    dialogs,
    setTimer: (fn) => timers.push(fn) - 1,
    clearTimer: () => {},
  });
  await settle();
  const code = () => readCode(window.document.querySelector('.code__lines'));
  const type = (text) => showCode(window.document, window.document.querySelector('.code__lines'), text);
  const save = async () => {
    window.document.querySelector('.app-page--editor').dispatchEvent(new window.CustomEvent('dslkit:save', { bubbles: true }));
    await settle();
  };
  return { window, api, code, type, save, user, toasts };
};

test('editor: a saved project goes to the server; a conflict asks the three questions of the tabs conflict', async () => {
  const server = createFakeServer();
  const signed = await serverUser(server);
  const e = await editorFor(server, signed, '?template=idef0');
  await e.save();
  const id = e.api.current().id;
  assert.equal(server.projects.length, 1);
  assert.equal(server.projects[0].clientId, id);
  const other = createServerApi({ storage: memory(), fetchImpl: server.fetchImpl });
  await other.login({ email: person.email, password: person.password });
  const mine = ['mine'];
  const e2 = await editorFor(server, signed, `?p=${id}`, mine);
  await other.update(server.projects[0].id, { source: 'theirs 1' });
  e2.type(`${e2.code()}\n# mine 1`);
  await e2.save();
  assert.deepEqual(mine, [], 'the 409 reached the conflict dialog');
  assert.equal(server.projects[0].source.includes('# mine 1'), true);
  const theirs = ['theirs'];
  const e3 = await editorFor(server, signed, `?p=${id}`, theirs);
  await other.update(server.projects[0].id, { source: 'theirs 2' });
  e3.type('mine 2');
  await e3.save();
  assert.deepEqual(theirs, [], 'the 409 reached the conflict dialog');
  assert.equal(server.projects[0].source, 'theirs 2');
  assert.equal(e3.code(), 'theirs 2');
  assert.equal(e3.api.current().source, 'theirs 2');
  const copy = ['copy'];
  const e4 = await editorFor(server, signed, `?p=${id}`, copy);
  await other.update(server.projects[0].id, { source: 'theirs 3' });
  e4.type('mine 3');
  await e4.save();
  assert.deepEqual(copy, [], 'the 409 reached the conflict dialog');
  assert.equal(server.projects.length, 2);
  assert.equal(server.projects.find((p) => p.source === 'mine 3').title.endsWith('(копия)'), true);
  assert.equal(server.projects.find((p) => p.id === server.projects[0].id).source, 'theirs 3');
});

test('editor: a project trashed or deleted on another device is never brought back by a save; the user answers', async () => {
  const server = createFakeServer();
  const signed = await serverUser(server);
  const e = await editorFor(server, signed, '?template=idef0');
  await e.save();
  const id = e.api.current().id;
  const other = createServerApi({ storage: memory(), fetchImpl: server.fetchImpl });
  await other.login({ email: person.email, password: person.password });
  const serverId = server.projects[0].id;
  const leave = ['leave'];
  const e2 = await editorFor(server, signed, `?p=${id}`, leave);
  await other.trash(serverId);
  e2.type('after the trash');
  await e2.save();
  assert.deepEqual(leave, [], 'the question was asked');
  assert.notEqual(server.projects[0].trashedAt, undefined, 'a save did not restore it');
  await other.restore(serverId);
  const keep = ['keep'];
  const e3 = await editorFor(server, signed, `?p=${id}`, keep);
  await other.trash(serverId);
  e3.type('restore with mine');
  await e3.save();
  assert.deepEqual(keep, [], 'the question was asked');
  assert.equal(server.projects[0].trashedAt, undefined);
  assert.equal(server.projects[0].source, 'restore with mine');
  const again = ['keep'];
  const e4 = await editorFor(server, signed, `?p=${id}`, again);
  await other.remove(serverId);
  e4.type('new one');
  await e4.save();
  assert.deepEqual(again, [], 'the question was asked');
  assert.equal(server.projects.length, 1);
  assert.equal(server.projects[0].source, 'new one');
  // The server goes down while the question is open: the answer cannot be sent, the text stays.
  const failing = {
    shift: () => {
      server.state.down = true;
      return 'keep';
    },
  };
  const e5 = await editorFor(server, signed, `?p=${id}`, failing);
  await other.remove(server.projects[0].id);
  e5.type('the server fails');
  await e5.save();
  server.state.down = false;
  assert.equal(e5.code(), 'the server fails', 'the text stays in the editor');
  // A second save while the question is still open does not ask it again.
  let answer;
  let asked = 0;
  const pending = {
    shift: () => {
      asked += 1;
      return new Promise((resolve) => (answer = resolve));
    },
  };
  const e6 = await editorFor(server, signed, '?template=idef0');
  await e6.save();
  const id6 = e6.api.current().id;
  const e7 = await editorFor(server, signed, `?p=${id6}`, pending);
  await other.trash(server.projects.at(-1).id);
  e7.type('twice');
  await e7.save();
  await e7.save();
  assert.equal(asked, 1, 'asked once while open');
  answer('leave');
  await settle();
});

test('editor: a project made on another device appears in the explorer, an offline save waits, the guest editor is unchanged', async () => {
  const server = createFakeServer();
  const signed = await serverUser(server);
  const other = createServerApi({ storage: memory(), fetchImpl: server.fetchImpl });
  await other.login({ email: person.email, password: person.password });
  await other.create({ title: 'Other device', notation: 'idef0', source: 'od', clientId: 'podev' });
  const e = await editorFor(server, signed, '?template=idef0');
  assert.equal(createProjectStore({ storage: signed.storage, owner: signed.user.id }).get('podev').title, 'Other device');
  assert.match(e.window.document.querySelector('.file-tree').textContent, /other-device/);
  server.state.down = true;
  await e.save();
  assert.equal(server.projects.length, 1, 'nothing new reached the server');
  assert.equal(e.api.current() !== null, true);
  server.state.down = false;
  e.window.dispatchEvent(new e.window.Event('online'));
  await settle();
  assert.equal(server.projects.length, 2, 'the queued project is sent on reconnect');
  const guest = await editorFor(server, { storage: memory() }, '?template=idef0');
  await guest.save();
  assert.equal(server.projects.length, 2, 'a guest never talks to the server');
});

test('editor: a conflict found on load is asked about the open project; with the server down the load is quiet', async () => {
  const server = createFakeServer();
  const signed = await serverUser(server);
  const e = await editorFor(server, signed, '?template=idef0');
  await e.save();
  const id = e.api.current().id;
  server.state.down = true;
  const offline = await editorFor(server, signed, `?p=${id}`);
  offline.type('offline edit');
  await offline.save();
  server.state.down = false;
  Object.assign(server.projects[0], { source: 'from another device', rev: 2 });
  const answers = ['mine'];
  await editorFor(server, signed, `?p=${id}`, answers);
  await settle();
  assert.deepEqual(answers, []);
  assert.equal(server.projects[0].source, 'offline edit');
  server.state.down = true;
  await editorFor(server, signed, `?p=${id}`);
});

test('editor: a link ?p=<id> in a new profile opens the project once the first pull has brought it', async () => {
  const server = createFakeServer();
  const signed = await serverUser(server);
  const other = createServerApi({ storage: memory(), fetchImpl: server.fetchImpl });
  await other.login({ email: person.email, password: person.password });
  await other.create({ title: 'Linked', notation: 'idef0', source: 'linked source', clientId: 'plink' });
  const e = await editorFor(server, signed, '?p=plink');
  assert.equal(e.code(), 'linked source');
  assert.equal(e.api.current().id, 'plink');
  assert.doesNotMatch(e.window.document.querySelector('.editor-status__saved').textContent, /не найден/);
  const missing = await editorFor(server, signed, '?p=nothing');
  assert.match(missing.window.document.querySelector('.editor-status__saved').textContent, /не найден/);
  assert.equal(missing.api.current(), null);
  assert.deepEqual(missing.toasts, ['error: Проект не найден, открыта новая диаграмма.']);
  assert.deepEqual(e.toasts, [], 'the pull brought the project: nothing to warn about');
  server.state.down = true;
  const offline = await editorFor(server, signed, '?p=nothing');
  assert.equal(offline.toasts.length, 1, 'with the server down the reason is still said');
});

test('copying guest templates tolerates damaged values, a full account and a refused write', async () => {
  const { copyGuestTemplates, guestTemplatesWaiting } = await import('../../site/js/storage/projects.js');
  const store = (data, refuse = false) => ({
    get: (key, fallback) => data[key] ?? fallback,
    set: (key, value) => (refuse ? false : ((data[key] = value), true)),
  });
  assert.equal(copyGuestTemplates({ storage: store({}), owner: 'u' }), 0);
  assert.deepEqual(guestTemplatesWaiting({ storage: store({ templates: 'broken', 'templates.u': 'broken' }), owner: 'u' }), []);
  const one = { templates: [{ id: 'a' }, null] };
  assert.equal(copyGuestTemplates({ storage: store({ ...one }, true), owner: 'u' }), 0);
  assert.equal(copyGuestTemplates({ storage: store({ ...one, 'templates.u': 'broken' }), owner: 'u' }), 1);
  const crowded = { templates: [{ id: 'new' }], 'templates.u': Array.from({ length: 1000 }, (_, id) => ({ id: `x${id}` })) };
  assert.equal(copyGuestTemplates({ storage: store(crowded), owner: 'u' }), 0);
});
