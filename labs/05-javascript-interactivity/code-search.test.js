import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { initCodeSearch } from '../../site/js/components/code-search-view.js';
import { initCodeSearch as lazy } from '../../site/js/components/code-search.js';
import { initCodeInput } from '../../site/js/components/code-input.js';
import { findMatches, innermostBlock, replaceMatches } from '../../site/js/utils/code-search.js';
import { blockRanges, formatCode } from '../../site/js/utils/format-code.js';
import { TEMPLATES, TEMPLATES_RU } from '../../site/js/notations/index.js';
import { parseDiagram } from '../../site/js/notations/index.js';

const pages = { ru: readFileSync('site/app/editor.html', 'utf8'), en: readFileSync('site/en/app/editor.html', 'utf8') };
const CODE = 'diagram idef0 "T"\nbox A1 "Order" {\n input: Order\n box B {\n  x: y\n }\n}\nbox A2 "order"';

const setup = (lang = 'ru', value = CODE) => {
  const window = new JSDOM(pages[lang], { url: 'http://localhost/', pretendToBeVisual: true }).window;
  const { document } = window;
  window.Element.prototype.scrollIntoView = () => {};
  initCodeInput({ root: document, setTimer: () => 0, clearTimer: () => {} });
  const api = initCodeSearch({ root: document });
  const input = document.querySelector('.code__input');
  input.value = value;
  input.setSelectionRange(0, 0);
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
  const key = (init, target = input) => {
    const event = new window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
  };
  const q = (selector) => document.querySelector(selector);
  const [findField, replaceField] = document.querySelectorAll('.code-search__field');
  const buttons = Object.fromEntries([...document.querySelectorAll('.code-search__button')].map((b, i) => [i, b]));
  return { window, document, api, input, key, q, findField, replaceField, buttons };
};

test('findMatches: case, whole word, no overlap, empty query', () => {
  assert.deepEqual(findMatches('aAa', 'a'), [0, 1, 2]);
  assert.deepEqual(findMatches('aAa', 'a', { matchCase: true }), [0, 2]);
  assert.deepEqual(findMatches('aa', 'aa'), [0]);
  assert.deepEqual(findMatches('aaaa', 'aa'), [0, 2]);
  assert.deepEqual(findMatches('cat concat cat_ cat', 'cat', { wholeWord: true }), [0, 16]);
  assert.deepEqual(findMatches('x', ''), []);
  assert.deepEqual(findMatches('İa', 'a'), [1]);
  assert.deepEqual(findMatches('ab', 'abc'), []);
});

test('replaceMatches replaces all or chosen places', () => {
  assert.equal(replaceMatches('a-a-a', 'a', 'bb'), 'bb-bb-bb');
  assert.equal(replaceMatches('a-a-a', 'a', 'b', {}, [2]), 'a-b-a');
  assert.equal(replaceMatches('xyz', 'q', 'b'), 'xyz');
});

test('blockRanges and innermostBlock', () => {
  const ranges = blockRanges(CODE);
  assert.deepEqual(ranges, [
    { from: 1, to: 6 },
    { from: 3, to: 5 },
  ]);
  assert.deepEqual(innermostBlock(ranges, 4), { from: 3, to: 5 });
  assert.equal(innermostBlock(ranges, 0), null);
  assert.deepEqual(blockRanges('} a "{" {\n}\n{ }'), [{ from: 0, to: 1 }]);
  // Two blocks that open on one line: the outer one comes first.
  assert.deepEqual(blockRanges('a { b {\n}\n}'), [
    { from: 0, to: 2 },
    { from: 0, to: 1 },
  ]);
});

