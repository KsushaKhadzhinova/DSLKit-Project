import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';
import { initAutomation } from '../../site/js/components/automation.js';
import { initEditor } from '../../site/js/components/editor.js';
import { initToasts } from '../../site/js/components/toast.js';
import { describeRequest, findPersonalData } from '../../site/js/utils/ai-privacy.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

test('personal data is found by kind, plain code and text are not', () => {
  assert.deepEqual(findPersonalData('write to ann@example.com'), ['email']);
  assert.deepEqual(findPersonalData('card 4111 1111 1111 1111'), ['card']);
  assert.deepEqual(findPersonalData('order number 1234 5678 9012 3456'), []);
  assert.deepEqual(findPersonalData('call +375 29 123-45-67'), ['phone']);
  assert.deepEqual(findPersonalData('key sk-abcdefghijklmnopqrstuvwx'), ['key']);
  assert.deepEqual(findPersonalData('GB82 WEST 1234 5698 7654 32'), ['iban']);
  assert.deepEqual(findPersonalData('diagram bpmn "Заказ"\nstart s "Начало"'), []);
  assert.deepEqual(findPersonalData(undefined), []);
});

test('the described request lists only what leaves the computer', () => {
  const names = (request) => describeRequest(request).map((field) => field.name);
  assert.deepEqual(names({ mode: 'idea', text: 'abc' }), ['mode', 'text', 'notation', 'lang']);
  assert.deepEqual(names({ mode: 'image', imageBytes: 10 }), ['mode', 'image', 'notation', 'lang']);
  assert.equal(describeRequest({ mode: 'idea', text: 'abc' })[1].size, 3);
});

const page = readFileSync('site/app/editor.html', 'utf8');
const wait = async (check) => {
  for (let tries = 0; tries < 400 && !check(); tries += 1) await new Promise((resolve) => setTimeout(resolve, 5));
};

test('the screen "what is sent" follows the form and a request with personal data is not sent', async () => {
  const storage = createStorage(createMemoryBackend());
  const window = new JSDOM(page, { url: 'http://localhost/app/editor.html' }).window;
  const { document } = window;
  const sent = [];
  const fetchImpl = async (url, options) => {
    if (url === '/api/ai/status') return { ok: true, status: 200, json: async () => ({ available: true, model: 'm', maxImageMb: 1 }) };
    sent.push(JSON.parse(options.body));
    return { ok: false, status: 500, json: async () => ({}) };
  };
  initEditor({ root: document, storage, setTimer: () => 0, clearTimer: () => {} });
  initToasts({ root: document, storage });
  const api = initAutomation({ root: document, storage, fetchImpl });
  const $ = (selector) => document.querySelector(selector);
  document.querySelector('[data-auto-open]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  await wait(() => /подключён/.test($('.auto__badge').textContent) && $('.auto__badge').dataset.ai === 'true');
  $('.auto__text').value = 'Клиент заказывает';
  $('.auto__text').dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.match($('.auto__sent').textContent, /Текст или код: 17 симв\./);
  assert.match($('.auto__sent').textContent, /Язык ответа: ru/);
  assert.match($('.auto__about').textContent, /Не отправляются: имя и почта аккаунта/);
  $('.auto__text').value = 'Клиент ann@example.com заказывает';
  await api.build();
  assert.equal(sent.length, 0);
  assert.match($('.auto__status').textContent, /личные данные \(почта\)/);
});

test('a long run of address characters is checked fast and a normal address is still found', () => {
  const started = Date.now();
  assert.deepEqual(findPersonalData('a'.repeat(50_000)), []);
  assert.deepEqual(findPersonalData(`${'a.'.repeat(20_000)}@`), []);
  assert.ok(Date.now() - started < 1000);
  assert.deepEqual(findPersonalData('mail me: first.last+tag@mail.example.co.uk'), ['email']);
});
