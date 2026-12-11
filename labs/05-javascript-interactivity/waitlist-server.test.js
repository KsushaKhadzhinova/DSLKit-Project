import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { initWaitlistForm } from '../../site/js/components/waitlist-form.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const fill = (document) => {
  const field = (id) => document.getElementById(id);
  field('name').value = 'Anna Smith';
  field('email').value = 'anna@example.test';
  field('notation').value = 'idef0';
  field('consent').checked = true;
  return field;
};

test('a contact request stays in the form after an error and goes to the confirmation after server acceptance', async () => {
  const { window } = new JSDOM(readFileSync('site/en/request.html', 'utf8'), { url: 'https://dslkit.example.test/en/request.html' });
  const calls = [];
  let available = false;
  window.fetch = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return new Response(JSON.stringify(available ? { status: 'received' } : { error: { code: 'offline' } }), { status: available ? 202 : 503 });
  };
  const nav = [];
  const storage = createStorage(createMemoryBackend());
  const api = initWaitlistForm({ root: window.document, storage, navigate: (url) => nav.push(url) });
  const field = fill(window.document);
  assert.equal(await api.submit(), false);
  assert.equal(window.document.querySelector('[data-submit-error]').hidden, false);
  assert.equal(field('email').value, 'anna@example.test');
  assert.deepEqual(nav, []);
  available = true;
  assert.equal(await api.submit(), true);
  assert.equal(calls[1].url, '/api/waitlist');
  assert.equal(calls[1].body.language, 'en');
  assert.equal(calls[1].body.consent, true);
  assert.equal(calls[1].body.website, '');
  assert.deepEqual(nav, ['request-received.html']);
  assert.equal(storage.get('waitlist', null), null);
  window.close();
});

test('the Russian page sends the honeypot as it is, and a page without it sends an empty value', async () => {
  for (const [file, drop] of [
    ['site/request.html', false],
    ['site/request.html', true],
  ]) {
    const { window } = new JSDOM(readFileSync(file, 'utf8'), { url: 'https://dslkit.example.test/request.html' });
    const bodies = [];
    window.fetch = async (_url, init) => (bodies.push(JSON.parse(init.body)), new Response(JSON.stringify({ status: 'received' }), { status: 202 }));
    const api = initWaitlistForm({ root: window.document, storage: createStorage(createMemoryBackend()), navigate: () => {} });
    fill(window.document);
    if (drop) window.document.getElementById('website').remove();
    else window.document.getElementById('website').value = 'x';
    await api.submit();
    assert.equal(bodies[0].language, 'ru');
    assert.equal(bodies[0].website, drop ? '' : 'x');
    window.close();
  }
});

test('without a server the page says so before the visitor types, and with one it stays quiet', async () => {
  for (const status of ['unavailable', 'ok']) {
    const { window } = new JSDOM(readFileSync('site/request.html', 'utf8'), { url: 'https://dslkit.example.test/request.html' });
    window.fetch = async () => new Response(JSON.stringify({ status }), { status: 200 });
    initWaitlistForm({ root: window.document, storage: createStorage(createMemoryBackend()), navigate: () => {} });
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(window.document.querySelector('[data-server-offline]').hidden, status === 'ok');
    window.close();
  }
});