test('the formatter is idempotent and keeps the meaning', () => {
  const messy = (text) => text.replace(/\n/g, '\n\n  ').replace(/\{/g, '{  ').replace(/^/, '\n  ');
  const samples = [...Object.values(TEMPLATES), ...Object.values(TEMPLATES_RU), ...Object.values(TEMPLATES).map(messy), CODE, '', '}}{{', 'a {\n"}" }'];
  const meaning = (source) => {
    const model = JSON.parse(JSON.stringify(parseDiagram(source)));
    delete model.problems;
    // Some ids end with the number of their line (category:Account:56); the line numbers are the only thing a formatter may move.
    return JSON.stringify(model, (name, value) => (/^(n|line)$|lines?$/i.test(name) ? undefined : value)).replace(/:\d+"/g, '"');
  };
  for (const source of samples) {
    const once = formatCode(source);
    assert.equal(formatCode(once), once);
    if (/^\s*diagram /.test(source)) assert.equal(meaning(once), meaning(source));
  }
});

test('Ctrl+F opens the panel with the selected word, finds, counts and moves on', () => {
  const { input, key, q, findField, buttons } = setup('en');
  assert.equal(q('.code-search').hidden, true);
  input.setSelectionRange(5, 8);
  const event = key({ key: 'f', ctrlKey: true });
  assert.equal(event.defaultPrevented, true);
  assert.equal(q('.code-search').hidden, false);
  findField.value = 'order';
  findField.dispatchEvent(new findField.ownerDocument.defaultView.Event('input'));
  assert.equal(q('.code-search__count').textContent, 'Matches: 3');
  key({ key: 'Enter' }, findField);
  assert.equal(input.selectionStart, 26);
  buttons[0].click();
  buttons[0].click();
  buttons[0].click();
  assert.ok(input.selectionEnd > input.selectionStart);
  findField.value = 'zzz';
  buttons[0].click();
  assert.equal(q('.code-search__count').textContent, 'Matches: 0');
  findField.value = '';
  buttons[0].click();
  assert.equal(q('.code-search__count').textContent, '');
});

test('a selected word fills the field, a multi-line selection does not; options narrow the search', () => {
  const { input, key, document, findField } = setup('ru');
  input.setSelectionRange(0, 7);
  key({ key: 'F', ctrlKey: true });
  assert.equal(findField.value, 'diagram');
  findField.value = '';
  input.setSelectionRange(0, 30);
  key({ key: 'f', metaKey: true });
  assert.equal(findField.value, '');
  findField.value = 'ORDER';
  const [cs, ww] = document.querySelectorAll('.code-search__check input');
  cs.checked = true;
  cs.dispatchEvent(new document.defaultView.Event('change'));
  assert.equal(document.querySelector('.code-search__count').textContent, 'Найдено: 0');
  cs.checked = false;
  ww.checked = true;
  ww.dispatchEvent(new document.defaultView.Event('change'));
  assert.equal(document.querySelector('.code-search__count').textContent, 'Найдено: 3');
});

test('replace one, replace all, Ctrl+H, Escape and Close', () => {
  const { input, key, q, findField, replaceField, buttons, document } = setup('en');
  key({ key: 'h', ctrlKey: true });
  assert.equal(document.activeElement, replaceField);
  findField.value = 'order';
  replaceField.value = 'Deal';
  buttons[1].click();
  assert.equal(input.value.includes('Deal'), true);
  assert.equal(input.value.match(/Deal/g).length, 1);
  key({ key: 'Enter' }, replaceField);
  assert.equal(input.value.match(/Deal/g).length, 2);
  input.setSelectionRange(input.value.length, input.value.length);
  buttons[1].click();
  buttons[2].click();
  assert.equal(input.value.match(/Deal/gi).length, 3);
  assert.equal(q('.code__line:last-child, .code__lines > :last-child').textContent.includes('Deal'), true);
  findField.value = 'nothing';
  buttons[2].click();
  key({ key: 'x' }, findField);
  key({ key: 'Escape' }, findField);
  assert.equal(q('.code-search').hidden, true);
  key({ key: 'f', ctrlKey: true });
  buttons[5].click();
  assert.equal(q('.code-search').hidden, true);
  key({ key: 'f', ctrlKey: true, altKey: true });
  key({ key: 'f' });
  key({ key: 'F', ctrlKey: true, shiftKey: true });
  assert.equal(q('.code-search').hidden, true);
});

test('folding hides a block, locks the field and unfolds again; the text stays', () => {
  const { api, input, key, q, document, buttons } = setup('en');
  const lines = [...document.querySelectorAll('.code__lines > *')];
  input.setSelectionRange(lines.slice(0, 4).join('x').length * 0 + CODE.indexOf('x: y'), CODE.indexOf('x: y'));
  key({ key: '{', ctrlKey: true, shiftKey: true });
  assert.equal(api.isFolded(), true);
  assert.equal(input.readOnly, true);
  assert.equal(lines[3].classList.contains('code__line--folded'), true);
  assert.equal(lines[4].hidden && lines[5].hidden, true);
  assert.equal(lines[6].hidden, false);
  assert.equal(input.value, CODE);
  key({ key: '[', ctrlKey: true, shiftKey: true });
  key({ key: '}', ctrlKey: true, shiftKey: true });
  assert.equal(api.isFolded(), false);
  assert.equal(input.readOnly, false);
  input.setSelectionRange(0, 0);
  buttons[3].click();
  assert.equal(api.isFolded(), false);
  input.setSelectionRange(CODE.indexOf('input'), CODE.indexOf('input'));
  buttons[3].click();
  assert.equal(api.isFolded(), true);
  buttons[4].click();
  assert.equal(api.isFolded(), false);
  assert.equal(q('.code-search__count').textContent, '');
  key({ key: ']', ctrlKey: true, shiftKey: true });
  key({ key: 'a', ctrlKey: true });
});

test('folded code is unfolded when the lines are redrawn or the panel opens', async () => {
  const { api, input, key, document, window } = setup('en');
  input.setSelectionRange(CODE.indexOf('input'), CODE.indexOf('input'));
  key({ key: '[', ctrlKey: true, shiftKey: true });
  document.querySelector('.code__lines').append(document.createElement('li'));
  await new Promise((resolve) => window.setTimeout(resolve, 20));
  assert.equal(api.isFolded(), false);
  key({ key: '[', ctrlKey: true, shiftKey: true });
  assert.equal(api.isFolded(), true);
  key({ key: 'f', ctrlKey: true });
  assert.equal(api.isFolded(), false);
  api.open(false);
});

test('without the editor page nothing is set up', () => {
  const window = new JSDOM('<p>x</p>').window;
  assert.equal(initCodeSearch({ root: window.document }), null);
});

test('the loader fetches the view on the first search or fold key, carries it out, and then leaves the keys to the view', async () => {
  const window = new JSDOM(pages.en, { url: 'http://localhost/', pretendToBeVisual: true }).window;
  const { document } = window;
  window.Element.prototype.scrollIntoView = () => {};
  initCodeInput({ root: document, setTimer: () => 0, clearTimer: () => {} });
  const input = document.querySelector('.code__input');
  input.value = CODE;
  let loads = 0;
  const load = async () => {
    loads += 1;
    return { initCodeSearch };
  };
  assert.ok(lazy({ root: document, load }));
  const press = (init) => {
    const event = new window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
    input.dispatchEvent(event);
    return event;
  };
  for (const init of [
    { key: 'x', ctrlKey: true },
    { key: 'f' },
    { key: 'f', ctrlKey: true, altKey: true },
    { key: 'q', ctrlKey: true, shiftKey: true },
    { key: 'a', ctrlKey: true },
  ]) {
    assert.equal(press(init).defaultPrevented, false);
  }
  assert.equal(loads, 0);
  assert.equal(press({ key: 'f', ctrlKey: true }).defaultPrevented, true);
  press({ key: 'f', ctrlKey: true });
  await new Promise((resolve) => window.setTimeout(resolve, 20));
  assert.equal(loads, 1);
  assert.equal(document.querySelector('.code-search').hidden, false);
  assert.equal(document.querySelectorAll('.code-search').length, 1);
  press({ key: 'Escape' });
});

test('the loader runs every kind of first key', async () => {
  for (const [init, check] of [
    [{ key: 'h', ctrlKey: true }, (d) => d.activeElement.getAttribute('aria-label') === 'Replace with'],
    [{ key: '{', ctrlKey: true, shiftKey: true }, (d, i) => i.readOnly],
    [{ key: ']', ctrlKey: true, shiftKey: true }, (d, i) => !i.readOnly],
    [{ key: '}', metaKey: true, shiftKey: true }, (d, i) => !i.readOnly],
    [{ key: '[', ctrlKey: true, shiftKey: true }, (d, i) => i.readOnly],
  ]) {
    const window = new JSDOM(pages.en, { url: 'http://localhost/', pretendToBeVisual: true }).window;
    const { document } = window;
    window.Element.prototype.scrollIntoView = () => {};
    initCodeInput({ root: document, setTimer: () => 0, clearTimer: () => {} });
    const input = document.querySelector('.code__input');
    input.value = CODE;
    input.setSelectionRange(CODE.indexOf('x: y'), CODE.indexOf('x: y'));
    lazy({ root: document, load: async () => ({ initCodeSearch }) });
    input.dispatchEvent(new window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
    await new Promise((resolve) => window.setTimeout(resolve, 20));
    assert.ok(check(document, input), JSON.stringify(init));
  }
});

test('the loader does nothing without the editor page', async () => {
  assert.equal(lazy({ root: new JSDOM('<p>x</p>').window.document }), null);
});

test('the loader fetches the real view chunk by default', async () => {
  const window = new JSDOM(pages.ru, { url: 'http://localhost/', pretendToBeVisual: true }).window;
  const { document } = window;
  window.Element.prototype.scrollIntoView = () => {};
  initCodeInput({ root: document, setTimer: () => 0, clearTimer: () => {} });
  lazy({ root: document });
  document.querySelector('.code__input').dispatchEvent(new window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'f', ctrlKey: true }));
  await new Promise((resolve) => window.setTimeout(resolve, 200));
  assert.equal(document.querySelector('.code-search').hidden, false);
});
