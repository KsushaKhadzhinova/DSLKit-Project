import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { initAutomation } from '../../site/js/components/automation.js';
import { initEditor } from '../../site/js/components/editor.js';
import { initToasts } from '../../site/js/components/toast.js';
import { checkAiCode } from '../../site/js/utils/ai-check.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const NL = String.fromCharCode(10);
const GOOD = ['diagram dfd "Shop"', 'entity buyer "Buyer"', 'process 1 "Order"', 'flow buyer -> 1 "order"', 'flow 1 -> buyer "receipt"'].join(NL);
const BAD = ['diagram dfd "Shop"', 'process p1 "Order"', 'flow p1 -> ghost "x"'].join(NL);
const page = readFileSync('site/app/editor.html', 'utf8');
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));
const wait = async (check) => {
  for (let tries = 0; tries < 400 && !check(); tries += 1) await tick();
};

test('the check finds errors with the way to fix them, in both languages', () => {
  assert.deepEqual(checkAiCode(GOOD, 'en').errors, []);
  const bad = checkAiCode(BAD, 'en');
  assert.ok(bad.errors.length > 0);
  assert.ok(bad.errors.every((item) => item.message !== ''));
  assert.ok(checkAiCode(undefined, 'ru').errors.length > 0);
});

const run = async (code) => {
  const storage = createStorage(createMemoryBackend());
  const window = new JSDOM(page, { url: 'http://localhost/app/editor.html' }).window;
  const { document } = window;
  const fetchImpl = async (url) =>
    url === '/api/ai/status'
      ? { ok: true, status: 200, json: async () => ({ available: true, model: 'm', maxImageMb: 1 }) }
      : { ok: true, status: 200, json: async () => ({ code, notation: 'dfd', warnings: [], attempts: 1 }) };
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

test('an AI answer with errors is shown but never inserted', async () => {
  const { $, api } = await run(BAD);
  assert.equal(api.insert(), false);
  assert.equal($('.auto__actions .button:not(.button--primary)') === null, false);
  assert.match($('.auto__status').textContent, /не прошёл проверку нотации/);
  assert.ok($('.auto__output .auto__list li'));
});

test('a clean AI answer is inserted', async () => {
  const { api, $ } = await run(GOOD);
  assert.equal(api.insert(), true);
  assert.doesNotMatch($('.auto__status').textContent, /не прошёл/);
});

test('a problem of a registered rule carries its fix, a syntax problem has none', () => {
  const sample = ['diagram dfd "Shop"', 'entity buyer "B"', 'process 1 "Order"', 'flow buyer -> 1 "o"', 'flow 1 -> 1 "s"'].join(NL);
  const rule = checkAiCode(sample, 'en').list.find((item) => item.fix !== '');
  assert.ok(rule);
  assert.ok(checkAiCode(['diagram dfd "Shop"', 'zzz'].join(NL), 'en').list.some((item) => item.fix === ''));
});
