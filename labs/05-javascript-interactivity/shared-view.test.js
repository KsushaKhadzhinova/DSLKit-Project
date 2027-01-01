import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { initSharedView } from '../../site/js/components/shared-view.js';

const TOKEN = 'abcdefghijklmnopqrstuvwxyz0123456789_-ABCDE';
const pages = { ru: 'site/app/shared.html', en: 'site/en/app/shared.html' };
const html = Object.fromEntries(Object.entries(pages).map(([k, p]) => [k, readFileSync(p, 'utf8')]));
const project = { title: 'Order <b>flow</b>', notation: 'flowchart', source: 'a -> b', owner: { displayName: 'Olga' } };
const open = (lang, hash, fetchImpl) => {
  const window = new JSDOM(html[lang], { url: `http://localhost/app/shared.html${hash}` }).window;
  return { window, api: initSharedView({ root: window.document, fetchImpl }) };
};
const reply =
  (status, body = {}) =>
  async () => ({ status, ok: status >= 200 && status < 300, json: async () => body });
const text = (window, id) => window.document.querySelector(id).textContent;

test('the page shows the diagram as plain text, read-only, and hides the token from the address', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return reply(200, { project, expiresAt: '2027-02-01T10:00:00.000Z' })();
  };
  const { window, api } = open('en', `#token=${TOKEN}`, fetchImpl);
  assert.equal(window.location.hash, '');
  await api.done;
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/api/shared/view');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.credentials, 'omit');
  assert.equal(JSON.parse(calls[0].init.body).token, TOKEN);
  assert.equal(window.document.querySelector('#shared-project').hidden, false);
  assert.equal(text(window, '#shared-title'), project.title);
  assert.equal(window.document.querySelector('#shared-title b'), null, 'the title is text, not markup');
  assert.equal(text(window, '#shared-source'), 'a -> b');
  assert.match(text(window, '#shared-message'), /Read-only · by Olga · link valid until 2027-02-01/);
  assert.equal(window.document.querySelectorAll('textarea, input, form, button[type=submit]').length, 0);
});

test('the Russian page answers in Russian', async () => {
  const { window, api } = open('ru', `#token=${TOKEN}`, reply(200, { project, expiresAt: '2027-02-01T10:00:00.000Z' }));
  await api.done;
  assert.match(text(window, '#shared-message'), /Только чтение/);
});

test('no token, a bad token, and each failure have their own calm message', async () => {
  let called = 0;
  const count = (fn) => async () => {
    called += 1;
    return fn();
  };
  const none = open('en', '', count(reply(200)));
  await none.api.done;
  assert.match(text(none.window, '#shared-message'), /Open the link/);
  const short = open('en', '#token=abc', count(reply(200)));
  await short.api.done;
  assert.match(text(short.window, '#shared-message'), /Open the link/);
  assert.equal(called, 0, 'nothing is sent without a well-formed token');
  const cases = [
    [404, /not valid/],
    [429, /Too many/],
    [500, /not available/],
  ];
  for (const [status, expected] of cases) {
    const { window, api } = open('en', `#token=${TOKEN}`, reply(status));
    await api.done;
    assert.match(text(window, '#shared-message'), expected);
    assert.equal(window.document.querySelector('#shared-project').hidden, true);
  }
  const down = open('en', `#token=${TOKEN}`, async () => {
    throw new Error('offline');
  });
  await down.api.done;
  assert.match(text(down.window, '#shared-message'), /not available/);
});

test('a page without the shared elements is ignored, and the default fetch is the window one', async () => {
  const window = new JSDOM('<p>x</p>', { url: 'http://localhost/' }).window;
  assert.equal(initSharedView({ root: window.document }), null);
  const page = new JSDOM(html.en, { url: `http://localhost/app/shared.html#token=${TOKEN}` }).window;
  page.fetch = reply(404);
  await initSharedView({ root: page.document }).done;
  assert.match(page.document.querySelector('#shared-message').textContent, /not valid/);
});
