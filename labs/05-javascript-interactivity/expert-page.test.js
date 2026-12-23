import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { initExpert } from '../../site/js/components/expert.js';
import { initToasts } from '../../site/js/components/toast.js';
import { createAccountStore } from '../../site/js/storage/accounts.js';
import { KB_NOTATION } from '../../site/js/expert/kb-notation.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';
import { hashCode } from '../../tools/dev-code.js';

const pages = { ru: readFileSync('site/app/expert.html', 'utf8'), en: readFileSync('site/en/app/expert.html', 'utf8') };
const NL = String.fromCharCode(10);
const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));

const open = ({ lang = 'ru', search = '', storage = createStorage(createMemoryBackend()), developerHash, adminHash } = {}) => {
  const window = new JSDOM(pages[lang], { url: `http://localhost/app/expert.html${search}` }).window;
  const { document } = window;
  initToasts({ root: document, storage });
  const api = initExpert({ root: document, storage, developerHash, adminHash });
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];
  const click = (target) => (typeof target === 'string' ? $(target) : target).dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  return { window, document, api, $, $$, click, storage, status: () => $('.docs__status').textContent };
};
const developer = async (storage) => {
  const accounts = createAccountStore({ storage, developerHash: hashCode('team-code'), adminHash: hashCode('boss-code') });
  await accounts.register({ name: 'Dev', email: 'dev@example.com', password: 'correct horse' });
  await accounts.becomeDeveloper('team-code');
  return accounts;
};

test('a page without the dialog gets no expert', () => {
  const { document } = new JSDOM('<!doctype html><html><body></body></html>').window;
  assert.equal(initExpert({ root: document, storage: createStorage(createMemoryBackend()) }), null);
});

test('the dialog asks, takes the answers, shows the ranking and the trace of the reasoning', () => {
  const t = open();
  assert.equal(t.api.kb(), 'notation');
  assert.equal(t.$('.expert__title').textContent, 'Какую нотацию выбрать');
  assert.match(t.$('.expert__ask').textContent, /Что вы описываете/);
  assert.match(t.$('[data-expert-results]').textContent, /Пока нет результата/);
  assert.equal(t.$$('.expert__choices button').length, 9);
  t.click(t.$$('.expert__choices button')[0]);
  assert.match(t.$('[data-expert-answers]').textContent, /Что вы описываете\? — Процесс или алгоритм по шагам/);
  assert.match(t.$('.expert__ask').textContent, /алгоритм программы/);
  t.click(t.$$('.expert__choices button')[0]);
  assert.match(t.$('[data-expert-results]').textContent, /Блок-схема по ГОСТ 19\.701-90.*уверенность \d+ %/);
  assert.match(t.$('.expert__why').textContent, /n-algorithm: Алгоритм программы принято рисовать/);
  let guard = 0;
  while (t.$('.expert__choices') && guard < 10) {
    t.click(t.$$('.expert__choices button')[1]);
    guard += 1;
  }
  assert.equal(t.$('.expert__choices'), null);
  assert.ok(t.$('[data-expert-results] li'));
  t.click('[data-expert-restart]');
  assert.equal(t.$$('[data-expert-answers] li').length, 0);
  assert.match(t.$('.expert__ask').textContent, /Что вы описываете/);
});

test('a description gives the first facts and the dialog goes on from them', () => {
  const t = open({ lang: 'en' });
  t.$('.expert__text').value = 'We store the table of customers: entity, attribute, database.';
  t.click('[data-expert-run]');
  assert.match(t.$('[data-expert-results]').textContent, /ERD/);
  assert.match(t.$('.expert__ask').textContent, /data move|designing a database/);
  assert.equal(t.$('.expert__title').textContent, 'Which notation to choose');
  assert.match(t.$('[data-expert-answers]').textContent, /^$/);
});

