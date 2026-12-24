import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { JSDOM } from 'jsdom';
import { registerServiceWorker, showUpdateNotice, watchForUpdate } from '../../site/js/components/pwa.js';

const ORIGIN = 'https://dslkit.test';
const workerPath = resolve('site/sw.js');
const workerSource = readFileSync(workerPath, 'utf8');

// A tiny cache storage: caches keyed by name, entries keyed by address.
const fakeCaches = () => {
  const stores = new Map();
  const address = (request) => new URL(typeof request === 'string' ? request : request.url, `${ORIGIN}/`).href;
  const store = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    return stores.get(name);
  };
  return {
    stores,
    open: async (name) => ({
      put: async (request, response) => void store(name).set(address(request), response),
      add: async (path) => {
        store(name).set(address(path), await sandbox.fetch(path));
      },
    }),
    keys: async () => [...stores.keys()],
    delete: async (name) => stores.delete(name),
    match: async (request, options = {}) => {
      const wanted = address(request);
      const strip = (url) => (options.ignoreSearch ? url.split('?')[0] : url);
      for (const entries of stores.values()) {
        for (const [url, response] of entries) if (strip(url) === strip(wanted)) return response;
      }
      return undefined;
    },
  };
};

let sandbox;
const load = ({ failing = new Set() } = {}) => {
  const listeners = {};
  const calls = { skipWaiting: 0, claim: 0, fetched: [] };
  const caches = fakeCaches();
  sandbox = {
    self: {
      addEventListener: (type, handler) => (listeners[type] = handler),
      skipWaiting: () => void calls.skipWaiting++,
      clients: { claim: async () => void calls.claim++, matchAll: async () => [{ id: 'page-1' }] },
      location: new URL(`${ORIGIN}/sw.js`),
    },
    caches,
    Promise,
    Response,
    URL,
    Error,
    setTimeout: (...args) => setTimeout(...args),
    clearTimeout: (...args) => clearTimeout(...args),
    fetch: async (request) => {
      const url = typeof request === 'string' ? new URL(request, `${ORIGIN}/`).href : request.url;
      calls.fetched.push(url);
      if (failing.has('all') || [...failing].some((part) => part !== 'all' && url.includes(part))) throw new TypeError('offline');
      if (url.includes('missing')) return new Response('no', { status: 404 });
      return new Response(`fresh ${url}`, { status: 200 });
    },
  };
  runInNewContext(workerSource, sandbox, { filename: workerPath });
  const wait = [];
  const dispatch = (type, extra = {}) => {
    const event = { waitUntil: (promise) => wait.push(promise), respondWith: (promise) => (event.answer = promise), ...extra };
    listeners[type](event);
    return event;
  };
  return { listeners, calls, caches, sandbox, dispatch, settle: () => Promise.all(wait) };
};
const request = (path, extra = {}) => ({ url: `${ORIGIN}/${path}`, method: 'GET', mode: 'cors', ...extra });
const textOf = async (response) => response.text();

test('the worker installs the shell of the site, one missing file does not stop it, and a new version waits for the user', async () => {
  const worker = load({ failing: new Set(['app/welcome.html']) });
  worker.dispatch('install');
  await worker.settle();
  const names = [...worker.caches.stores.keys()];
  assert.deepEqual(names, ['dslkit-v12']);
  const saved = [...worker.caches.stores.get('dslkit-v12').keys()];
  assert.ok(saved.includes(`${ORIGIN}/app/editor.html`));
  assert.ok(saved.includes(`${ORIGIN}/js/script.js`));
  assert.ok(!saved.includes(`${ORIGIN}/app/welcome.html`), 'the failing file is skipped');
  assert.equal(worker.calls.skipWaiting, 0, 'a new version does not take over by itself');
  const ask = async (extra) => {
    worker.dispatch('message', extra);
    await worker.settle();
  };
  await ask({ data: 'something else', source: { id: 'page-1' } });
  assert.equal(worker.calls.skipWaiting, 0);
  await ask({ data: 'skip-waiting', source: { id: 'unknown' } });
  await ask({ data: 'skip-waiting' });
  await ask({ data: 'skip-waiting', origin: 'https://other.test', source: { id: 'page-1' } });
  assert.equal(worker.calls.skipWaiting, 0, 'only a window of this scope may ask');
  await ask({ data: 'skip-waiting', origin: ORIGIN, source: { id: 'page-1' } });
  await ask({ data: 'skip-waiting', origin: '', source: { id: 'page-1' } });
  await ask({ data: 'skip-waiting', source: { id: 'page-1' } });
  assert.equal(worker.calls.skipWaiting, 3, 'it takes over when the page asks');
});

