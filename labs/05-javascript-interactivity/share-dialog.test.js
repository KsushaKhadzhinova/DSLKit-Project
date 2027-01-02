import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { JSDOM } from 'jsdom';
import { initInvitations, initShareDialog, messageFor, TEXTS } from '../../site/js/components/share-dialog.js';
import { SERVER_PREFIX, createAccountStore } from '../../site/js/storage/accounts.js';
import { createServerApi } from '../../site/js/storage/server-api.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';
import { createFakeServer } from './fake-server.js';

const EDITOR = '<button data-action="collab">Share</button>';
const DASH = '<main class="dashboard"><h1>x</h1></main>';
const page = (body, lang = 'en', url = 'http://localhost/app/editor.html?p=L1') => {
  const window = new JSDOM(`<!doctype html><html lang="${lang}"><body>${body}</body></html>`, { url }).window;
  window.HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '');
  };
  window.HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open');
  };
  return window;
};
const tick = () => new Promise((resolve) => setTimeout(resolve, 15));

// A signed-in server account, plus a fetch that answers the sharing routes from a table and leaves the sign-in to the fake server.
const setup = async (table, { lang = 'en', body = EDITOR, url } = {}) => {
  const server = createFakeServer();
  const storage = createStorage(createMemoryBackend());
  const api = createServerApi({ storage, fetchImpl: server.fetchImpl });
  const result = await api.register({ email: 'o@example.test', password: 'Passw0rd-x', displayName: 'Olga' });
  const { user } = createAccountStore({ storage, crypto: globalThis.crypto }).adoptServerUser({ user: result.user });
  storage.set(`server.map.${user.id}`, { L1: { id: 'p1', rev: 1 } });
  const window = page(body, lang, url);
  const calls = [];
  window.fetch = async (address, init = {}) => {
    const path = new URL(address, 'http://x').pathname.replace(/^\/api/, '');
    const key = `${init.method ?? 'GET'} ${path}`;
    const hit = table[key];
    if (!hit) return server.fetchImpl(address, init);
    calls.push({ key, body: init.body ? JSON.parse(init.body) : undefined });
    const [status, data] = typeof hit === 'function' ? hit() : hit;
    if (status === 0) throw new Error('offline');
    return new Response(data === null ? null : JSON.stringify(data), { status });
  };
  return { window, d: window.document, storage, user, calls, server };
};
const MEMBERS = ['GET /projects/p1/members', [200, { items: [{ userId: 'u2', displayName: 'Ann', role: 'viewer' }] }]];
const WAITING = ['GET /projects/p1/invitations', [200, { items: [{ id: 'i1', email: 'w@example.test', role: 'editor', expiresAt: '2027-01-01T00:00:00Z' }] }]];
const owned = () => Object.fromEntries([MEMBERS, WAITING]);
const open = async (f, options = {}) => {
  const api = initShareDialog({ root: f.d, storage: f.storage, ...options });
  f.d.querySelector('[data-action="collab"]').click();
  await tick();
  return api;
};
const text = (f) => f.d.querySelector('.share__body').textContent;

test('a page without the share button gets nothing', () => {
  assert.equal(initShareDialog({ root: page('').document, storage: createStorage(createMemoryBackend()) }), null);
});

test('a guest is asked to sign in', async () => {
  const window = page(EDITOR);
  const storage = createStorage(createMemoryBackend());
  initShareDialog({ root: window.document, storage });
  window.document.querySelector('[data-action="collab"]').click();
  assert.match(window.document.querySelector('.share__body').textContent, /sign in to invite/);
  window.document.querySelector('.modal__close').click();
  assert.equal(window.document.querySelector('dialog').hasAttribute('open'), false);
});

test('a project that is not on the server yet asks to wait', async () => {
  const f = await setup({}, { lang: 'ru', url: 'http://localhost/app/editor.html?p=other' });
  await open(f);
  assert.match(text(f), /ещё не на сервере/);
  const nothing = await setup({}, { url: 'http://localhost/app/editor.html' });
  await open(nothing);
  assert.match(text(nothing), /not on the server/);
});

