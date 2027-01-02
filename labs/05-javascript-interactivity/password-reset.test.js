import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mock, test } from 'node:test';
import { JSDOM } from 'jsdom';
import { initPasswordReset } from '../../site/js/components/password-reset.js';
import { createServerApi } from '../../site/js/storage/server-api.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const TOKEN = 'a'.repeat(43);
const memory = () => createStorage(createMemoryBackend());
const reply = (status, data) => new Response(data === undefined ? null : JSON.stringify(data), { status });

const scripted = (routes) => {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    const path = new URL(url, 'http://x').pathname.replace(/^\/api/, '');
    calls.push({ path, body: init.body ? JSON.parse(init.body) : null });
    if (path === '/health') return reply(200, { status: 'ok' });
    const handler = routes[path];
    if (!handler) throw new TypeError('no route');
    return handler(init);
  };
  return { fetchImpl, calls };
};

const page = (name, hash = '') => {
  const html = readFileSync(`site/${name}`, 'utf8');
  const window = new JSDOM(html, { url: `http://localhost/${name}${hash}` }).window;
  return window;
};
const setup = ({ name = 'app/reset.html', hash = '', routes = {}, extra = {} } = {}) => {
  const window = page(name, hash);
  const server = scripted(routes);
  const storage = memory();
  const navigate = mock.fn();
  const api = initPasswordReset({ root: window.document, storage, navigate, fetchImpl: server.fetchImpl, ...extra });
  return { window, document: window.document, server, storage, navigate, api };
};
const submit = async (document, id) => {
  document.querySelector(`#${id}`).dispatchEvent(new document.defaultView.Event('submit', { cancelable: true, bubbles: true }));
  for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setImmediate(resolve));
};
const messageOf = (document, id) => document.querySelector(`#${id} [data-reset-message]`);
const fillRequest = (document, value) => (document.querySelector('#reset-email').value = value);
const fillConfirm = (document, password, again = password) => {
  document.querySelector('#reset-password').value = password;
  document.querySelector('#reset-confirm-password').value = again;
};

test('without a page that has the forms the component does nothing', () => {
  const window = new JSDOM('<main></main>').window;
  assert.equal(initPasswordReset({ root: window.document, storage: memory() }), null);
});

test('without a token in the address the request form is shown and the confirm form is hidden', () => {
  const { document, api } = setup();
  assert.equal(document.querySelector('#reset-request').hidden, false);
  assert.equal(document.querySelector('#reset-confirm').hidden, true);
  assert.equal(api.token(), null);
});

test('a token in the fragment opens the confirm form and is removed from the address', () => {
  const { document, window, api } = setup({ hash: `#token=${TOKEN}` });
  assert.equal(document.querySelector('#reset-request').hidden, true);
  assert.equal(document.querySelector('#reset-confirm').hidden, false);
  assert.equal(api.token(), TOKEN);
  assert.equal(window.location.hash, '');
  assert.equal(window.location.pathname, '/app/reset.html');
});

test('a malformed fragment is ignored', () => {
  const { api, document } = setup({ hash: '#token=short' });
  assert.equal(api.token(), null);
  assert.equal(document.querySelector('#reset-request').hidden, false);
});

test('request: a wrong email is refused on the page and nothing is sent', async () => {
  const { document, server, api } = setup();
  await api.ready;
  const asked = server.calls.length;
  fillRequest(document, 'nope');
  await submit(document, 'reset-request');
  assert.equal(messageOf(document, 'reset-request').hidden, false);
  assert.equal(server.calls.length, asked);
});

test('request: the same neutral answer is shown after a good request', async () => {
  const { document, server } = setup({ routes: { '/auth/password-reset/request': () => reply(202, { status: 'accepted' }) } });
  fillRequest(document, ' Ann@Example.test ');
  await submit(document, 'reset-request');
  const line = messageOf(document, 'reset-request');
  assert.equal(line.hidden, false);
  assert.equal(line.getAttribute('role'), 'status');
  assert.match(line.textContent, /Если аккаунт/);
  assert.deepEqual(server.calls.at(-1), { path: '/auth/password-reset/request', body: { email: 'Ann@Example.test', language: 'ru' } });
});