test('on activation the caches of older versions are deleted and the open pages are claimed', async () => {
  const worker = load();
  worker.caches.stores.set('dslkit-v10', new Map([[request('api/projects').url, new Response('private')]]));
  worker.caches.stores.set('dslkit-v12', new Map());
  worker.dispatch('activate');
  await worker.settle();
  assert.deepEqual([...worker.caches.stores.keys()], ['dslkit-v12']);
  assert.equal(worker.calls.claim, 1);
});

test('requests that are not GET or go to another server are left to the network', () => {
  const worker = load();
  assert.equal(worker.dispatch('fetch', { request: request('app/editor.html', { method: 'POST' }) }).answer, undefined);
  assert.equal(worker.dispatch('fetch', { request: request('api') }).answer, undefined);
  assert.equal(worker.dispatch('fetch', { request: request('api/projects?full=true') }).answer, undefined);
  assert.equal(worker.dispatch('fetch', { request: { url: 'https://kroki.io/graphviz/svg', method: 'GET', mode: 'cors' } }).answer, undefined);
});

test('a page comes from the network the first time and a good answer is kept', async () => {
  const worker = load();
  const event = worker.dispatch('fetch', { request: request('app/editor.html', { mode: 'navigate' }) });
  const response = await event.answer;
  assert.equal(await textOf(response), `fresh ${ORIGIN}/app/editor.html`);
  assert.ok(await worker.caches.match(request('app/editor.html')));
  const bad = await worker.dispatch('fetch', { request: request('missing.html', { mode: 'navigate' }) }).answer;
  assert.equal(bad.status, 404);
  assert.equal(await worker.caches.match(request('missing.html')), undefined, 'an error answer is not kept');
});

test('a page comes from the network first, so a visit shows the current page, and the kept copy is renewed', async () => {
  const worker = load();
  await worker.dispatch('fetch', { request: request('app/settings.html', { mode: 'navigate' }) }).answer;
  worker.sandbox.fetch = async () => new Response('newer', { status: 200 });
  const second = await worker.dispatch('fetch', { request: request('app/settings.html', { mode: 'navigate' }) }).answer;
  assert.equal(await textOf(second), 'newer', 'the network answers first');
  assert.equal(await textOf((await worker.caches.match(request('app/settings.html'))).clone()), 'newer');
});

test('a page is kept under its path without the query, so ?p= addresses do not pile up', async () => {
  const worker = load();
  for (const id of ['a', 'b', 'c']) await worker.dispatch('fetch', { request: request(`app/editor.html?p=${id}`, { mode: 'navigate' }) }).answer;
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual([...worker.caches.stores.get('dslkit-v12').keys()], [`${ORIGIN}/app/editor.html`]);
  assert.equal(await textOf(await worker.caches.match(request('app/editor.html'))), `fresh ${ORIGIN}/app/editor.html?p=c`);
});

test('a page answer that must stay private is shown but never kept', async () => {
  const worker = load();
  for (const control of ['no-store', 'private, max-age=0', 'max-age=0, No-Store']) {
    worker.sandbox.fetch = async () => new Response('secret', { status: 200, headers: { 'Cache-Control': control } });
    const answer = await worker.dispatch('fetch', { request: request('app/dashboard.html', { mode: 'navigate' }) }).answer;
    assert.equal(await textOf(answer), 'secret');
  }
  assert.equal(await worker.caches.match(request('app/dashboard.html')), undefined);
  worker.sandbox.fetch = async () => new Response('public', { status: 200, headers: { 'Cache-Control': 'public, max-age=60' } });
  await worker.dispatch('fetch', { request: request('app/dashboard.html', { mode: 'navigate' }) }).answer;
  assert.ok(await worker.caches.match(request('app/dashboard.html')));
});