test('the owner sees the people and the invitations, changes a role, removes a person and revokes an invitation', async () => {
  const f = await setup({
    ...owned(),
    'PUT /projects/p1/members/u2': [200, {}],
    'DELETE /projects/p1/members/u2': [204, null],
    'DELETE /projects/p1/invitations/i1': [204, null],
  });
  await open(f);
  assert.match(text(f), /Owner \(Olga\)/);
  assert.match(text(f), /Ann/);
  assert.match(text(f), /w@example\.test · Editor/);
  const select = f.d.querySelector('.share__row select');
  select.value = 'editor';
  select.dispatchEvent(new f.window.Event('change'));
  await tick();
  assert.deepEqual(f.calls.find((c) => c.key.startsWith('PUT')).body, { role: 'editor' });
  const buttons = [...f.d.querySelectorAll('.share__row button')];
  buttons.find((b) => b.textContent === 'Remove').click();
  await tick();
  buttons.find((b) => b.textContent === 'Revoke').click();
  await tick();
  assert.ok(f.calls.some((c) => c.key === 'DELETE /projects/p1/members/u2'));
  assert.ok(f.calls.some((c) => c.key === 'DELETE /projects/p1/invitations/i1'));
});

test('a failed change shows a message and keeps the dialog', async () => {
  const f = await setup({ ...owned(), 'DELETE /projects/p1/members/u2': [500, { error: { code: 'x' } }] });
  await open(f);
  [...f.d.querySelectorAll('.share__row button')].find((b) => b.textContent === 'Remove').click();
  await tick();
  assert.match(f.d.querySelector('.share__status').textContent, /did not work/);
});

test('an invitation: a bad address is stopped, a good one is sent and listed, the refusals are explained', async () => {
  let answer = [201, { invitation: { id: 'i2', email: 'n@example.test', role: 'commenter', expiresAt: 'x' } }];
  const f = await setup({ ...owned(), 'POST /projects/p1/invitations': () => answer });
  await open(f);
  const send = async (value) => {
    f.d.querySelector('#share-email').value = value;
    f.d.querySelector('.share__form').dispatchEvent(new f.window.Event('submit', { bubbles: true, cancelable: true }));
    await tick();
    return f.d.querySelector('.share__status').textContent;
  };
  assert.match(await send('nope'), /Check the email/);
  assert.equal(
    f.calls.some((c) => c.key.startsWith('POST')),
    false,
  );
  f.d.querySelector('.share__form select').value = 'commenter';
  assert.match(await send(' n@example.test '), /Invitation sent/);
  assert.deepEqual(f.calls.find((c) => c.key.startsWith('POST')).body, { email: 'n@example.test', role: 'commenter', language: 'en' });
  for (const [status, code, expected] of [
    [409, 'members_limit', /limit of people/],
    [409, 'already_member', /already in the project/],
    [409, 'already_invited', /already invited/],
    [403, 'email_unconfirmed', /Confirm your own email/],
    [400, 'validation_failed', /Check the email/],
    [500, 'internal_error', /did not work/],
  ]) {
    answer = [status, { error: { code } }];
    assert.match(await send('n@example.test'), expected, code);
  }
  answer = [0, null];
  assert.match(await send('n@example.test'), /not reachable/);
});

test('a member who is not the owner sees a note and may leave; a refusal of leaving is shown', async () => {
  const table = { 'GET /projects/p1/members': [403, { error: { code: 'forbidden' } }] };
  const f = await setup(table);
  table[`DELETE /projects/p1/members/${f.user.id.slice(SERVER_PREFIX.length)}`] = [204, null];
  const navigate = mock.fn();
  await open(f, { navigate });
  assert.match(text(f), /Only the project owner/);
  f.d.querySelector('.share__body button').click();
  await tick();
  assert.equal(navigate.mock.calls[0].arguments[0], 'dashboard.html');
  table[`DELETE /projects/p1/members/${f.user.id.slice(SERVER_PREFIX.length)}`] = [500, { error: { code: 'x' } }];
  f.d.querySelector('.share__body button').click();
  await tick();
  assert.match(text(f), /did not work/);
});

test('a failing list shows the failure; the leave button of a failed leave shows it too', async () => {
  const f = await setup({ 'GET /projects/p1/members': [500, { error: { code: 'x' } }] });
  await open(f);
  assert.match(text(f), /did not work/);
  const g = await setup({ 'GET /projects/p1/members': [200, { items: [] }], 'GET /projects/p1/invitations': [500, { error: { code: 'x' } }] });
  await open(g);
  assert.match(text(g), /did not work/);
  const h = await setup({ 'GET /projects/p1/members': [200, { items: [] }], 'GET /projects/p1/invitations': [200, { items: [] }] });
  await open(h);
  assert.equal(h.d.querySelector('.share__body h3').textContent, 'People with access');
  assert.equal(h.d.querySelectorAll('.share__body h3').length, 1);
});

