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
const html = Object.fromEntries(['app/confirm.html', 'en/app/confirm.html', 'app/register.html'].map((n) => [n, readFileSync(`site/${n}`, 'utf8')]));
const settle = () => new Promise((resolve) => setTimeout(resolve, 25));
const person = { email: 'ann@example.test', displayName: 'Ann' };
const PASSWORD = 'Passw0rd-xyz-2026';

const confirmingServer = async () => {
  const server = createFakeServer();
  server.state.confirmRequired = true;
  const api = createServerApi({ storage: memory(), fetchImpl: server.fetchImpl });
  assert.deepEqual(await api.register(person), { ok: true, pending: true });
  assert.equal(JSON.parse(server.state.bodies.at(-1)).password, undefined, 'no password goes to the server at registration');
  return server;
};

const open = (server, hash = '', { storage = memory(), name = 'app/confirm.html' } = {}) => {
  const window = new JSDOM(html[name], { url: `http://localhost/${name}${hash}` }).window;
  window.fetch = server.fetchImpl;
  const navigate = mock.fn();
  const api = initEmailConfirm({ root: window.document, storage, crypto: globalThis.crypto, navigate });
  const $ = (selector) => window.document.querySelector(selector);
  const fill = (a, b = a) => {
    $('#confirm-password').value = a;
    $('#confirm-password-again').value = b;
  };
  const resend = async (email) => {
    $('#confirm-email').value = email;
    await api.resend();
    return $('#confirm-resend [data-confirm-message]').textContent;
  };
  const setLine = () => $('#confirm-set [data-confirm-message]').textContent;
  return {
    window,
    navigate,
    api,
    storage,
    resend,
    fill,
    setLine,
    line: () => $('#confirm-message').textContent,
    set: $('#confirm-set'),
    resendForm: $('#confirm-resend'),
  };
};

test('the link opens the password form, the password and the link are sent together once, and no token stays in the address', async () => {
  const server = await confirmingServer();
  const { token } = server.state.links[0];
  const view = open(server, `#token=${token}`);
  assert.equal(view.api.token(), token);
  assert.equal(view.window.location.hash, '');
  assert.equal(view.set.hidden, false);
  assert.equal(view.resendForm.hidden, true);
  assert.match(view.line(), /Задайте пароль/);
  view.fill(PASSWORD);
  assert.equal(await view.api.choose(), true);
  assert.equal(view.navigate.mock.calls[0].arguments[0], 'welcome.html');
  assert.notEqual(currentUser(view.storage), null);
  const again = open(server, `#token=${token}`);
  again.fill(PASSWORD);
  assert.equal(await again.api.choose(), false);
  assert.match(again.line(), /Ссылка недействительна/);
  assert.equal(again.set.hidden, true);
  assert.equal(again.resendForm.hidden, false);
});

test('a weak or different password is refused on the page and the link is kept', async () => {
  const server = await confirmingServer();
  const view = open(server, `#token=${server.state.links[0].token}`);
  const sent = server.state.calls.length;
  view.fill('short');
  assert.equal(await view.api.choose(), false);
  assert.match(view.setLine(), /Пароль не принят/);
  view.fill(PASSWORD, `${PASSWORD}x`);
  assert.equal(await view.api.choose(), false);
  assert.match(view.setLine(), /не совпадают/);
  assert.equal(server.state.calls.length, sent);
  view.fill(PASSWORD);
  assert.equal(await view.api.choose(), true);
});

test('a server refusal is told, a second click while sending is ignored, a broken storage is told', async () => {
  const server = await confirmingServer();
  const token = server.state.links[0].token;
  const view = open(server, `#token=${token}`);
  view.fill(PASSWORD);
  server.state.failWith = { status: 429, code: 'rate_limited' };
  assert.equal(await view.api.choose(), false);
  assert.match(view.setLine(), /Слишком много/);
  assert.equal(view.set.hidden, false);
  server.state.failWith = { status: 400, code: 'validation_failed' };
  view.fill(PASSWORD);
  assert.equal(await view.api.choose(), false);
  assert.match(view.setLine(), /не принял/);
  server.state.failWith = null;
  view.fill(PASSWORD);
  const before = server.state.calls.length;
  const [first, second] = await Promise.all([view.api.choose(), view.api.choose()]);
  assert.deepEqual([first, second], [true, false]);
  assert.equal(server.state.calls.length - before, 1);

  const other = await confirmingServer();
  const storage = { get: () => null, set: () => false, remove: () => false };
  const broken = open(other, `#token=${other.state.links[0].token}`, { storage });
  broken.fill(PASSWORD);
  assert.equal(await broken.api.choose(), false);
  assert.match(broken.setLine(), /не принял/);
});

