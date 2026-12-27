import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { initCodeComplete, suggestionsFor } from '../../site/js/components/code-complete.js';
import { initCodeInput } from '../../site/js/components/code-input.js';

const pages = { ru: readFileSync('site/app/editor.html', 'utf8'), en: readFileSync('site/en/app/editor.html', 'utf8') };

const setup = (lang = 'ru') => {
  const window = new JSDOM(pages[lang], { url: 'http://localhost/', pretendToBeVisual: true }).window;
  const { document } = window;
  initCodeInput({ root: document, setTimer: () => 0, clearTimer: () => {} });
  const api = initCodeComplete({ root: document });
  const input = document.querySelector('.code__input');
  const type = (value, caret = value.length) => {
    input.value = value;
    input.setSelectionRange(caret, caret);
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  };
  const key = (init) => {
    const event = new window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
    input.dispatchEvent(event);
    return event;
  };
  const items = () => [...document.querySelectorAll('.code-complete__item')].map((item) => item.textContent);
  return { window, document, api, input, type, key, items, list: document.querySelector('.code-complete') };
};

test('a word at the start of a line is completed from the keywords, a later word from the names in the code', () => {
  assert.deepEqual(
    suggestionsFor('diagram bpmn\nta', 15).items.map((item) => item.value),
    ['task'],
  );
  assert.equal(suggestionsFor('diagram bpmn\nta', 15).items[0].kind, 'keyword');
  const named = suggestionsFor('diagram bpmn\ntask Order_check\nflow Ord', 38);
  assert.deepEqual(
    named.items.map((item) => item.value),
    ['Order_check'],
  );
  assert.equal(named.items[0].kind, 'node', 'after an edge keyword the node ids of the registry parser are offered');
  const plain = suggestionsFor('diagram bpmn\ntask Order_check\nzzz Ord', 36);
  assert.equal(plain.items[0].kind, 'name');
  assert.equal(suggestionsFor('diagram', 7), null, 'a word that is complete has nothing to add');
  assert.equal(suggestionsFor('diagram bpmn\n  ', 15), null, 'no word before the caret');
  assert.equal(suggestionsFor('qqq', 3), null, 'nothing starts with it');
  assert.equal(suggestionsFor('diagram bpmn\nflow Zz', 20), null);
  assert.ok(suggestionsFor('diagram bpmn\ne', 14).items.length <= 8);
});

test('a page without the editor has no suggestions', () => {
  const bare = new JSDOM('<!doctype html><html><body></body></html>').window;
  assert.equal(initCodeComplete({ root: bare.document }), null);
});

test('typing opens the list, the arrows choose, Enter inserts the word and the code follows', () => {
  const t = setup();
  t.type('diagram bpmn\nin', 15);
  assert.equal(t.list.hidden, false);
  assert.ok(t.items().length >= 2);
  assert.equal(t.api.isOpen(), true);
  assert.equal(t.input.getAttribute('aria-activedescendant'), 'code-complete-0');
  t.key({ key: 'ArrowDown' });
  assert.equal(t.input.getAttribute('aria-activedescendant'), 'code-complete-1');
  t.key({ key: 'ArrowUp' });
  t.key({ key: 'ArrowUp' });
  assert.equal(t.input.getAttribute('aria-activedescendant'), `code-complete-${t.items().length - 1}`);
  t.key({ key: 'ArrowDown' });
  assert.equal(t.input.getAttribute('aria-activedescendant'), 'code-complete-0');
  const first = t.items()[0];
  const event = t.key({ key: 'Enter' });
  assert.equal(event.defaultPrevented, true);
  assert.equal(t.input.value, `diagram bpmn\n${first}`);
  assert.equal(t.list.hidden, true);
  assert.equal(t.api.isOpen(), false);
  assert.match(t.document.querySelector('.code__lines').textContent, new RegExp(first));
});

