import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { showCode } from '../../site/js/components/code-lines.js';
import { initClarify } from '../../site/js/components/clarify-panel.js';
import { initEditor } from '../../site/js/components/editor.js';
import { initToasts } from '../../site/js/components/toast.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const page = readFileSync('site/app/editor.html', 'utf8');
const NL = String.fromCharCode(10);
const CODE = ['diagram bpmn "x"', 'start s', 'task a "A"', 'end e', 'flow s -> a', 'flow a -> e'].join(NL);
const ok = (body) => ({ ok: true, status: 200, json: async () => body });
const options = ['A', 'B', 'C'].map((value) => ({ value, label: { ru: value, en: value } }));
const make = (id, kind, other) => ({ id, kind, text: { ru: id, en: id }, options, other, target: { line: 0, id: '' }, priority: 5 });

const setup = () => {
  const window = new JSDOM(page, { url: 'http://localhost/app/editor.html' }).window;
  const { document } = window;
  initEditor({ root: document, storage: createStorage(createMemoryBackend()), setTimer: () => 0, clearTimer: () => {} });
  initToasts({ root: document, storage: createStorage(createMemoryBackend()) });
  showCode(document, document.querySelector('.code__lines'), CODE);
  const sent = [];
  const fetchImpl = async (url, init = {}) => {
    if (url === '/api/ai/status') return ok({ available: true });
    const body = JSON.parse(init.body);
    sent.push(body);
    if (body.step === 'questions') return ok({ questions: [make('ai-1', 'multi', true), make('ai-2', 'choice', true), make('ai-3', 'multi', false)] });
    return ok({ ok: true, valid: true, code: CODE, applied: ['ai-1'] });
  };
  const api = initClarify({ root: document, fetchImpl });
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];
  const click = (node) => node.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  const button = (pattern) => $$('.clarify button').find((node) => pattern.test(node.textContent) && !node.hidden);
  const type = (node, value) => {
    node.value = value;
    node.dispatchEvent(new window.Event('input'));
  };
  return { api, $, $$, click, button, type, sent };
};

test('the answers of a round go into the next requests and the questions asked are named', async () => {
  const t = setup();
  const finish = async () => {
    t.click(t.$$('.clarify__option input')[0]);
    t.click(t.button(/Применить/));
    await new Promise((resolve) => setTimeout(resolve, 30));
  };
  await t.api.open();
  await finish();
  assert.deepEqual(t.sent.find((item) => item.step === 'complete').history, []);
  t.sent.length = 0;
  await t.api.open();
  assert.deepEqual(t.sent[0].asked, ['ai-1']);
  await finish();
  assert.deepEqual(t.sent.find((item) => item.step === 'complete').history, [{ text: 'ai-1', answer: 'A' }]);
});

test('a multiple choice has checkboxes and "other", a single choice has radios and "other"', async () => {
  const t = setup();
  await t.api.open();
  assert.equal(t.api.questions().length, 3);
  assert.match(t.$('.clarify__text').textContent, /Можно выбрать несколько/);
  const boxes = t.$$('.clarify__option input[type="checkbox"]');
  assert.equal(boxes.length, 4);
  boxes[0].checked = true;
  boxes[2].checked = true;
  t.type(t.$('.clarify__free'), 'mine');
  assert.equal(boxes[3].checked, true);
  t.click(t.button(/Далее/));
  assert.equal(t.$$('.clarify__option input[type="radio"]').length, 4);
  t.$$('.clarify__option input[type="radio"]')[1].checked = true;
  t.click(t.button(/Далее/));
  assert.equal(t.$$('.clarify__option input[type="checkbox"]').length, 3);
  assert.equal(t.$('.clarify__free'), null);
  t.$$('.clarify__option input[type="checkbox"]')[0].checked = true;
  t.click(t.button(/Назад/));
  t.click(t.button(/Назад/));
  assert.deepEqual(
    t.$$('.clarify__option input[type="checkbox"]').map((node) => node.checked),
    [true, false, true, true],
  );
  assert.equal(t.$('.clarify__free').value, 'mine');
  t.type(t.$('.clarify__free'), '');
  assert.equal(t.$$('.clarify__option input[type="checkbox"]')[3].checked, false);
  t.type(t.$('.clarify__free'), 'mine');
  t.click(t.button(/Далее/));
  t.click(t.button(/Далее/));
  t.click(t.button(/Применить/));
  assert.deepEqual(t.api.answers(), { 'ai-1': 'A; C; mine', 'ai-2': 'B', 'ai-3': 'A' });
});