test('without a link a new letter can be asked for, and every refusal is told, in English too', async () => {
  const server = await confirmingServer();
  const view = open(server);
  assert.match(view.line(), /Откройте ссылку/);
  assert.equal(view.resendForm.hidden, false);
  assert.match(await view.resend('nope'), /Введите адрес/);
  assert.match(await view.resend(person.email), /отправлено новое письмо/);
  server.state.failWith = { status: 503, code: 'mail_unavailable' };
  assert.match(await view.resend(person.email), /Письмо сейчас не отправить/);
  server.state.failWith = null;
  const [first, second] = await Promise.all([view.resend(person.email), view.resend(person.email)]);
  assert.equal(typeof first, 'string');
  assert.equal(typeof second, 'string');
  const en = open(server, '', { name: 'en/app/confirm.html' });
  assert.match(await en.resend(person.email), /new letter has been sent/);
});

test('a page without the forms is left alone', () => {
  const window = new JSDOM('<p></p>').window;
  assert.equal(initEmailConfirm({ root: window.document }), null);
});

test('with a server the registration form drops the password fields and says that the address waits for the letter', async () => {
  const server = await confirmingServer();
  const window = new JSDOM(html['app/register.html'], { url: 'http://localhost/' }).window;
  window.fetch = server.fetchImpl;
  const navigate = mock.fn();
  initAuthForm({ root: window.document, storage: memory(), navigate, crypto: globalThis.crypto });
  const $ = (selector) => window.document.querySelector(selector);
  for (let i = 0; i < 40 && $('#password-later').hidden; i += 1) await settle();
  assert.equal($('#password').closest('.form__field').hidden, true);
  assert.equal($('#confirm').closest('.form__field').hidden, true);
  $('#name').value = 'Bob';
  $('#email').value = 'bob@example.test';
  $('#auth-form').dispatchEvent(new window.Event('submit', { cancelable: true, bubbles: true }));
  for (let i = 0; i < 160 && $('#auth-error').textContent === ''; i += 1) await settle();
  assert.match($('#auth-error').textContent, /Проверьте почту/);
  assert.equal(navigate.mock.calls.length, 0);
});

test('without a server the registration form keeps the password fields', async () => {
  const server = createFakeServer();
  server.state.down = true;
  const window = new JSDOM(html['app/register.html'], { url: 'http://localhost/' }).window;
  window.fetch = server.fetchImpl;
  initAuthForm({ root: window.document, storage: memory(), navigate: mock.fn(), crypto: globalThis.crypto });
  await settle();
  assert.equal(window.document.querySelector('#password').closest('.form__field').hidden, false);
});

test('submitting either form by the keyboard runs the same action without leaving the page', async () => {
  const server = await confirmingServer();
  const { token } = server.state.links[0];
  const view = open(server, `#token=${token}`);
  const submit = (form) => {
    const event = new view.window.Event('submit', { cancelable: true, bubbles: true });
    form.dispatchEvent(event);
    return event.defaultPrevented;
  };
  view.fill(PASSWORD);
  assert.equal(submit(view.set), true);
  await settle();
  assert.equal(view.navigate.mock.calls.length, 1);
  const other = open(server);
  other.window.document.querySelector('#confirm-email').value = 'not-an-address';
  assert.equal(submit(other.resendForm), true);
  await settle();
  assert.notEqual(other.window.document.querySelector('#confirm-resend [data-confirm-message]').textContent, '');
});

test('an error code the page does not know is told as a server failure, and the default navigation is the window location', async () => {
  const server = await confirmingServer();
  const { token } = server.state.links[0];
  const make = (fetchImpl) => {
    const window = new JSDOM(html['app/confirm.html'], { url: `http://localhost/app/confirm.html#token=${token}` }).window;
    window.fetch = fetchImpl;
    const api = initEmailConfirm({ root: window.document, storage: memory(), crypto: globalThis.crypto });
    const $ = (selector) => window.document.querySelector(selector);
    $('#confirm-password').value = PASSWORD;
    $('#confirm-password-again').value = PASSWORD;
    return { api, $ };
  };
  const odd = make(async () => new Response(JSON.stringify({ error: 'something_new' }), { status: 418, headers: { 'content-type': 'application/json' } }));
  await odd.api.choose();
  assert.notEqual(odd.$('#confirm-set [data-confirm-message]').textContent, '');
  const real = make(server.fetchImpl);
  await real.api.choose();
  assert.equal(real.$('#confirm-set [data-confirm-message]').textContent, '');
});
