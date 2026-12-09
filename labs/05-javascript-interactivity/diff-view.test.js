import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { createDiffView } from '../../site/js/components/diff-view.js';

const VERSIONS = [
  { id: 'aaa1111', message: 'Новая', text: 'a\nb\nc\nd', at: 1_700_000_000_000 },
  { id: 'bbb2222', message: 'Старая', text: 'a\nx', at: 1_690_000_000_000 },
];
const NEXT = '.diff__step[aria-label="Следующее изменение"]';
const PREV = '.diff__step[aria-label="Предыдущее изменение"]';

const setup = ({ lang = 'ru', versions = VERSIONS, current = 'a\nB\nc\nd\ne' } = {}) => {
  const window = new JSDOM('<!doctype html><body><button id="opener">open</button><div id="host"></div></body>').window;
  const { document } = window;
  const state = { current, reverted: [], closed: 0 };
  const view = createDiffView({
    root: document,
    lang,
    versions: () => versions,
    current: () => state.current,
    revert: (entry) => state.reverted.push(entry.id),
    onClose: () => (state.closed += 1),
  });
  document.getElementById('host').append(view.node);
  const $ = (selector) => document.querySelector(selector);
  const press = (selector) => $(selector).dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  const key = (selector, name) => $(selector).dispatchEvent(new window.KeyboardEvent('keydown', { key: name, bubbles: true }));
  return { window, document, state, view, $, press, key, opener: $('#opener') };
};

test('the view opens as a labelled region, with the changes beside each other and the first change marked', () => {
  const { $, view, document, opener } = setup();
  assert.equal(view.isOpen(), false);
  view.open('aaa1111', opener);
  assert.equal(view.isOpen(), true);
  assert.equal($('.diff').getAttribute('role'), 'region');
  assert.equal($('.diff').getAttribute('aria-label'), 'Сравнение версий');
  assert.equal($('.diff__bar').getAttribute('role'), 'toolbar');
  const rows = [...document.querySelectorAll('.diff__row')];
  assert.deepEqual(
    rows.map((row) => row.className.replace('diff__row diff__row--', '').replace(' diff__row--current', '')),
    ['same', 'mod', 'same', 'same', 'add'],
  );
  assert.equal(rows[1].querySelector('.diff__cell--del').textContent, 'b');
  assert.equal(rows[1].querySelector('.diff__cell--add').textContent, 'B');
  assert.equal(rows[1].querySelector('.diff__mark').textContent, 'b');
  assert.equal(rows[1].querySelectorAll('.diff__mark')[1].textContent, 'B');
  assert.equal(rows[4].querySelector('.diff__cell--empty').textContent, '');
  assert.equal(rows[4].querySelectorAll('.diff__no')[1].textContent, '5');
  assert.ok(rows[1].classList.contains('diff__row--current'));
  assert.match($('.diff__position').textContent, /Изменение 1 из 2/);
  assert.match($('.diff__heads').textContent, /Версия aaa1111/);
  assert.match($('.diff__heads').textContent, /Изменений: 2 \(\+2 −1\)/);
  assert.equal(document.activeElement, $(NEXT));
});

test('previous and next walk the blocks of changes and wrap around', () => {
  const { $, press, view, window } = setup();
  window.Element.prototype.scrollIntoView = function scroll() {
    this.dataset.seen = 'yes';
  };
  view.open('aaa1111');
  assert.equal($('.diff__row--current').dataset.seen, 'yes');
  press(NEXT);
  assert.match($('.diff__position').textContent, /2 из 2/);
  press(NEXT);
  assert.match($('.diff__position').textContent, /1 из 2/);
  press(PREV);
  assert.match($('.diff__position').textContent, /2 из 2/);
  assert.equal(view.step(1), 0);
});

test('the inline mode shows one column with signs, the button toggles back', () => {
  const { $, press, view, document } = setup();
  view.open('aaa1111');
  press('.diff__mode');
  assert.equal($('.diff__mode').getAttribute('aria-pressed'), 'true');
  assert.equal($('.diff__mode').textContent, 'Рядом');
  assert.ok($('.diff__body').classList.contains('diff__body--inline'));
  const rows = [...document.querySelectorAll('.diff__row')];
  assert.deepEqual(
    rows.map((row) => row.querySelector('.diff__cell').dataset.sign),
    [' ', '−', '+', ' ', ' ', '+'],
  );
  assert.match($('.diff__heads').textContent, /Версия aaa1111 → Текущий код/);
  press('.diff__mode');
  assert.equal($('.diff__mode').getAttribute('aria-pressed'), 'false');
  assert.equal($('.diff__mode').textContent, 'В одну колонку');
  assert.equal(document.querySelectorAll('.diff__row').length, 5);
});