test('Tab inserts too, Escape closes, other keys and shortcuts pass through, a click on an item inserts it', () => {
  const t = setup('en');
  t.type('ta', 2);
  assert.deepEqual(t.items(), ['task']);
  assert.equal(t.key({ key: 'x' }).defaultPrevented, false);
  assert.equal(t.key({ key: 'Enter', ctrlKey: true }).defaultPrevented, false);
  assert.equal(t.list.hidden, false);
  assert.equal(t.key({ key: 'Escape' }).defaultPrevented, true);
  assert.equal(t.list.hidden, true);
  assert.equal(t.key({ key: 'Enter' }).defaultPrevented, true, 'the field handles Enter itself when no list is open');
  t.type('ta', 2);
  assert.equal(t.key({ key: 'Tab' }).defaultPrevented, true);
  assert.equal(t.input.value, 'task');
  t.type('ta', 2);
  t.document.querySelector('.code-complete__item').dispatchEvent(new t.window.MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  assert.equal(t.input.value, 'task');
  t.type('ta', 2);
  t.input.dispatchEvent(new t.window.Event('blur'));
  assert.equal(t.list.hidden, true);
  t.type('ta', 2);
  t.input.setSelectionRange(0, 2);
  t.input.dispatchEvent(new t.window.Event('input', { bubbles: true }));
  assert.equal(t.list.hidden, true, 'a selection shows no list');
});

test('Enter alone stays a line break; it inserts a suggestion only after the arrows chose one', () => {
  const t = setup('en');
  t.type('ta', 2);
  assert.deepEqual(t.items(), ['task']);
  t.key({ key: 'Enter' });
  assert.notEqual(t.input.value, 'task', 'the typed word is not swapped for a suggestion');
  t.type('ta', 2);
  t.key({ key: 'ArrowDown' });
  t.key({ key: 'Enter' });
  assert.equal(t.input.value, 'task');
});

test('the words come from the registry of the notation of the header: types, keywords of that notation, existing nodes', () => {
  const values = (text) => suggestionsFor(text, text.length)?.items.map((item) => item.value);
  assert.ok(values('diagram pe').includes('pert'), 'the notation after the word diagram');
  assert.equal(suggestionsFor('diagram pe', 10).items[0].kind, 'type');
  assert.deepEqual(values('diagram uml usecase\nac'), ['actor']);
  assert.equal(values('diagram uml usecase\nta'), undefined, 'a task is not a word of a use case diagram');
  assert.ok(values('diagram uml sequence\npart').includes('participant'), 'a notation without a node table keeps the common words');
  assert.deepEqual(values('diagram uml u'), ['usecase']);
  assert.equal(suggestionsFor('diagram uml nothing\nzz', 22), null);
  const nodes = 'diagram uml usecase\nactor Client\nusecase Pay\nlink Client -> P';
  const found = suggestionsFor(nodes, nodes.length);
  assert.deepEqual(
    found.items.map((item) => item.value),
    ['Pay'],
  );
  assert.equal(found.items[0].kind, 'node');
  assert.equal(values('diagram nothing\nfoo -> b'), undefined, 'an unknown notation has no nodes to refer to');
  assert.deepEqual(values('diagram uml usecase\nactor Client\nlink C'), ['Client']);
});

test('the list is announced and linked to the field for a screen reader, in both languages', () => {
  const t = setup('en');
  t.type('ta', 2);
  assert.equal(t.input.getAttribute('aria-expanded'), 'true');
  assert.equal(t.input.getAttribute('aria-controls'), t.list.id);
  assert.match(t.document.querySelector('.code-complete + [role="status"]').textContent, /1 suggestion\./);
  t.key({ key: 'Escape' });
  assert.equal(t.input.getAttribute('aria-expanded'), 'false');
  const ru = setup('ru');
  ru.type('ta', 2);
  assert.match(ru.document.querySelector('[role="status"]').textContent, /1 подсказка\./);
});
