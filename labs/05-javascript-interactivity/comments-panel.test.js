import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { initCommentsPanel, messageFor, toThreads, TEXTS } from '../../site/js/components/comments-panel.js';
import { SERVER_PREFIX, createAccountStore } from '../../site/js/storage/accounts.js';
import { createServerApi } from '../../site/js/storage/server-api.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';
import { createFakeServer } from './fake-server.js';

const EDITOR =
  '<main class="app-page--editor"><button data-action="comments" aria-expanded="false">C</button><div class="canvas__remote"><svg><g class="notation__node" data-id="A"></g><g class="notation__node" data-id="B"></g></svg></div></main>';
const tick = () => new Promise((resolve) => setTimeout(resolve, 15));
const page = (body, lang = 'en', url = 'http://localhost/app/editor.html?p=L1') =>
  new JSDOM(`<!doctype html><html lang="${lang}"><body>${body}</body></html>`, { url }).window;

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
  return { window, d: window.document, storage, me: user.id.slice(SERVER_PREFIX.length), calls };
};

const c = (id, over = {}) => ({
  id,
  parentId: null,
  elementId: null,
  body: `text ${id}`,
  author: { id: 'other', displayName: 'Ann' },
  resolved: false,
  resolvedAt: null,
  createdAt: '2027-01-01T10:00:00Z',
  updatedAt: '2027-01-01T10:00:00Z',
  ...over,
});
const list = (items, canComment = true) => ['GET /projects/p1/comments', [200, { items, canComment, canManage: false }]];
const open = async (f, options = {}) => {
  const api = initCommentsPanel({ root: f.d, storage: f.storage, ...options });
  f.d.querySelector('[data-action="comments"]').click();
  await tick();
  return api;
};
const panel = (f) => f.d.querySelector('#comments-panel');
const text = (f) => panel(f).textContent;
const submit = (f, form) => form.dispatchEvent(new f.window.Event('submit', { cancelable: true, bubbles: true }));

test('a page without the button gets nothing', () => {
  assert.equal(initCommentsPanel({ root: page('').document, storage: createStorage(createMemoryBackend()) }), null);
});

test('a guest and an unsynced project get a note', async () => {
  const window = page(EDITOR);
  const storage = createStorage(createMemoryBackend());
  initCommentsPanel({ root: window.document, storage });
  window.document.querySelector('[data-action="comments"]').click();
  await tick();
  assert.match(window.document.querySelector('#comments-panel').textContent, /sign in/);
  const f = await setup({}, { url: 'http://localhost/app/editor.html?p=ZZ' });
  await open(f);
  assert.match(text(f), /not on the server yet/);
});

test('errors of the list have their own messages', async () => {
  for (const [status, error, pattern] of [
    [0, '', /not reachable/],
    [400, 'validation_failed', /Enter the comment text/],
    [409, 'comments_limit', /limit/],
    [500, 'boom', /did not work/],
  ]) {
    const f = await setup({ 'GET /projects/p1/comments': [status, { error: { code: error } }] });
    await open(f);
    assert.match(text(f), pattern);
  }
});

test('messageFor and toThreads', () => {
  const t = (key) => TEXTS[key].en;
  assert.equal(messageFor({ error: 'offline' }, t), TEXTS.offline.en);
  assert.equal(messageFor({ error: 'x' }, t), TEXTS.failed.en);
  const threads = toThreads([c('1'), c('2', { parentId: '1' }), c('3')]);
  assert.deepEqual(
    threads.map((th) => [th.root.id, th.replies.length]),
    [
      ['1', 1],
      ['3', 0],
    ],
  );
});