test('request: the English page answers in English', async () => {
  const { document } = setup({ name: 'en/app/reset.html', routes: { '/auth/password-reset/request': () => reply(202, { status: 'accepted' }) } });
  fillRequest(document, 'ann@example.test');
  await submit(document, 'reset-request');
  assert.match(messageOf(document, 'reset-request').textContent, /If an account/);
});

test('request: no server, too many requests and a server error each get their own line', async () => {
  const none = setup();
  none.server.fetchImpl = null;
  const offline = initPasswordReset({
    root: none.document,
    storage: none.storage,
    fetchImpl: async () => {
      throw new TypeError('down');
    },
  });
  assert.ok(offline);
  fillRequest(none.document, 'ann@example.test');
  await submit(none.document, 'reset-request');
  assert.match(messageOf(none.document, 'reset-request').textContent, /Сервер недоступен/);

  const busy = setup({ routes: { '/auth/password-reset/request': () => reply(429, { error: { code: 'rate_limited' } }) } });
  fillRequest(busy.document, 'ann@example.test');
  await submit(busy.document, 'reset-request');
  assert.match(messageOf(busy.document, 'reset-request').textContent, /Слишком много/);
  assert.equal(messageOf(busy.document, 'reset-request').getAttribute('role'), 'alert');

  const down = setup({ routes: { '/auth/password-reset/request': () => reply(503, { error: { code: 'mail_unavailable' } }) } });
  fillRequest(down.document, 'ann@example.test');
  await submit(down.document, 'reset-request');
  assert.match(messageOf(down.document, 'reset-request').textContent, /Письмо сейчас не отправить/);

  const broken = setup({ routes: { '/auth/password-reset/request': () => reply(500, { error: { code: 'internal_error' } }) } });
  fillRequest(broken.document, 'ann@example.test');
  await submit(broken.document, 'reset-request');
  assert.match(messageOf(broken.document, 'reset-request').textContent, /Сервер не принял/);
});

test('request: a second submit while one is running is ignored', async () => {
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  const { document, server } = setup({
    routes: {
      '/auth/password-reset/request': async () => {
        await gate;
        return reply(202, { status: 'accepted' });
      },
    },
  });
  fillRequest(document, 'ann@example.test');
  const form = document.querySelector('#reset-request');
  form.dispatchEvent(new document.defaultView.Event('submit', { cancelable: true }));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(form.querySelector('[type="submit"]').disabled, true);
  await submit(document, 'reset-request');
  release();
  for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setImmediate(resolve));
  assert.equal(server.calls.filter((c) => c.path === '/auth/password-reset/request').length, 1);
  assert.equal(form.querySelector('[type="submit"]').disabled, false);
});

test('confirm: a weak password, then a mismatch, are refused before the server is asked', async () => {
  const { document, server } = setup({ hash: `#token=${TOKEN}` });
  fillConfirm(document, 'short');
  await submit(document, 'reset-confirm');
  assert.match(messageOf(document, 'reset-confirm').textContent, /Пароль не принят/);
  fillConfirm(document, 'correct horse battery', 'other horse battery');
  await submit(document, 'reset-confirm');
  assert.match(messageOf(document, 'reset-confirm').textContent, /не совпадают/);
  assert.equal(server.calls.length, 0);
});

test('confirm: success forgets the old session, leaves a note and goes to the sign-in page', async () => {
  const { document, server, storage, navigate } = setup({
    hash: `#token=${TOKEN}`,
    routes: { '/auth/password-reset/confirm': () => reply(204) },
  });
  storage.set('server.session', { refreshToken: 'old', user: { id: 'u' } });
  fillConfirm(document, 'correct horse battery');
  await submit(document, 'reset-confirm');
  assert.deepEqual(server.calls.at(-1), { path: '/auth/password-reset/confirm', body: { token: TOKEN, password: 'correct horse battery' } });
  assert.equal(document.querySelector('#reset-password').value, '');
  assert.deepEqual(navigate.mock.calls[0].arguments, ['login.html']);
  assert.match(storage.get('flash').text, /Пароль изменён/);
});

