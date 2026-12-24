import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mock, test } from 'node:test';
import { JSDOM } from 'jsdom';
import { initAuthForm } from '../../site/js/components/auth.js';
import { initEmailConfirm } from '../../site/js/components/email-confirm.js';
import { currentUser } from '../../site/js/storage/accounts.js';
import { createServerApi } from '../../site/js/storage/server-api.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';
import { createFakeServer } from './fake-server.js';

const memory = () => createStorage(createMemoryBackend());
const html = Object.fromEntries(['app/confirm.html', 'app/register.html', 'app/login.html'].map((n) => [n, readFileSync(`site/${n}`, 'utf8')]));
const settle = () => new Promise((resolve) => setTimeout(resolve, 25));
const person = { email: 'ann@example.test', password: 'Passw0rd-x', displayName: 'Ann' };

const confirmingServer = async () => {
  const server = createFakeServer();
  server.state.confirmRequired = true;
  const api = createServerApi({ storage: memory(), fetchImpl: server.fetchImpl });
  assert.deepEqual(await api.register(person), { ok: true, pending: true });
  return server;
};

const open = (server, hash = '', storage = memory()) => {
  const window = new JSDOM(html['app/confirm.html'], { url: `http://localhost/app/confirm.html${hash}` }).window;
  window.fetch = server.fetchImpl;
  const navigate = mock.fn();
  const api = initEmailConfirm({ root: window.document, storage, crypto: globalThis.crypto, navigate });
  const $ = (selector) => window.document.querySelector(selector);
  const resend = async (email) => {
    $('#confirm-email').value = email;
    $('#confirm-resend').dispatchEvent(new window.Event('submit', { cancelable: true, bubbles: true }));
    await settle();
    return $('[data-confirm-message]').textContent;
  };
  return { window, navigate, api, storage, resend, line: () => $('#confirm-message').textContent, form: $('#confirm-resend') };
};

test('the link of the letter signs the person in once and leaves no token in the address', async () => {
  const server = await confirmingServer();
  const { token } = server.state.links[0];
  const first = open(server, `#token=${token}`);
  assert.equal(await first.api.ready, true);
  assert.equal(first.api.token(), token);
  assert.equal(first.window.location.hash, '');
  assert.equal(first.navigate.mock.calls[0].arguments[0], 'welcome.html');
  assert.notEqual(currentUser(first.storage), null);
  const again = open(server, `#token=${token}`);
  assert.equal(await again.api.ready, false);
  assert.match(again.line(), /Ссылка недействительна/);
  assert.equal(again.form.hidden, false);
});

test('a broken storage after the confirmation is told', async () => {
  const server = await confirmingServer();
  const storage = { get: () => null, set: () => false, remove: () => false };
  const view = open(server, `#token=${server.state.links[0].token}`, storage);
  assert.equal(await view.api.ready, false);
  assert.notEqual(view.line(), '');
});

test('without a link a new letter can be asked for, and every refusal is told', async () => {
  const server = await confirmingServer();
  const view = open(server);
  assert.equal(await view.api.ready, false);
  assert.match(view.line(), /Откройте ссылку/);
  assert.match(await view.resend('nope'), /Введите адрес/);
  assert.match(await view.resend(person.email), /отправлено новое письмо/);
  server.state.failWith = { status: 503, code: 'mail_unavailable' };
  assert.match(await view.resend(person.email), /Письмо сейчас не отправить/);
  server.state.failWith = { status: 500, code: 'internal_error' };
  assert.match(await view.resend(person.email), /не принял/);
});

test('a page without the form is left alone', () => {
  const window = new JSDOM('<p></p>').window;
  assert.equal(initEmailConfirm({ root: window.document }), null);
});

test('registration and sign-in say that the address waits for the letter', async () => {
  const server = await confirmingServer();
  const send = async (name, values) => {
    const window = new JSDOM(html[name], { url: 'http://localhost/' }).window;
    window.fetch = server.fetchImpl;
    const navigate = mock.fn();
    initAuthForm({ root: window.document, storage: memory(), navigate, crypto: globalThis.crypto });
    for (const [id, value] of Object.entries(values)) window.document.querySelector(`#${id}`).value = value;
    window.document.querySelector('#auth-form').dispatchEvent(new window.Event('submit', { cancelable: true, bubbles: true }));
    const summary = () => window.document.querySelector('#auth-error').textContent;
    for (let i = 0; i < 160 && summary() === ''; i += 1) await settle();
    assert.equal(navigate.mock.calls.length, 0);
    return summary();
  };
  const { password } = person;
  assert.match(await send('app/register.html', { name: 'Bob', email: 'bob@example.test', password, confirm: password }), /Проверьте почту/);
  assert.match(await send('app/login.html', { email: person.email, password }), /не подтверждена/);
});

test('the default navigation, a second click while sending, and an empty answer of the server', async () => {
  const server = await confirmingServer();
  const window = new JSDOM(html['app/confirm.html'], { url: `http://localhost/app/confirm.html#token=${server.state.links[0].token}` }).window;
  window.fetch = server.fetchImpl;
  const storage = memory();
  assert.equal(await initEmailConfirm({ root: window.document, storage, crypto: globalThis.crypto }).ready, true);

  const view = open(server);
  const before = server.state.calls.length;
  await Promise.all([view.resend(person.email), view.resend(person.email)]);
  assert.equal(server.state.calls.length - before, 1);

  const empty = createServerApi({ storage: memory(), fetchImpl: async () => new Response('', { status: 200 }) });
  assert.equal((await empty.register(person)).error, 'offline');
  assert.equal((await empty.login(person)).error, 'offline');
});