test('another version can be picked as the base', () => {
  const { $, view, document } = setup();
  view.open('bbb2222');
  assert.equal(view.select.value, 'bbb2222');
  assert.match($('.diff__heads').textContent, /bbb2222/);
  view.select.value = 'aaa1111';
  view.select.dispatchEvent(new document.defaultView.Event('change', { bubbles: true }));
  assert.match($('.diff__heads').textContent, /aaa1111/);
  assert.match($('.diff__position').textContent, /Изменение 1 из 2/);
  view.open('missing');
  assert.equal(view.select.value, 'aaa1111');
  assert.equal(document.querySelectorAll('.diff__select option').length, 2);
});

test('an equal text says so and blocks the steps', () => {
  const { $, view, press, document } = setup({ current: 'a\nb\nc\nd' });
  view.open('aaa1111');
  assert.equal($('.diff__position').textContent, 'Версия совпадает с текущим кодом.');
  assert.equal($(NEXT).disabled, true);
  press(NEXT);
  assert.equal(view.step(1), -1);
  assert.equal(document.querySelectorAll('.diff__row--mod').length, 0);
  assert.equal(document.activeElement, $('.diff__close'));
});

test('without versions the view opens empty and cannot revert', () => {
  const { $, view, document } = setup({ versions: [], lang: 'en', current: 'x' });
  view.open('');
  assert.equal(view.select.disabled, true);
  assert.equal($('.diff__select option').textContent, 'No versions yet.');
  assert.equal($('.diff__revert').disabled, true);
  assert.equal($('.diff').getAttribute('aria-label'), 'Version comparison');
  assert.match($('.diff__heads').textContent, /Changes: 1 \(\+1 −0\)/);
  assert.equal(document.activeElement.getAttribute('aria-label'), 'Next change');
});

test('revert asks first: cancel keeps the code, confirm reverts and closes', () => {
  const { $, press, key, view, state, opener, document } = setup();
  view.open('aaa1111', opener);
  press('.diff__revert');
  assert.equal($('.diff__confirm').hidden, false);
  assert.match($('.diff__question').textContent, /Вернуть версию aaa1111\?/);
  assert.equal(document.activeElement, $('.diff__confirm .button:last-child'));
  press('.diff__confirm .button:last-child');
  assert.equal($('.diff__confirm').hidden, true);
  assert.equal(document.activeElement, $('.diff__revert'));
  press('.diff__revert');
  key('.diff__confirm', 'Escape');
  assert.equal($('.diff__confirm').hidden, true);
  assert.equal(view.isOpen(), true);
  press('.diff__revert');
  press('.diff__confirm .button--primary');
  assert.deepEqual(state.reverted, ['aaa1111']);
  assert.equal(view.isOpen(), false);
  assert.equal(document.activeElement, opener);
});

test('Escape and the close button close the view and give the focus back', () => {
  const { $, press, key, view, state, opener, document } = setup();
  view.open('aaa1111', opener);
  key('.diff__body', 'a');
  assert.equal(view.isOpen(), true);
  key('.diff__body', 'Escape');
  assert.equal(view.isOpen(), false);
  assert.equal(document.activeElement, opener);
  assert.equal(state.closed, 1);
  assert.equal(view.close(), false);
  view.open('aaa1111', opener);
  press('.diff__close');
  assert.equal(state.closed, 2);
  const other = document.createElement('button');
  document.body.append(other);
  view.open('aaa1111', other);
  other.remove();
  press('.diff__close');
  assert.equal($('.diff').hidden, true);
  view.open('aaa1111');
  view.close();
  assert.equal(view.isOpen(), false);
});

test('refresh redraws an open view and ignores a closed one', () => {
  const { $, view, state } = setup();
  assert.equal(view.refresh(), null);
  view.open('aaa1111');
  state.current = 'a\nb\nc\nd';
  view.refresh();
  assert.equal($('.diff__position').textContent, 'Версия совпадает с текущим кодом.');
});