test('threads, replies, markers and the resolved filter', async () => {
  const f = await setup({}, {});
  const items = [
    c('1', { elementId: 'A' }),
    c('2', { parentId: '1', author: { id: 'me-placeholder', displayName: 'Olga' } }),
    c('3', { elementId: 'B', resolved: true, createdAt: 'not a date' }),
    c('4', { elementId: 'gone' }),
  ];
  items[1].author.id = f.me;
  const f2 = await setup({ ...Object.fromEntries([list(items)]) });
  items[1].author.id = f2.me;
  await open(f2);
  const t = text(f2);
  assert.match(t, /Element A/);
  assert.match(t, /On the whole diagram/);
  assert.doesNotMatch(t, /text 3/);
  assert.equal(f2.d.querySelectorAll('.comment-marker').length, 2);
  assert.ok(f2.d.querySelector('.comment-marker--resolved'));
  assert.equal(f2.d.querySelector('.comment-marker').getAttribute('aria-label'), 'Comments on element A: 1');
  f2.d.querySelector('#comments-resolved').click();
  assert.match(text(f2), /text 3/);
  assert.match(text(f2), /resolved/);
  assert.equal(f2.d.querySelector('[data-action="comments"]').getAttribute('aria-expanded'), 'true');
});

test('a viewer only reads', async () => {
  const f = await setup({});
  const g = await setup(Object.fromEntries([list([], false)]));
  await open(g);
  assert.match(text(g), /No comments yet/);
  assert.match(text(g), /viewer can only read/);
  assert.equal(g.d.querySelector('textarea'), null);
  assert.ok(f);
});

test('a new comment goes to the selected element, an empty one is refused, a failed one is told', async () => {
  let fail = false;
  const f = await setup({
    ...Object.fromEntries([list([c('1')])]),
    'POST /projects/p1/comments': () => (fail ? [500, { error: { code: 'x' } }] : [201, { comment: c('9') }]),
  });
  await open(f);
  assert.match(text(f), /whole diagram/);
  f.d.querySelector('main').dispatchEvent(new f.window.CustomEvent('dslkit:pick', { detail: { id: 'A' } }));
  assert.match(text(f), /selected element: A/);
  const form = f.d.querySelector('.comments > .comments__body > .comments__form');
  submit(f, form);
  await tick();
  assert.match(text(f), /Enter the comment text/);
  form.querySelector('textarea').value = 'hello';
  fail = true;
  submit(f, form);
  await tick();
  assert.match(text(f), /did not work/);
  fail = false;
  submit(f, f.d.querySelector('.comments > .comments__body > .comments__form'));
  await tick();
  const sent = f.calls.filter((x) => x.key === 'POST /projects/p1/comments');
  assert.deepEqual(sent.at(-1).body, { body: 'hello', elementId: 'A', language: 'en' });
  assert.match(text(f), /Comment added/);
  // the pick of nothing goes back to the whole diagram
  f.d.querySelector('main').dispatchEvent(new f.window.CustomEvent('dslkit:pick', { detail: null }));
  assert.match(text(f), /whole diagram/);
});

test('reply, resolve, reopen and delete', async () => {
  let ok = true;
  const reply = () => (ok ? [200, { comment: c('1') }] : [500, { error: { code: 'x' } }]);
  const f = await setup({});
  const mine = c('1', { author: { id: f.me, displayName: 'Olga' }, elementId: 'A' });
  const g = await setup({
    ...Object.fromEntries([list([mine, c('2', { resolved: true })])]),
    'POST /projects/p1/comments': [201, { comment: c('5') }],
    'PATCH /projects/p1/comments/1': reply,
    'PATCH /projects/p1/comments/2': reply,
    'DELETE /projects/p1/comments/1': () => (ok ? [204, null] : [500, { error: { code: 'x' } }]),
  });
  mine.author.id = g.me;
  await open(g);
  const buttons = () => [...g.d.querySelectorAll('.comments__item button')];
  const named = (label) => buttons().find((b) => b.textContent === label);
  const rform = g.d.querySelector('.comments__item .comments__form');
  rform.querySelector('textarea').value = 'answer';
  submit(g, rform);
  await tick();
  assert.deepEqual(g.calls.find((x) => x.key === 'POST /projects/p1/comments').body, { body: 'answer', parentId: '1', language: 'en' });
  named('Resolve').click();
  await tick();
  assert.deepEqual(g.calls.find((x) => x.key === 'PATCH /projects/p1/comments/1').body, { resolved: true });
  g.d.querySelector('#comments-resolved').click();
  named('Reopen').click();
  await tick();
  ok = false;
  named('Delete').click();
  await tick();
  assert.match(text(g), /did not work/);
  ok = true;
  named('Delete').click();
  await tick();
  assert.ok(g.calls.some((x) => x.key === 'DELETE /projects/p1/comments/1'));
});