test('a server error or a slow network falls back to the kept copy, and an error with no kept copy is passed on', async () => {
  const worker = load();
  await worker.dispatch('fetch', { request: request('app/settings.html', { mode: 'navigate' }) }).answer;
  worker.sandbox.fetch = async () => new Response('bad gateway', { status: 502 });
  const failed = await worker.dispatch('fetch', { request: request('app/settings.html', { mode: 'navigate' }) }).answer;
  assert.equal(await textOf(failed.clone()), `fresh ${ORIGIN}/app/settings.html`);
  worker.sandbox.fetch = () => new Promise(() => {});
  const realSetTimeout = worker.sandbox.setTimeout;
  worker.sandbox.setTimeout = (callback) => realSetTimeout(callback, 0);
  const slow = await worker.dispatch('fetch', { request: request('app/settings.html', { mode: 'navigate' }) }).answer;
  assert.equal(await textOf(slow.clone()), `fresh ${ORIGIN}/app/settings.html`, 'the kept copy answers when the network is too slow');
  worker.sandbox.fetch = async () => new Response('bad gateway', { status: 502 });
  const unkept = await worker.dispatch('fetch', { request: request('app/other.html', { mode: 'navigate' }) }).answer;
  assert.equal(unkept.status, 502);
});

test('without a network a page comes from the kept copy, else the offline page of its language, else a short message', async () => {
  const online = load();
  await online.dispatch('fetch', { request: request('app/editor.html?x=1', { mode: 'navigate' }) }).answer;
  await online.dispatch('install');
  await online.settle();
  const worker = load({ failing: new Set(['all']) });
  worker.caches.stores.set('dslkit-v12', new Map(online.caches.stores.get('dslkit-v12')));
  const again = await worker.dispatch('fetch', { request: request('app/editor.html?x=2', { mode: 'navigate' }) }).answer;
  assert.equal(await textOf(again), `fresh ${ORIGIN}/app/editor.html`, 'one copy for every query: the newest one');
  const none = await worker.dispatch('fetch', { request: request('app/unknown.html', { mode: 'navigate' }) }).answer;
  assert.equal(await textOf(none), `fresh ${ORIGIN}/offline.html`);
  const english = await worker.dispatch('fetch', { request: request('en/app/unknown.html', { mode: 'navigate' }) }).answer;
  assert.equal(await textOf(english), `fresh ${ORIGIN}/en/offline.html`);
  const bare = load({ failing: new Set(['all']) });
  const message = await bare.dispatch('fetch', { request: request('app/unknown.html', { mode: 'navigate' }) }).answer;
  assert.equal(message.status, 503);
  assert.match(await textOf(message), /Нет соединения/);
  assert.equal(message.headers.get('content-type'), 'text/plain; charset=utf-8');
  const bareEnglish = await bare.dispatch('fetch', { request: request('en/app/unknown.html', { mode: 'navigate' }) }).answer;
  assert.equal(await textOf(bareEnglish), 'No network connection.');
});

test('a file comes from the kept copy at once and is renewed in the background', async () => {
  const worker = load();
  const first = await worker.dispatch('fetch', { request: request('icons/icon.svg') }).answer;
  assert.equal(await textOf(first), `fresh ${ORIGIN}/icons/icon.svg`);
  worker.sandbox.fetch = async () => new Response('newer', { status: 200 });
  const second = await worker.dispatch('fetch', { request: request('icons/icon.svg') }).answer;
  assert.equal(await textOf(second), `fresh ${ORIGIN}/icons/icon.svg`, 'the old copy answers first');
  await new Promise((resolve) => setTimeout(resolve, 0));
  const kept = await worker.caches.match(request('icons/icon.svg'));
  assert.equal(await textOf(kept), 'newer', 'the next visit gets the new copy');
});