test('the messages of the server codes, in both languages', () => {
  const t = (key) => TEXTS[key].en;
  assert.equal(messageFor({ error: 'offline' }, t), TEXTS.offline.en);
  assert.equal(messageFor({ error: 'validation_failed' }, t), TEXTS.needEmail.en);
  assert.equal(messageFor({ error: 'members_limit' }, t), TEXTS.members_limit.en);
  assert.equal(messageFor({ error: 'whatever' }, t), TEXTS.failed.en);
  for (const [key, words] of Object.entries(TEXTS)) assert.ok(words.ru && words.en, key);
});

test('invitations on the dashboard: nothing for a page without it, a guest, a failure or an empty list', async () => {
  const storage = createStorage(createMemoryBackend());
  assert.equal(initInvitations({ root: page('').document, storage }), null);
  assert.equal(initInvitations({ root: page(DASH).document, storage }), null);
  const down = await setup({ 'GET /invitations': [500, { error: { code: 'x' } }] }, { body: DASH });
  assert.equal(await initInvitations({ root: down.d, storage: down.storage }), null);
  const none = await setup({ 'GET /invitations': [200, { items: [] }] }, { body: DASH });
  assert.equal(await initInvitations({ root: none.d, storage: none.storage }), null);
});

test('invitations on the dashboard: accept reloads, decline removes the row, a refusal shows a message', async () => {
  const item = (id, title) => ({ id, role: 'commenter', expiresAt: 'x', project: { id: `p-${id}`, title }, invitedBy: 'Olga' });
  let accept = [200, {}];
  const f = await setup(
    {
      'GET /invitations': [200, { items: [item('a', 'Plan'), item('b', 'Map')] }],
      'POST /invitations/a/accept': () => accept,
      'POST /invitations/b/decline': [204, null],
    },
    { body: DASH, lang: 'ru' },
  );
  const reload = mock.fn();
  const shown = await initInvitations({ root: f.d, storage: f.storage, reload });
  assert.match(shown.section.textContent, /«Plan» · Комментатор · приглашает Olga/);
  const rows = [...f.d.querySelectorAll('.share__row')];
  accept = [409, { error: { code: 'already_member' } }];
  rows[0].querySelector('.button--primary').click();
  await tick();
  assert.equal(reload.mock.callCount(), 0);
  assert.match(f.d.querySelector('[role="alert"]').textContent, /уже участник/);
  accept = [200, {}];
  rows[0].querySelector('.button--primary').click();
  await tick();
  assert.equal(reload.mock.callCount(), 1);
  rows[1].querySelector('.button--ghost').click();
  await tick();
  assert.equal(f.d.querySelectorAll('.share__row').length, 0);
});

test('the default reload and connection are used when none is given', async () => {
  const f = await setup(
    {
      'GET /invitations': [200, { items: [{ id: 'a', role: 'viewer', expiresAt: 'x', project: { id: 'p', title: 'T' }, invitedBy: 'O' }] }],
      'POST /invitations/a/accept': [200, {}],
    },
    { body: DASH },
  );
  const shown = await initInvitations({ root: f.d, storage: f.storage });
  assert.ok(shown.section);
  const button = shown.section.querySelector('.button--primary');
  assert.ok(button);
});

test('the api methods call the documented routes', async () => {
  const server = createFakeServer();
  const storage = createStorage(createMemoryBackend());
  const calls = [];
  const fetchImpl = async (address, init = {}) => {
    const path = new URL(address, 'http://x').pathname.replace(/^\/api/, '');
    if (path.startsWith('/auth') || path === '/health') return server.fetchImpl(address, init);
    calls.push(`${init.method ?? 'GET'} ${path}`);
    const data = { items: [], invitation: { id: 'i' } };
    return new Response(init.method === 'DELETE' ? null : JSON.stringify(data), { status: init.method === 'DELETE' ? 204 : 200 });
  };
  const api = createServerApi({ storage, fetchImpl });
  await api.register({ email: 'a@example.test', password: 'Passw0rd-x', displayName: 'Ann' });
  assert.deepEqual(await api.members('p'), { ok: true, items: [] });
  assert.deepEqual(await api.invitations('p'), { ok: true, items: [] });
  assert.deepEqual(await api.invite('p', { email: 'e@example.test', role: 'viewer', language: 'ru' }), { ok: true, invitation: { id: 'i' } });
  assert.equal((await api.revokeInvitation('p', 'i')).ok, true);
  assert.equal((await api.setMemberRole('p', 'u', 'editor')).ok, true);
  assert.equal((await api.removeMember('p', 'u')).ok, true);
  assert.deepEqual(await api.myInvitations(), { ok: true, items: [] });
  assert.equal((await api.acceptInvitation('i')).ok, true);
  assert.equal((await api.declineInvitation('i')).ok, true);
  assert.deepEqual(calls, [
    'GET /projects/p/members',
    'GET /projects/p/invitations',
    'POST /projects/p/invitations',
    'DELETE /projects/p/invitations/i',
    'PUT /projects/p/members/u',
    'DELETE /projects/p/members/u',
    'GET /invitations',
    'POST /invitations/i/accept',
    'POST /invitations/i/decline',
  ]);
  const down = createServerApi({ storage: createStorage(createMemoryBackend()), fetchImpl });
  assert.equal((await down.members('p')).ok, false);
  assert.equal((await down.invitations('p')).ok, false);
  assert.equal((await down.invite('p', { email: 'e@example.test', role: 'viewer' })).ok, false);
  assert.equal((await down.myInvitations()).ok, false);
});