test('a marker opens the panel at its thread; keys; the pointer does not pass through', async () => {
  const f = await setup({});
  const g = await setup(Object.fromEntries([list([c('1', { elementId: 'A' })])]));
  initCommentsPanel({ root: g.d, storage: g.storage });
  const opener = g.d.querySelector('[data-action="comments"]');
  opener.click();
  await tick();
  const marker = () => g.d.querySelector('.comment-marker');
  let reached = false;
  g.d.querySelector('.notation__node').addEventListener('pointerdown', () => (reached = true));
  marker().dispatchEvent(new g.window.Event('pointerdown', { bubbles: true }));
  assert.equal(reached, false);
  marker().dispatchEvent(new g.window.KeyboardEvent('keydown', { key: 'a', bubbles: true }));
  marker().dispatchEvent(new g.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  marker().dispatchEvent(new g.window.KeyboardEvent('keydown', { key: ' ', bubbles: true }));
  marker().dispatchEvent(new g.window.Event('click', { bubbles: true }));
  assert.ok(g.d.querySelector('#comment-1'));
  // closed panel: the marker click opens it
  g.d.querySelector('.comments__close').click();
  assert.equal(panel(g).hidden, true);
  marker().dispatchEvent(new g.window.Event('click', { bubbles: true }));
  await tick();
  assert.equal(panel(g).hidden, false);
  assert.ok(f);
});

test('close: the button, Escape and a second press of the opener', async () => {
  const f = await setup(Object.fromEntries([list([])]));
  await open(f);
  panel(f).dispatchEvent(new f.window.KeyboardEvent('keydown', { key: 'a', bubbles: true }));
  assert.equal(panel(f).hidden, false);
  panel(f).dispatchEvent(new f.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(panel(f).hidden, true);
  assert.equal(f.d.querySelector('[data-action="comments"]').getAttribute('aria-expanded'), 'false');
  f.d.querySelector('[data-action="comments"]').click();
  await tick();
  f.d.querySelector('[data-action="comments"]').click();
  assert.equal(panel(f).hidden, true);
});

test('a new drawing gets its markers again; a page without a canvas works', async () => {
  const f = await setup(Object.fromEntries([list([c('1', { elementId: 'A' })])]));
  await open(f);
  const remote = f.d.querySelector('.canvas__remote');
  remote.innerHTML = '<svg><g class="notation__node" data-id="A"></g></svg>';
  await tick();
  assert.equal(f.d.querySelectorAll('.comment-marker').length, 1);
  const g = await setup(Object.fromEntries([list([c('1', { elementId: 'A' })])]), { body: '<button data-action="comments">C</button>' });
  await open(g);
  assert.match(text(g), /Element A/);
});

test('the Russian texts and a marker with a measured box', async () => {
  const f = await setup(Object.fromEntries([list([c('1', { elementId: 'A' })])]), { lang: 'ru' });
  f.window.SVGElement.prototype.getBBox = () => ({ x: 1, y: 2, width: 30 });
  await open(f);
  assert.match(text(f), /Комментарии/);
  assert.equal(f.d.querySelector('.comment-marker').getAttribute('transform'), 'translate(31, 2)');
});