test('the review base checks a code and shows the reasons', () => {
  const t = open({ search: '?kb=review' });
  assert.equal(t.api.kb(), 'review');
  assert.equal(t.$('.expert__title').textContent, 'Рецензия диаграммы');
  assert.equal(t.$('[data-expert-restart]').hidden, true);
  t.click('[data-expert-run]');
  assert.equal(t.status(), 'Вставьте код диаграммы: поле пустое.');
  t.$('.expert__text').value = 'diagram bpmn "x"' + NL + 'task a "A"' + NL + 'task b "B"' + NL + 'flow a -> b';
  t.click('[data-expert-run]');
  assert.match(t.$('[data-expert-results]').textContent, /Важно/);
  assert.match(t.$('.expert__why').textContent, /Парсер нашёл ошибки|Это процесс/);
  t.$('.expert__text').value =
    'diagram erd "A"' + NL + 'entity A {' + NL + 'id: int pk' + NL + '}' + NL + 'entity B {' + NL + 'id: int pk' + NL + '}' + NL + 'relationship A 1:N B "has"';
  t.click('[data-expert-run]');
  assert.match(t.$('[data-expert-results]').textContent, /Замечаний нет/);
  t.$('.expert__text').value = 'diagram dag "A"' + NL + 'task a "A"' + NL + 'task b "B"' + NL + 'depend a -> b' + NL + 'depend b -> a';
  t.click('[data-expert-run]');
  assert.match(t.$('.expert__where').textContent, /^Где в коде: \d/);
  t.click('[data-expert-kb="notation"]');
  assert.equal(t.api.kb(), 'notation');
  assert.equal(t.$('[data-expert-restart]').hidden, false);
});

test('the list of rules is open to everyone and editing is closed to non-developers', () => {
  const t = open();
  const rules = t.$$('[data-expert-rules] li');
  assert.equal(rules.length, KB_NOTATION.rules.length);
  assert.match(rules[0].textContent, /n-process-bpmn: если task:process то notation:bpmn \(0\.55\)/);
  assert.equal(t.$('[data-expert-edit]').hidden, true);
  assert.equal(t.$('[data-expert-reset-all]').hidden, true);
  t.click(t.$('[data-expert-edit]'));
  assert.equal(t.status(), 'Менять правила может только разработчик.');
  assert.equal(t.$('.expert__editor').hidden, true);
  t.click('[data-expert-kb="review"]');
  assert.match(t.$('[data-expert-rules] li').textContent, /r-empty/);
  assert.match(t.$$('[data-expert-rules] li')[7].textContent, /> 0/);
  t.click('[data-expert-rules]');
  t.click(t.$('[data-expert-rules] li'));
});

test('a developer edits a rule, the change is used at once and can be taken back', async () => {
  const storage = createStorage(createMemoryBackend());
  await developer(storage);
  const t = open({ storage, developerHash: hashCode('team-code') });
  assert.equal(t.$('[data-expert-edit]').hidden, false);
  assert.equal(t.$('[data-expert-reset-all]').hidden, false);
  t.click(t.$('[data-expert-edit]'));
  assert.equal(t.$('.expert__editor').hidden, false);
  const rule = JSON.parse(t.$('.expert__rule-text').value);
  assert.equal(rule.id, 'n-process-bpmn');
  t.$('.expert__rule-text').value = '{not json';
  t.click('[data-expert-save]');
  assert.equal(t.status(), 'Это не JSON.');
  t.$('.expert__rule-text').value = JSON.stringify({ id: 'n-process-bpmn' });
  t.click('[data-expert-save]');
  assert.match(t.status(), /Правило неверное: .*if/);
  rule.then.cf = 0.9;
  t.$('.expert__rule-text').value = JSON.stringify(rule);
  t.click('[data-expert-save]');
  assert.equal(t.status(), 'Правило сохранено.');
  assert.equal(t.$('.expert__editor').hidden, true);
  assert.match(t.$('[data-expert-rules] li').textContent, /\(0\.9\).*изменено разработчиком/);
  t.click(t.$('[data-expert-edit]'));
  t.click('[data-expert-reset]');
  assert.equal(t.status(), 'Возвращено исходное правило.');
  assert.doesNotMatch(t.$('[data-expert-rules] li').textContent, /изменено/);
  t.click(t.$('[data-expert-edit]'));
  t.click('[data-expert-cancel]');
  assert.equal(t.$('.expert__editor').hidden, true);
  t.click(t.$('[data-expert-edit]'));
  t.$('.expert__rule-text').value = JSON.stringify(rule);
  t.click('[data-expert-save]');
  t.click('[data-expert-reset-all]');
  assert.equal(t.status(), 'Все правила возвращены к исходным.');
  assert.doesNotMatch(t.$('[data-expert-rules]').textContent, /изменено/);
});

