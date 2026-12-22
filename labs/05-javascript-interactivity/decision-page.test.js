import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { initDecision, nearestSaaty } from '../../site/js/components/decision.js';
import { initToasts } from '../../site/js/components/toast.js';
import { createAccountStore } from '../../site/js/storage/accounts.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const pages = { ru: readFileSync('site/app/decision.html', 'utf8'), en: readFileSync('site/en/app/decision.html', 'utf8') };
const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));

const open = ({ lang = 'ru', storage = createStorage(createMemoryBackend()), clipboard } = {}) => {
  const window = new JSDOM(pages[lang], { url: 'http://localhost/app/decision.html' }).window;
  const { document } = window;
  initToasts({ root: document, storage });
  const api = initDecision({ root: document, storage, clipboard });
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];
  const click = (target) => (typeof target === 'string' ? $(target) : target).dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  const set = (node, value, type = 'input') => {
    node.value = value;
    node.dispatchEvent(new window.Event(type, { bubbles: true }));
  };
  return { window, document, api, $, $$, click, set, storage, status: () => $('.decision__status').textContent };
};

test('a page without the table gets no decision support', () => {
  const { document } = new JSDOM('<!doctype html><html><body></body></html>').window;
  assert.equal(initDecision({ root: document, storage: createStorage(createMemoryBackend()) }), null);
});

test('the nearest number of the Saaty scale is found on the log scale', () => {
  assert.equal(nearestSaaty(1), 1);
  assert.equal(nearestSaaty(2.1), 2);
  assert.equal(nearestSaaty(100), 9);
  assert.equal(nearestSaaty(0.1), 1 / 9);
  assert.equal(nearestSaaty(0), 1);
  assert.equal(nearestSaaty(Infinity), 1);
  assert.equal(nearestSaaty(Number.NaN), 1);
});