test('scripts and styles come from the network first, so they match the page after a new version', async () => {
  const worker = load();
  await worker.dispatch('fetch', { request: request('css/style.css') }).answer;
  worker.sandbox.fetch = async () => new Response('newer', { status: 200 });
  const second = await worker.dispatch('fetch', { request: request('css/style.css') }).answer;
  assert.equal(await textOf(second), 'newer');
  worker.sandbox.fetch = async () => new Response('broken', { status: 500 });
  const kept = await worker.dispatch('fetch', { request: request('css/style.css') }).answer;
  assert.equal(await textOf(kept), 'newer', 'a server error is answered with the kept copy');
  const unknown = await worker.dispatch('fetch', { request: request('js/missing.js') }).answer;
  assert.equal(unknown.status, 500);
});

test('a kept file still works when the network is gone, a file that was never kept is an error', async () => {
  const online = load();
  await online.dispatch('fetch', { request: request('js/script.js') }).answer;
  const worker = load({ failing: new Set(['all']) });
  worker.caches.stores.set('dslkit-v12', new Map(online.caches.stores.get('dslkit-v12')));
  const kept = await worker.dispatch('fetch', { request: request('js/script.js') }).answer;
  assert.equal(await textOf(kept), `fresh ${ORIGIN}/js/script.js`);
  await assert.rejects(worker.dispatch('fetch', { request: request('js/other.js') }).answer, TypeError);
});

test('the service worker is registered where the browser has one and a failure is only reported', async () => {
  const urls = [];
  const navigator = { serviceWorker: { register: async (url) => urls.push(url) } };
  await registerServiceWorker({ navigator, url: new URL('https://dslkit.test/sw.js') });
  assert.deepEqual(urls, ['https://dslkit.test/sw.js']);
  assert.equal(registerServiceWorker({ navigator: {} }), null);
  assert.equal(registerServiceWorker({}), null);
  const errors = [];
  const refusing = { serviceWorker: { register: () => Promise.reject(new Error('insecure')) } };
  assert.equal(await registerServiceWorker({ navigator: refusing, logger: { error: (...args) => errors.push(args[0]) } }), null);
  assert.equal(errors.length, 1);
  const real = new URL('../../site/sw.js', import.meta.url);
  const defaults = [];
  await registerServiceWorker({ navigator: { serviceWorker: { register: async (url) => defaults.push(url) } } });
  assert.equal(defaults[0], real.href);
});

test('the manifest names the app, starts at the dashboard and points to icons that exist', () => {
  const manifest = JSON.parse(readFileSync('site/manifest.webmanifest', 'utf8'));
  assert.equal(manifest.name, 'DSLKit');
  assert.equal(manifest.display, 'standalone');
  assert.ok(existsSync(resolve('site', manifest.start_url)));
  assert.equal(manifest.theme_color, '#2563eb');
  const english = JSON.parse(readFileSync('site/en/manifest.webmanifest', 'utf8'));
  assert.equal(english.lang, 'en');
  assert.ok(existsSync(resolve('site/en', english.start_url)));
  english.icons.forEach((icon) => assert.ok(existsSync(resolve('site/en', icon.src)), icon.src));
  const sizes = manifest.icons.filter((icon) => icon.type === 'image/png').map((icon) => icon.sizes);
  assert.ok(sizes.includes('192x192') && sizes.includes('512x512'));
  assert.ok(manifest.icons.some((icon) => icon.purpose === 'maskable'));
  manifest.icons.forEach((icon) => assert.ok(existsSync(resolve('site', icon.src)), icon.src));
});

test('the main pages link the manifest and the files of the worker shell exist', () => {
  const pages = [
    'index.html',
    'en/index.html',
    'app/dashboard.html',
    'app/editor.html',
    'app/settings.html',
    'app/welcome.html',
    'en/app/dashboard.html',
    'en/app/editor.html',
    'en/app/settings.html',
    'en/app/welcome.html',
    'app/docs.html',
    'app/expert.html',
    'app/decision.html',
    'en/app/docs.html',
    'en/app/expert.html',
    'en/app/decision.html',
  ];
  for (const page of pages) {
    const { document } = new JSDOM(readFileSync(resolve('site', page), 'utf8')).window;
    const link = document.querySelector('link[rel="manifest"]');
    assert.ok(link, page);
    assert.ok(existsSync(resolve('site', page, '..', link.getAttribute('href'))), `${page} manifest address`);
    assert.equal(document.querySelector('meta[name="theme-color"]').content, '#2563eb');
  }
  const shell = /const SHELL = \[(.*?)\];/s
    .exec(workerSource)[1]
    .match(/'([^']+)'/g)
    .map((item) => item.slice(1, -1));
  for (const page of pages.filter((name) => name.includes('app/'))) assert.ok(shell.includes(page), `${page} is in the shell`);
  shell.filter((path) => path !== './').forEach((path) => assert.ok(existsSync(resolve('site', path)), path));
});