test('a refused write or a stale editor gets a clear answer', async () => {
  const storage = createStorage(createMemoryBackend());
  const accounts = await developer(storage);
  const t = open({ storage, developerHash: hashCode('team-code') });
  t.click(t.$('[data-expert-edit]'));
  accounts.leaveDeveloper();
  t.click('[data-expert-save]');
  assert.equal(t.status(), 'Менять правила может только разработчик.');
  t.window.dispatchEvent(new t.window.Event('storage'));
  assert.equal(t.$('.expert__editor').hidden, true);
  assert.equal(t.$('[data-expert-edit]').hidden, true);
  const backend = createMemoryBackend();
  const write = backend.setItem;
  backend.setItem = (key, value) => {
    if (key.endsWith('expert-rules')) throw new Error('full');
    write(key, value);
  };
  const broken = createStorage(backend);
  await developer(broken);
  const closed = open({ storage: broken, developerHash: hashCode('team-code') });
  closed.click(closed.$('[data-expert-edit]'));
  closed.click('[data-expert-save]');
  assert.equal(closed.status(), 'Не удалось сохранить.');
});

test('the role form turns the developer role on and off, and says why it fails', async () => {
  const storage = createStorage(createMemoryBackend());
  const t = open({ storage, developerHash: hashCode('team-code'), adminHash: hashCode('boss-code') });
  const submit = async (code) => {
    const before = t.status();
    t.$('.docs__role-input').value = code;
    t.$('[data-expert-role]').dispatchEvent(new t.window.Event('submit', { cancelable: true, bubbles: true }));
    for (let n = 0; n < 100 && t.status() === before; n += 1) await tick(50);
  };
  await submit('team-code');
  assert.equal(t.status(), 'Сначала войдите в аккаунт.');
  await createAccountStore({ storage }).register({ name: 'Dev', email: 'r@example.com', password: 'correct horse' });
  await submit('wrong');
  assert.equal(t.status(), 'Код неверный.');
  await submit('team-code');
  assert.equal(t.status(), 'Роль «разработчик» включена.');
  assert.equal(t.$('[data-expert-role-off]').hidden, false);
  assert.equal(t.$('.docs__role-input').hidden, true);
  assert.equal(t.$('[data-expert-edit]').hidden, false);
  t.click('[data-expert-role-off]');
  assert.equal(t.status(), 'Вы вышли из роли.');
  assert.equal(t.$('[data-expert-edit]').hidden, true);
  await submit('boss-code');
  assert.match(t.status(), /администратор/);
  assert.equal(t.$('[data-expert-edit]').hidden, true);
});

test('the English page speaks English', () => {
  const t = open({ lang: 'en', search: '?kb=review' });
  t.click('[data-expert-run]');
  assert.equal(t.status(), 'Paste the code of a diagram: the field is empty.');
  assert.equal(t.$('.expert__title').textContent, 'Diagram review');
  assert.match(t.$('[data-expert-rules] li').textContent, /r-empty: if empty then advice:r-empty/);
});

test('an empty review shows an inline error that the next typing clears, and a tip points at its line', () => {
  const t = open({ search: '?kb=review' });
  t.click('[data-expert-run]');
  assert.equal(t.$('[data-expert-error]').hidden, false);
  assert.equal(t.$('[data-expert-error]').getAttribute('role'), 'alert');
  assert.equal(t.$('.expert__text').getAttribute('aria-invalid'), 'true');
  assert.match(t.$('[data-expert-results]').textContent, /Вставьте код диаграммы и нажмите/);
  t.$('.expert__text').dispatchEvent(new t.window.Event('input', { bubbles: true }));
  assert.equal(t.$('[data-expert-error]').hidden, true);
  assert.equal(t.$('.expert__text').hasAttribute('aria-invalid'), false);
  const code = ['diagram dag "A"', 'task a "A"', 'task b "B"', 'depend a -> b', 'depend b -> a'].join(NL);
  t.$('.expert__text').value = code;
  t.click('[data-expert-run]');
  const where = t.$('.expert__where');
  assert.match(where.getAttribute('aria-label'), /^Показать в коде: /);
  const line = Number(/\d+/.exec(where.textContent)[0]);
  where.click();
  const box = t.$('.expert__text');
  assert.equal(box.value.slice(box.selectionStart, box.selectionEnd), code.split(NL)[line - 1]);
  assert.ok(t.$('.expert__badge'));
  assert.ok(t.$('.expert__result--high, .expert__result--medium, .expert__result--low'));
});

