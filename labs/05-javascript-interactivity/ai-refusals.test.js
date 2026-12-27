import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { initAutomation } from '../../site/js/components/automation.js';
import { initEditor } from '../../site/js/components/editor.js';
import { initToasts } from '../../site/js/components/toast.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const NL = String.fromCharCode(10);
const GOOD = ['diagram dfd "Shop"', 'entity buyer "Buyer"', 'process 1 "Order"', 'flow buyer -> 1 "order"', 'flow 1 -> buyer "receipt"'].join(NL);
const page = { ru: readFileSync('site/app/editor.html', 'utf8'), en: readFileSync('site/en/app/editor.html', 'utf8') };
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));
const wait = async (check) => {
  for (let tries = 0; tries < 400 && !check(); tries += 1) await tick();
};

const run = async (reply, lang = 'ru') => {
  const storage = createStorage(createMemoryBackend());
  const window = new JSDOM(page[lang], { url: 'http://localhost/app/editor.html' }).window;
  const { document } = window;
  const fetchImpl = async (url) =>
    url === '/api/ai/status' ? { ok: true, status: 200, json: async () => ({ available: true, model: 'm', maxImageMb: 1 }) } : reply;
  initEditor({ root: document, storage, setTimer: () => 0, clearTimer: () => {} });
  initToasts({ root: document, storage });
  const api = initAutomation({ root: document, storage, fetchImpl });
  const $ = (selector) => document.querySelector(selector);
  document.querySelector('[data-auto-open]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  await wait(() => $('.auto__badge').dataset.ai === 'true');
  $('.auto__text').value = 'Order flow';
  await api.build();
  return { $, api };
};
const refuse = (status, body) => ({ ok: false, status, json: async () => body });

test('the daily limit names the number of requests and the time of the reset', async () => {
  const { $ } = await run(refuse(429, { error: { code: 'daily-limit' }, limit: 200, resetAt: '2026-01-02T00:00:00.000Z' }));
  assert.match($('.auto__status').textContent, /200 запросов в сутки.*начнётся заново в /);
  const english = await run(refuse(429, { error: { code: 'daily-limit' }, limit: 5, resetAt: '2026-01-02T00:00:00.000Z' }), 'en');
  assert.match(english.$('.auto__status').textContent, /5 requests a day/);
});

test('a fast repeat says how many seconds to wait, other limits keep the plain word', async () => {
  const { $ } = await run(refuse(429, { error: { code: 'rate-limit' }, retryAfter: 17 }));
  assert.match($('.auto__status').textContent, /Повторите через 17 с/);
  const plain = await run(refuse(429, {}));
  assert.match(plain.$('.auto__status').textContent, /Лимит запросов к ИИ исчерпан/);
});

test('a guest and an account with an unconfirmed email are both told to sign in and confirm the email', async () => {
  for (const status of [401, 403]) {
    const { $ } = await run(refuse(status, { error: { code: status === 401 ? 'auth' : 'email-not-confirmed' } }));
    assert.match($('.auto__status').textContent, /Войдите и подтвердите почту, чтобы пользоваться ИИ/);
    const english = await run(refuse(status, {}), 'en');
    assert.match(english.$('.auto__status').textContent, /Sign in and confirm your email to use the AI/);
  }
});

test('a refused answer lists what is wrong with it', async () => {
  const { $ } = await run(refuse(422, { problems: [{ message: 'first' }, { message: 'second' }] }));
  assert.match($('.auto__status').textContent, /Что не так: first; second/);
});

test('an inserted answer can be taken back and the old code returns', async () => {
  const { $, api } = await run({ ok: true, status: 200, json: async () => ({ code: GOOD, notation: 'dfd', warnings: [], attempts: 1 }) });
  const before = api.code();
  assert.equal(api.undo(), false);
  assert.equal(api.insert(), true);
  assert.equal(api.code(), GOOD);
  assert.equal(api.undo(), true);
  assert.equal(api.code(), before);
  assert.match($('.auto__status').textContent, /Вставка отменена/);
  assert.equal(api.undo(), false);
});