test('every script and stylesheet a page links, and the early scripts, are in the shell', () => {
  const shell = /const SHELL = \[(.*?)\];/s
    .exec(workerSource)[1]
    .match(/'([^']+)'/g)
    .map((item) => item.slice(1, -1));
  const pages = ['index.html', 'en/index.html', 'pricing.html', 'app/editor.html', 'en/app/editor.html', 'app/dashboard.html', 'app/login.html'];
  for (const page of pages) {
    const { document } = new JSDOM(readFileSync(resolve('site', page), 'utf8')).window;
    for (const node of document.querySelectorAll('script[src], link[rel="stylesheet"]')) {
      const reference = node.getAttribute('src') ?? node.getAttribute('href');
      if (/^(https?:)?\/\//.test(reference)) continue;
      const path = resolve('site', reference.startsWith('/') ? reference.slice(1) : join(page, '..', reference));
      const relative = path.slice(resolve('site').length + 1).replaceAll(sep, '/');
      assert.ok(shell.includes(relative), `${page} links ${relative}, which is not in the shell`);
    }
  }
});

const fakeRegistration = ({ waiting = null } = {}) => {
  const listeners = {};
  return { waiting, installing: null, addEventListener: (type, handler) => (listeners[type] = handler), fire: (type) => listeners[type]() };
};
const fakeNavigator = ({ controller = {} } = {}) => {
  const listeners = {};
  return { serviceWorker: { controller, addEventListener: (type, handler) => (listeners[type] = handler), fire: (type) => listeners[type]() } };
};
const worker = () => {
  const sent = [];
  const listeners = {};
  return {
    state: 'installing',
    sent,
    postMessage: (message) => sent.push(message),
    addEventListener: (type, handler) => (listeners[type] = handler),
    fire: (type) => listeners[type](),
  };
};

test('a waiting new version shows a Reload notice, the page reloads only after the user pressed it and the worker took over', () => {
  const { document } = new JSDOM('<!doctype html><html lang="en"><body></body></html>').window;
  const waiting = worker();
  const navigator = fakeNavigator();
  let reloads = 0;
  watchForUpdate({ registration: fakeRegistration({ waiting }), navigator, root: document, reload: () => reloads++ });
  navigator.serviceWorker.fire('controllerchange');
  assert.equal(reloads, 0, 'no reload without the user');
  const notice = document.querySelector('.update-notice');
  assert.match(notice.textContent, /new version/);
  assert.equal(showUpdateNotice({ root: document, onReload: () => {} }), null, 'one notice at a time');
  notice.querySelector('button').click();
  assert.deepEqual(waiting.sent, ['skip-waiting']);
  assert.equal(notice.querySelector('button').disabled, true);
  navigator.serviceWorker.fire('controllerchange');
  assert.equal(reloads, 1);
});

test('the update notice stays until the user closes it: by its button, or by Escape while the focus is in it', () => {
  const make = () => {
    const { window } = new JSDOM('<!doctype html><html lang="ru"><body><input></body></html>');
    const timers = [];
    const real = window.setTimeout;
    window.setTimeout = (fn) => timers.push(fn);
    const notice = showUpdateNotice({ root: window.document, onReload: () => {} });
    window.setTimeout = real;
    return { window, document: window.document, notice, timers };
  };
  const escape = ({ window }, target) => target.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  const byButton = make();
  assert.equal(byButton.timers.length, 0, 'no timer removes the notice');
  assert.equal(byButton.notice.querySelector('.toast__close').getAttribute('aria-label'), 'Закрыть уведомление');
  byButton.notice.querySelector('.toast__close').click();
  assert.equal(byButton.document.querySelector('.update-notice'), null);
  const byKey = make();
  escape(byKey, byKey.document.querySelector('input'));
  assert.ok(byKey.document.querySelector('.update-notice'), 'Escape meant for another control does not close it');
  byKey.notice.querySelector('button').dispatchEvent(new byKey.window.KeyboardEvent('keydown', { key: 'a', bubbles: true }));
  assert.ok(byKey.document.querySelector('.update-notice'));
  escape(byKey, byKey.notice.querySelector('button'));
  assert.equal(byKey.document.querySelector('.update-notice'), null);
});