test('the page says what the expert is, hides the answers until there are some and marks the best fit', () => {
  const t = open();
  assert.match(t.$('[data-expert-lead]').textContent, /Нотация – это набор правил/);
  assert.equal(t.$('[data-expert-answers-box]').hidden, true);
  assert.match(t.$('[data-expert-rules-summary]').textContent, /Как эксперт принимает решения/);
  t.$('.expert__choices button').click();
  assert.equal(t.$('[data-expert-answers-box]').hidden, false);
  assert.match(t.$('.expert__badge--best').textContent, /Лучший вариант/);
  const en = open({ lang: 'en' });
  assert.match(en.$('[data-expert-lead]').textContent, /A notation is a set of rules/);
  assert.equal(en.$('.expert__h1').textContent, 'Expert');
});

test('a tip shows its criterion and a link to the rule, and the parser errors are only counted', () => {
  const t = open({ search: '?kb=review' });
  t.$('.expert__text').value = 'diagram dag "A"' + NL + 'task a "A"' + NL + 'task b "B"' + NL + 'depend a -> b' + NL + 'depend b -> a';
  t.click('[data-expert-run]');
  assert.match(t.$('.expert__criterion').textContent, /^Критерий: циклы запрещены и циклов > 0 \(сейчас: 1\)/);
  const link = t.$('.expert__rule-link');
  assert.match(link.textContent, /^Правило r-/);
  t.click(link);
  assert.ok(t.$(link.getAttribute('href')));
  t.$('.expert__text').value = 'diagram dfd "A"' + NL + 'flow a -> b';
  t.click('[data-expert-run]');
  assert.match(t.$('[data-expert-results]').textContent, /панели «Проблемы»/);
});

test('an empty description says what to do, a wrong header is not "the diagram is empty", the example and the help link work', () => {
  for (const [lang, empty, header] of [
    ['ru', /Поле описания пустое/, /Первая строка кода неверная/],
    ['en', /The description is empty/, /The first line of the code is wrong/],
  ]) {
    const t = open({ lang });
    t.click('[data-expert-run]');
    assert.match(t.$('[data-expert-error]').textContent, empty);
    assert.equal(t.$('[data-expert-error]').hidden, false);
    t.click('[data-expert-example]');
    assert.notEqual(t.$('#expert-text').value, '');
    assert.equal(t.$('[data-expert-error]').hidden, true);
    t.click('[data-expert-run]');
    assert.equal(t.$('[data-expert-error]').hidden, true);
    assert.equal(t.$('[data-expert-help]').getAttribute('href'), 'docs.html?doc=expert-system');
    t.click('[data-expert-kb="review"]');
    t.$('#expert-text').value = 'flowchart\nstart: A\nprocess: B';
    t.click('[data-expert-run]');
    assert.match(t.$('[data-expert-error]').textContent, header);
    assert.doesNotMatch(t.$('[data-expert-results]').textContent, /пуста|is empty/);
    t.click('[data-expert-example]');
    assert.match(t.$('#expert-text').value, /^diagram /);
    t.click('[data-expert-run]');
    assert.equal(t.$('[data-expert-error]').hidden, true);
  }
});

test('the text typed for one base survives a visit to the other base', () => {
  const t = open();
  t.click('[data-expert-kb="review"]');
  t.$('.expert__text').value = 'diagram idef0 "Мой код"';
  t.click('[data-expert-kb="notation"]');
  assert.equal(t.$('.expert__text').value, '');
  t.click('[data-expert-kb="review"]');
  assert.equal(t.$('.expert__text').value, 'diagram idef0 "Мой код"');
});

test('a base name from the address that is not a base, such as __proto__, falls back to the notation base and keeps the typed text per base', () => {
  const t = open({ search: '?kb=__proto__' });
  assert.equal(t.api.kb(), 'notation');
  t.$('.expert__text').value = 'text';
  t.click('[data-expert-kb="review"]');
  t.click('[data-expert-kb="notation"]');
  assert.equal(t.$('.expert__text').value, 'text');
  assert.equal(Object.prototype.text, undefined);
});