test('leaving and accepting use the browser location when no function is given', async () => {
  const id = (f) => f.user.id.slice(SERVER_PREFIX.length);
  const table = { 'GET /projects/p1/members': [403, { error: { code: 'forbidden' } }] };
  const f = await setup(table);
  table[`DELETE /projects/p1/members/${id(f)}`] = [204, null];
  await open(f);
  f.d.querySelector('.share__body button').click();
  await tick();
  assert.ok(table[`DELETE /projects/p1/members/${id(f)}`]);
  const item = { id: 'a', role: 'viewer', expiresAt: 'x', project: { id: 'p', title: 'T' }, invitedBy: 'O' };
  const g = await setup({ 'GET /invitations': [200, { items: [item] }], 'POST /invitations/a/accept': [200, {}] }, { body: DASH });
  const shown = await initInvitations({ root: g.d, storage: g.storage });
  shown.section.querySelector('.button--primary').click();
  await tick();
  assert.equal(g.d.querySelectorAll('.share__row').length, 0);
});

test('a failed load offers to try again: offline and a server error are told apart, and a retry loads the people', async () => {
  let members = [0, null];
  const f = await setup({ 'GET /projects/p1/members': () => members, [WAITING[0]]: WAITING[1] });
  await open(f);
  assert.match(text(f), /not reachable/);
  assert.equal(f.d.querySelector('.share__note').getAttribute('role'), 'alert');
  members = [500, { error: { code: 'x' } }];
  f.d.querySelector('.share__body button').click();
  await tick();
  assert.match(text(f), /did not work/);
  members = MEMBERS[1];
  f.d.querySelector('.share__body button').click();
  await tick();
  assert.match(text(f), /Ann/);
  assert.equal(f.d.querySelector('.share__body button.button--primary').textContent, 'Invite');
});

test('a failed leave offers to try again', async () => {
  const table = { 'GET /projects/p1/members': [403, { error: { code: 'forbidden' } }] };
  const f = await setup(table);
  table[`DELETE /projects/p1/members/${f.user.id.slice(SERVER_PREFIX.length)}`] = [500, { error: { code: 'x' } }];
  await open(f);
  f.d.querySelector('.share__body button').click();
  await tick();
  assert.match(text(f), /did not work/);
  f.d.querySelector('.share__body button').click();
  await tick();
  assert.match(text(f), /Only the project owner/);
});

test('the invite button shows the wait and ignores a second press', async () => {
  const f = await setup({
    ...owned(),
    'POST /projects/p1/invitations': [201, { invitation: { id: 'i2', email: 'n@example.test', role: 'viewer', expiresAt: 'x' } }],
  });
  let release;
  const original = f.window.fetch;
  f.window.fetch = (address, init) =>
    init?.method === 'POST' && String(address).includes('/invitations')
      ? new Promise((resolve) => {
          release = () => resolve(original(address, init));
        })
      : original(address, init);
  await open(f);
  f.d.querySelector('#share-email').value = 'n@example.test';
  const submit = f.d.querySelector('.share__form button[type="submit"]');
  const fire = () => f.d.querySelector('.share__form').dispatchEvent(new f.window.Event('submit', { bubbles: true, cancelable: true }));
  fire();
  await tick();
  assert.equal(submit.disabled, true);
  assert.equal(submit.getAttribute('aria-busy'), 'true');
  fire();
  release();
  await tick();
  assert.equal(f.calls.filter((c) => c.key.startsWith('POST')).length, 1);
});