test('the template task is solved at once: ranking, bars, explanation and sensitivity', () => {
  const t = open();
  assert.equal(t.$$('[data-decision-template] option').length, 4);
  assert.equal(t.$$('[data-decision-table] tbody tr').length, 5);
  assert.equal(t.$$('.decision__ranking li').length, 5);
  assert.ok(t.$('.decision__chart rect.decision__bar--best'));
  assert.match(t.$('.decision__chart').getAttribute('aria-label'), /Оценки альтернатив/);
  assert.match(t.$('.decision__explain').textContent, /Лучшая альтернатива/);
  assert.ok(t.$('.decision__table--sensitivity'));
  assert.equal(t.$('[data-decision-pairs]').hidden, true);
  assert.match(t.$('[data-decision-open]').getAttribute('href'), /^editor\.html#s=/);
  assert.match(t.$('[data-decision-saved]').textContent, /Сохранённых задач пока нет/);
});

test('editing a number changes the result, the direction and the names are read back', () => {
  const t = open();
  const before = t.$('.decision__ranking li').textContent;
  t.set(t.$('[data-decision-weight="0"]'), '100');
  assert.notEqual(t.$('.decision__ranking li').textContent, before);
  t.set(t.$('[data-decision-score="0-0"]'), '1');
  t.set(t.$('[data-decision-direction="1"]'), 'min', 'change');
  t.set(t.$('[data-decision-criterion="0"]'), 'Новое имя');
  t.set(t.$('[data-decision-alternative="0"]'), 'Первый');
  assert.equal(t.api.problem().criteria[0].name, 'Новое имя');
  assert.equal(t.api.problem().alternatives[0].name, 'Первый');
  assert.equal(t.api.problem().criteria[1].direction, 'min');
  t.set(t.$('[data-decision-score="0-0"]'), '');
  assert.match(t.$('.decision__warning').textContent, /нельзя решить/);
  assert.equal(t.api.last(), null);
});

test('criteria and alternatives are added and removed, the template changes the task', () => {
  const t = open();
  t.click('[data-decision-add-criterion]');
  assert.equal(t.$$('[data-decision-table] thead th').length, 6);
  t.click('[data-decision-add-alternative]');
  assert.equal(t.$$('[data-decision-table] tbody tr').length, 6);
  t.click('[data-decision-remove-alternative="5"]');
  t.click('[data-decision-remove-criterion="4"]');
  assert.equal(t.$$('[data-decision-table] tbody tr').length, 5);
  assert.equal(t.$$('[data-decision-table] thead th').length, 5);
  t.click(t.$('[data-decision-table]'));
  t.set(t.$('[data-decision-template]'), 'engine', 'change');
  assert.equal(t.$$('[data-decision-table] tbody tr').length, 3);
  assert.match(t.$('.decision__explain').textContent, /Собственный/);
});

test('AHP shows the comparisons, the consistency ratio and warns when the judgements contradict each other', () => {
  const t = open();
  t.set(t.$('[data-decision-method]'), 'ahp', 'change');
  assert.equal(t.$('[data-decision-pairs]').hidden, false);
  assert.equal(t.$$('[data-decision-pair]').length, 6);
  assert.match(t.$('.decision__cr').textContent, /CR = /);
  const select = (i, j, value) => t.set(t.$(`[data-decision-pair="${i}-${j}"]`), String(value), 'change');
  select(0, 1, 9);
  select(1, 2, 9);
  select(0, 2, 1 / 9);
  assert.match(t.$('.decision__warning').textContent, /CR больше 0,1/);
  select(0, 1, 1);
  select(1, 2, 1);
  select(0, 2, 1);
  select(0, 3, 1);
  select(1, 3, 1);
  select(2, 3, 1);
  assert.match(t.$('.decision__ok').textContent, /согласованы/);
  t.click(t.$('[data-decision-pair-list]'));
  t.set(t.$('[data-decision-method]'), 'topsis', 'change');
  assert.equal(t.$('[data-decision-pairs]').hidden, true);
  assert.equal(t.api.method(), 'topsis');
  t.set(t.$('[data-decision-weight="0"]'), '0');
  t.set(t.$('[data-decision-method]'), 'ahp', 'change');
  assert.equal(t.$$('[data-decision-pair]').length, 6);
  t.set(t.$('[data-decision-weight="1"]'), '5');
  assert.equal(t.$$('[data-decision-pair]').length, 6);
});

test('the result is copied as Markdown and as a diagram, and a failure is reported', async () => {
  const copied = [];
  const t = open({ clipboard: { writeText: async (text) => copied.push(text) } });
  t.click('[data-decision-copy-md]');
  await tick();
  assert.match(copied[0], /^# Выбор нотации/);
  assert.equal(t.status(), 'Скопировано.');
  t.click('[data-decision-copy-dsl]');
  await tick();
  assert.match(copied[1], /^diagram decision/);
  t.set(t.$('[data-decision-score="0-0"]'), '');
  t.click('[data-decision-copy-md]');
  t.click('[data-decision-copy-dsl]');
  assert.match(t.status(), /нельзя решить/);
  const failing = open({
    clipboard: {
      writeText: async () => {
        throw new Error('denied');
      },
    },
  });
  failing.click('[data-decision-copy-md]');
  await tick();
  assert.equal(failing.status(), 'Не удалось скопировать.');
  const real = open();
  real.window.navigator.clipboard = { writeText: async (text) => copied.push(text) };
  Object.defineProperty(real.window.navigator, 'clipboard', { value: { writeText: async (text) => copied.push(text) }, configurable: true });
  real.click('[data-decision-copy-md]');
  await tick();
  assert.equal(copied.length, 3);
});

test('tasks are saved per user, opened again and deleted', async () => {
  const storage = createStorage(createMemoryBackend());
  await createAccountStore({ storage }).register({ name: 'Ann', email: 'ann@example.com', password: 'correct horse' });
  const t = open({ storage });
  t.click('[data-decision-save]');
  assert.equal(t.status(), 'Не удалось сохранить: введите название.');
  t.set(t.$('[data-decision-method]'), 'ahp', 'change');
  t.set(t.$('[data-decision-name]'), 'Моя задача');
  t.click('[data-decision-save]');
  assert.equal(t.status(), 'Задача «Моя задача» сохранена.');
  assert.equal(t.$$('.decision__saved-item').length, 1);
  t.set(t.$('[data-decision-template]'), 'export', 'change');
  t.set(t.$('[data-decision-method]'), 'wsm', 'change');
  t.click('[data-decision-load]');
  assert.equal(t.status(), 'Задача «Моя задача» открыта.');
  assert.equal(t.api.method(), 'ahp');
  assert.equal(t.$('[data-decision-pairs]').hidden, false);
  assert.equal(t.$$('[data-decision-table] tbody tr').length, 5);
  t.click(t.$('.decision__saved'));
  t.click('[data-decision-delete]');
  assert.equal(t.status(), 'Задача удалена.');
  assert.match(t.$('[data-decision-saved]').textContent, /Сохранённых задач пока нет/);
  const reload = open({ storage });
  assert.equal(reload.$$('.decision__saved-item').length, 0);
});

test('a storage that refuses to write is reported', () => {
  const backend = createMemoryBackend();
  const write = backend.setItem;
  backend.setItem = (key, value) => {
    if (key.includes('decision-tasks')) throw new Error('full');
    write(key, value);
  };
  const t = open({ storage: createStorage(backend) });
  t.set(t.$('[data-decision-name]'), 'X');
  t.click('[data-decision-save]');
  assert.equal(t.status(), 'Не удалось сохранить: нет места в браузере.');
});

test('the English page speaks English', () => {
  const t = open({ lang: 'en' });
  assert.match(t.$('.decision__explain').textContent, /The best alternative/);
  assert.equal(t.$$('[data-decision-method] option')[0].textContent, 'Weighted sum');
  t.set(t.$('[data-decision-method]'), 'ahp', 'change');
  assert.match(t.$('.decision__pair-list').textContent, /How much more important/);
});

test('the 31st saved task says which task it pushed out (RU and EN)', () => {
  const texts = { ru: /Задач больше 30: самая старая «Задача 1» удалена\./, en: /More than 30 tasks: the oldest "Task 1" was removed\./ };
  const realNow = Date.now;
  let clock = realNow.call(Date);
  Date.now = () => (clock += 1);
  try {
    ['ru', 'en'].forEach((lang) => {
      // Task ids come from the clock: saves inside one millisecond would share an id, so the clock is strictly increasing.
      const t = open({ lang });
      const save = (name) => {
        t.set(t.$('[data-decision-name]'), name);
        t.click('[data-decision-save]');
      };
      const word = lang === 'ru' ? 'Задача' : 'Task';
      for (let i = 1; i <= 30; i += 1) save(`${word} ${i}`);
      assert.doesNotMatch(t.status(), /больше|more than/);
      save(`${word} 31`);
      assert.match(t.status(), texts[lang]);
      assert.equal(t.$$('.decision__saved-item').length, 30);
    });
  } finally {
    Date.now = realNow;
  }
});

test('the intro gives three steps, a link to the guide and a hint for every method in both languages', () => {
  for (const lang of ['ru', 'en']) {
    const t = open({ lang });
    assert.equal(t.$$('.decision__steps li').length, 3);
    assert.match(t.$('.decision__how ~ .decision__actions a').getAttribute('href'), /docs\.html\?kind=guides&doc=guide-helpers-overview/);
    const hints = ['wsm', 'ahp', 'topsis'].map((method) => {
      t.set(t.$('[data-decision-method]'), method, 'change');
      return t.$('[data-decision-method-hint]').textContent;
    });
    assert.equal(new Set(hints).size, 3);
    assert.ok(hints.every((hint) => hint.length > 40));
  }
});

test('the example button restores the ready task and says so', () => {
  const t = open();
  t.set(t.$('[data-decision-template]'), 'custom', 'change');
  t.set(t.$('[data-decision-method]'), 'topsis', 'change');
  t.click('[data-decision-example]');
  assert.equal(t.$('[data-decision-template]').value, 'notation');
  assert.equal(t.$('[data-decision-method]').value, 'wsm');
  assert.equal(t.$$('.decision__ranking li').length, 5);
  assert.match(t.status(), /Загружен пример/);
});

test('in AHP a changed weight changes the result, a name keeps the chosen comparisons', () => {
  const t = open();
  t.set(t.$('[data-decision-method]'), 'ahp', 'change');
  const before = t.$('.decision__ranking').textContent;
  t.set(t.$('[data-decision-weight="0"]'), '30');
  assert.notEqual(t.$('.decision__ranking').textContent, before);
  t.set(t.$('[data-decision-pair="0-1"]'), '9', 'change');
  t.set(t.$('[data-decision-criterion="0"]'), 'Новое имя');
  assert.equal(t.$('[data-decision-pair="0-1"]').value, '9');
  assert.notEqual(t.api.recalc(), null);
});

test('equal scores are shown as a tie in the ranking and an unsolvable task says what is wrong', () => {
  const t = open();
  t.set(t.$('[data-decision-template]'), 'custom', 'change');
  ['0-0', '0-1', '1-0', '1-1'].forEach((cell) => t.set(t.$(`[data-decision-score="${cell}"]`), '5'));
  assert.equal(t.$$('.decision__ranking li').filter((li) => li.textContent.includes('(ничья)')).length, 2);
  t.set(t.$('[data-decision-score="0-0"]'), '');
  assert.match(t.$('.decision__warning').textContent, /Заполните все оценки числами/);
  t.set(t.$('[data-decision-score="0-0"]'), '5');
  t.set(t.$('[data-decision-weight="0"]'), '0');
  t.set(t.$('[data-decision-weight="1"]'), '0');
  assert.match(t.$('.decision__warning').textContent, /вес должен быть больше 0/);
  t.click('[data-decision-remove-alternative="1"]');
  assert.match(t.$('.decision__warning').textContent, /минимум два варианта/);
  t.click('[data-decision-remove-criterion="1"]');
  t.click('[data-decision-remove-criterion="0"]');
  assert.match(t.$('.decision__warning').textContent, /хотя бы один критерий/);
  const en = open({ lang: 'en' });
  en.set(en.$('[data-decision-score="0-0"]'), '');
  assert.match(en.$('.decision__warning').textContent, /Fill in all the scores/);
  en.set(en.$('[data-decision-weight="0"]'), '-1');
  assert.match(en.$('.decision__warning').textContent, /number that is 0 or more/);
});

test('another template does not throw away an edited table: the notice brings it back', () => {
  const t = open();
  const toasts = [];
  t.document.addEventListener('dslkit:toast', (event) => toasts.push(event.detail));
  t.set(t.$('[data-decision-template]'), 'export', 'change');
  assert.equal(toasts.length, 0);
  t.set(t.$('[data-decision-criterion="0"]'), 'Моя правка');
  t.set(t.$('[data-decision-template]'), 'notation', 'change');
  assert.equal(toasts.length, 1);
  assert.equal(toasts[0].action.label, 'Вернуть прежнюю');
  assert.equal(t.$('[data-decision-criterion="0"]').value === 'Моя правка', false);
  toasts[0].action.run();
  assert.equal(t.$('[data-decision-criterion="0"]').value, 'Моя правка');
});

test('with blocked browser storage the save says it is not kept instead of confirming it', () => {
  for (const lang of ['ru', 'en']) {
    const storage = { ...createStorage(createMemoryBackend()), volatile: true };
    const t = open({ lang, storage });
    t.set(t.$('[data-decision-name]'), 'Task');
    t.click('[data-decision-save]');
    assert.match(t.status(), lang === 'ru' ? /Не сохранено в браузере.*«Task»/ : /Not saved in the browser.*"Task"/);
  }
});
