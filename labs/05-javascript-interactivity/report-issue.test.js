import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { JSDOM } from 'jsdom';
import { collectTech, initReportIssue, MESSAGE_MAX, validateReport } from '../../site/js/components/report-issue.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const page = (body, lang = 'ru') => {
  const window = new JSDOM(`<!doctype html><html lang="${lang}"><body>${body}</body></html>`, { url: 'http://localhost/' }).window;
  // jsdom has no modal dialogs: a small stand-in keeps the open state.
  window.HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '');
  };
  window.HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open');
    this.dispatchEvent(new window.Event('close'));
  };
  return window;
};
const SITE = '<ul class="footer__list"></ul>';
const EDITOR =
  '<select data-notation-select><option value="dfd" selected>DFD</option></select><textarea class="code__input">a -&gt; b</textarea><footer class="editor-status"></footer>';
const storage = () => createStorage(createMemoryBackend());
const reply = (ok) =>
  mock.fn(async () => ({
    ok,
    status: ok ? 202 : 500,
    json: async () => ({ status: 'received' }),
    text: async () => '{"status":"received"}',
    headers: new Map(),
  }));
const open = (window, fetchMock = reply(true)) => {
  window.fetch = fetchMock;
  const api = initReportIssue({ root: window.document, storage: storage() });
  window.document.querySelector('[data-report-issue]').click();
  return { api, fetchMock, d: window.document };
};
const submit = async (d) => {
  d.querySelector('.report-issue__form').dispatchEvent(new d.defaultView.Event('submit', { bubbles: true, cancelable: true }));
  await new Promise((resolve) => setTimeout(resolve, 20));
};
const sent = (fetchMock) => JSON.parse(fetchMock.mock.calls[0].arguments[1].body);

test('a page without a footer or status bar gets no button', () => {
  assert.equal(initReportIssue({ root: page('').document, storage: storage() }), null);
});

test('an existing marked button is reused and the site footer gets a button otherwise', () => {
  const own = page('<button data-report-issue>x</button>');
  assert.ok(initReportIssue({ root: own.document, storage: storage() }));
  assert.equal(own.document.querySelectorAll('[data-report-issue]').length, 1);
  const site = page(SITE, 'en');
  initReportIssue({ root: site.document, storage: storage() });
  assert.equal(site.document.querySelector('.footer__item [data-report-issue]').textContent, 'Report a problem');
});

test('validation covers the text, the address and the consent', () => {
  assert.deepEqual(validateReport({ message: ' ', email: '', consent: false }), ['message', 'consent']);
  assert.deepEqual(validateReport({ message: 'x'.repeat(MESSAGE_MAX + 1), email: 'bad', consent: true }), ['message', 'email']);
  assert.deepEqual(validateReport({ message: 'x', email: `${'a'.repeat(120)}@example.test`, consent: true }), ['email']);
  assert.deepEqual(validateReport({ message: 'x', email: ' a@example.test ', consent: true }), []);
});

test('an empty submit marks the fields, focuses the first one and sends nothing', async () => {
  const { d, fetchMock } = open(page(SITE));
  assert.equal(d.querySelector('dialog').hasAttribute('open'), true);
  assert.equal(d.activeElement.id, 'ri-message');
  await submit(d);
  assert.equal(fetchMock.mock.callCount(), 0);
  assert.equal(d.querySelector('#ri-message').getAttribute('aria-invalid'), 'true');
  assert.equal(d.querySelector('#ri-consent-error').hidden, false);
  assert.equal(d.querySelector('#ri-email-error').hidden, true);
  d.querySelector('#ri-email').value = 'bad';
  await submit(d);
  assert.equal(d.querySelector('#ri-email-error').hidden, false);
  d.querySelector('#ri-message').value = 'x';
  d.querySelector('#ri-email').value = '';
  await submit(d);
  assert.equal(d.querySelector('#ri-message').hasAttribute('aria-invalid'), false);
});