test('after another tab took the new version, Reload in this tab reloads the page', () => {
  const { document } = new JSDOM('<!doctype html><html lang="en"><body></body></html>').window;
  const waiting = worker();
  const navigator = fakeNavigator();
  let reloads = 0;
  watchForUpdate({ registration: fakeRegistration({ waiting }), navigator, root: document, reload: () => reloads++ });
  waiting.state = 'activated';
  navigator.serviceWorker.fire('controllerchange');
  assert.equal(reloads, 0, 'the other tab does not reload this one');
  document.querySelector('.update-notice button').click();
  assert.equal(reloads, 1);
  assert.deepEqual(waiting.sent, [], 'the worker already took over, there is nothing to ask');
});

test('a version installed later is offered too, the first visit and other states are not', () => {
  const ru = new JSDOM('<!doctype html><html lang="ru"><body></body></html>').window.document;
  const registration = fakeRegistration();
  const navigator = fakeNavigator();
  watchForUpdate({ registration, navigator, root: ru, reload: () => {} });
  registration.fire('updatefound');
  assert.equal(ru.querySelector('.update-notice'), null);
  const next = worker();
  registration.installing = next;
  registration.fire('updatefound');
  next.state = 'installing';
  next.fire('statechange');
  assert.equal(ru.querySelector('.update-notice'), null);
  next.state = 'installed';
  next.fire('statechange');
  assert.match(ru.querySelector('.update-notice').textContent, /новая версия/);
  const first = new JSDOM('<!doctype html><html lang="en"><body></body></html>').window.document;
  const fresh = fakeRegistration({ waiting: worker() });
  watchForUpdate({ registration: fresh, navigator: fakeNavigator({ controller: null }), root: first });
  assert.equal(first.querySelector('.update-notice'), null, 'nothing controls the page on the first visit');
  const defaulted = new JSDOM('<!doctype html><html lang="en"><body></body></html>', { url: 'http://localhost/' });
  const again = fakeNavigator();
  watchForUpdate({ registration: fakeRegistration(), navigator: again, root: defaulted.window.document });
  showUpdateNotice({ root: defaulted.window.document, onReload: () => {} });
  again.serviceWorker.fire('controllerchange');
  const asking = fakeNavigator();
  watchForUpdate({
    registration: fakeRegistration({ waiting: worker() }),
    navigator: asking,
    root: new JSDOM('<!doctype html><html><body></body></html>').window.document,
  });
});

test('registering with a page watches for updates, a failed registration is still only reported', async () => {
  const { document } = new JSDOM('<!doctype html><html lang="en"><body></body></html>').window;
  const waiting = worker();
  const navigator = { serviceWorker: { controller: {}, addEventListener: () => {}, register: async () => fakeRegistration({ waiting }) } };
  await registerServiceWorker({ navigator, url: new URL('https://dslkit.test/sw.js'), root: document });
  assert.ok(document.querySelector('.update-notice'));
  const none = { serviceWorker: { register: async () => undefined } };
  assert.equal(await registerServiceWorker({ navigator: none, url: new URL('https://dslkit.test/sw.js'), root: document }), undefined);
});

test('without a custom reload the page reloads through its own window', () => {
  const dom = new JSDOM('<!doctype html><html lang="en"><body></body></html>', { url: 'http://localhost/' });
  const navigator = fakeNavigator();
  watchForUpdate({ registration: fakeRegistration({ waiting: worker() }), navigator, root: dom.window.document });
  dom.window.document.querySelector('.update-notice button').click();
  navigator.serviceWorker.fire('controllerchange');
  assert.equal(dom.window.document.querySelector('.update-notice button').disabled, true);
});