test('confirm: the default navigation goes through the location of the page', async () => {
  const window = page('app/reset.html');
  const assign = mock.fn();
  const server = scripted({ '/auth/password-reset/confirm': () => reply(204) });
  const view = {
    location: { hash: `#token=${TOKEN}`, pathname: '/app/reset.html', search: '', assign },
    history: { replaceState() {} },
    fetch: server.fetchImpl,
  };
  const root = { querySelector: (selector) => window.document.querySelector(selector), documentElement: window.document.documentElement, defaultView: view };
  initPasswordReset({ root, storage: memory() });
  fillConfirm(window.document, 'correct horse battery');
  await submit(window.document, 'reset-confirm');
  assert.deepEqual(assign.mock.calls[0].arguments, ['login.html']);
});

test('confirm: an invalid link and a busy server show their own lines and keep the form', async () => {
  const bad = setup({
    hash: `#token=${TOKEN}`,
    routes: { '/auth/password-reset/confirm': () => reply(400, { error: { code: 'invalid_reset_token' } }) },
  });
  fillConfirm(bad.document, 'correct horse battery');
  await submit(bad.document, 'reset-confirm');
  assert.match(messageOf(bad.document, 'reset-confirm').textContent, /Ссылка недействительна/);
  assert.equal(bad.navigate.mock.callCount(), 0);

  const busy = setup({
    name: 'en/app/reset.html',
    hash: `#token=${TOKEN}`,
    routes: { '/auth/password-reset/confirm': () => reply(429, { error: { code: 'rate_limited' } }) },
  });
  fillConfirm(busy.document, 'correct horse battery');
  await submit(busy.document, 'reset-confirm');
  assert.match(messageOf(busy.document, 'reset-confirm').textContent, /Too many requests/);
});

test('the password meter on the confirm form follows the typing', () => {
  const { document } = setup({ hash: `#token=${TOKEN}` });
  const input = document.querySelector('#reset-password');
  input.value = 'correct horse battery';
  input.dispatchEvent(new document.defaultView.Event('input'));
  assert.notEqual(document.querySelector('[data-meter-text]').textContent, '');
});

test('server api: both calls use their paths, and a reset forgets only on success', async () => {
  const storage = memory();
  storage.set('server.session', { refreshToken: 'old', user: { id: 'u' } });
  const server = scripted({
    '/auth/password-reset/request': (init) => (['ru', 'en'].includes(JSON.parse(init.body).language) ? reply(202, { status: 'accepted' }) : reply(400, {})),
    '/auth/password-reset/confirm': (init) => (JSON.parse(init.body).token === 'good' ? reply(204) : reply(400, { error: { code: 'invalid_reset_token' } })),
  });
  const api = createServerApi({ storage, fetchImpl: server.fetchImpl });
  assert.equal((await api.requestPasswordReset({ email: 'a@example.test', language: 'en' })).status, 202);
  const failed = await api.resetPassword({ token: 'bad', password: 'x' });
  assert.equal(failed.error, 'invalid_reset_token');
  assert.equal(api.signedIn(), true);
  assert.equal((await api.resetPassword({ token: 'good', password: 'x' })).ok, true);
  assert.equal(api.signedIn(), false);
});

test('both reset pages and both sign-in pages link to each other', () => {
  for (const [folder, text] of [
    ['app', 'восстановить пароль по почте'],
    ['en/app', 'recover the password by email'],
  ]) {
    const login = readFileSync(`site/${folder}/login.html`, 'utf8');
    assert.match(login, new RegExp(`href="reset.html">${text}</a>`));
    const reset = readFileSync(`site/${folder}/reset.html`, 'utf8');
    assert.match(reset, /href="login.html"/);
  }
  assert.match(readFileSync('site/app/reset.html', 'utf8'), /href="..\/en\/app\/reset.html"/);
  assert.match(readFileSync('site/en/app/reset.html', 'utf8'), /href="..\/..\/app\/reset.html"/);
});

test('the field with the error is marked and tied to the message', async () => {
  const { document } = setup();
  const email = document.querySelector('#reset-email');
  email.value = 'nope';
  await submit(document, 'reset-request');
  assert.equal(email.getAttribute('aria-invalid'), 'true');
  assert.match(email.getAttribute('aria-describedby'), /reset-request-message/);
  email.value = 'a@b.co';
  await submit(document, 'reset-request');
  assert.equal(email.hasAttribute('aria-invalid'), false);
  assert.equal(email.getAttribute('aria-describedby'), 'reset-email-hint');
});