test('the site form sends the text with technical info and without any diagram', async () => {
  const { d, fetchMock } = open(page(SITE, 'en'));
  assert.equal(d.querySelector('#ri-diagram'), null);
  d.querySelector('#ri-message').value = ' It breaks ';
  d.querySelector('#ri-consent').checked = true;
  await submit(d);
  const body = sent(fetchMock);
  assert.equal(body.message, 'It breaks');
  assert.equal(body.kind, 'bug');
  assert.equal(body.language, 'en');
  assert.equal(body.consent, true);
  assert.equal(body.diagram, undefined);
  assert.deepEqual(Object.keys(body.tech), ['version', 'notation', 'language', 'screen', 'browser']);
  assert.match(fetchMock.mock.calls[0].arguments[0], /\/feedback$/);
  assert.equal(d.querySelector('.report-issue__status').textContent, 'Thank you, sent.');
  assert.equal(d.querySelector('#ri-message').value, '');
});

test('the editor form can leave the technical info out and attach the diagram on request', async () => {
  const window = page(EDITOR);
  window.DSLKIT_VERSION = '2.0';
  const { d, fetchMock } = open(window);
  d.querySelector('#ri-message').value = 'help';
  d.querySelector('#ri-consent').checked = true;
  d.querySelector('#ri-tech').checked = false;
  d.querySelector('#ri-diagram').checked = true;
  d.querySelector('#ri-website').value = 'spam';
  await submit(d);
  const body = sent(fetchMock);
  assert.equal(body.tech, undefined);
  assert.equal(body.diagram, 'a -> b');
  assert.equal(body.website, 'spam');
  assert.equal(window.document.querySelector('.editor-status [data-report-issue]').tagName, 'BUTTON');
  assert.deepEqual([collectTech(d).version, collectTech(d).notation], ['2.0', 'dfd']);
});

test('the notation comes from the status bar when no selector exists, and a missing window is tolerated', () => {
  const { document } = page('<footer class="editor-status"><span class="editor-status__type"> IDEF0 </span></footer>');
  assert.equal(collectTech(document).notation, 'IDEF0');
  const bare = new JSDOM('<!doctype html><body></body>').window.document;
  assert.equal(collectTech(bare).notation, '');
  assert.equal(collectTech({ querySelector: () => null, documentElement: {} }).screen, '0x0');
});

test('a refused report keeps the text, and a second submit while sending is ignored', async () => {
  const { d, fetchMock } = open(page(SITE), reply(false));
  d.querySelector('#ri-message').value = 'keep me';
  d.querySelector('#ri-consent').checked = true;
  const form = d.querySelector('.report-issue__form');
  form.dispatchEvent(new d.defaultView.Event('submit', { cancelable: true }));
  form.dispatchEvent(new d.defaultView.Event('submit', { cancelable: true }));
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(fetchMock.mock.callCount(), 1);
  assert.match(d.querySelector('.report-issue__status').textContent, /Не отправлено/);
  assert.equal(d.querySelector('#ri-message').value, 'keep me');
});

test('closing returns the focus to the button, the dialog is built once and closes itself after a success', async () => {
  const { d } = open(page(SITE));
  d.querySelector('.modal__close').click();
  assert.equal(d.querySelector('dialog').hasAttribute('open'), false);
  assert.equal(d.activeElement, d.querySelector('[data-report-issue]'));
  d.querySelector('[data-report-issue]').click();
  assert.equal(d.querySelectorAll('dialog').length, 1);
  d.querySelector('.modal__actions .button:not(.button--primary)').click();
  assert.equal(d.querySelector('dialog').hasAttribute('open'), false);
  d.querySelector('[data-report-issue]').click();
  d.querySelector('#ri-message').value = 'ok';
  d.querySelector('#ri-consent').checked = true;
  await submit(d);
  await new Promise((resolve) => setTimeout(resolve, 1300));
  assert.equal(d.querySelector('dialog').hasAttribute('open'), false);
});
