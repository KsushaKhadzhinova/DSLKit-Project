import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { readCode, showCode } from '../../site/js/components/code-lines.js';
import { RUN_DELAY_MS, initCodeInput } from '../../site/js/components/code-input.js';

const pages = { ru: readFileSync('site/app/editor.html', 'utf8'), en: readFileSync('site/en/app/editor.html', 'utf8') };
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

const setup = ({ lang = 'ru' } = {}) => {
  const window = new JSDOM(pages[lang], { url: 'http://localhost/', pretendToBeVisual: true }).window;
  const { document } = window;
  const timers = [];
  const cleared = [];
  const api = initCodeInput({ root: document, setTimer: (fn, ms) => timers.push({ fn, ms }) - 1, clearTimer: (id) => cleared.push(id) });
  const input = document.querySelector('.code__input');
  const runs = [];
  document.querySelector('.app-page--editor').addEventListener('dslkit:run', () => runs.push(1));
  const key = (init) => {
    const event = new window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
    input.dispatchEvent(event);
    return event;
  };
  const type = (value, caret = value.length) => {
    input.value = value;
    input.setSelectionRange(caret, caret);
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  };
  return { window, document, api, input, timers, cleared, runs, key, type, lines: () => readCode(document.querySelector('.code__lines')) };
};

test('a page without the text field returns null', () => {
  const { document } = new JSDOM('<!doctype html><html><body><div class="app-page--editor"><ol class="code__lines"></ol></div></body></html>').window;
  assert.equal(initCodeInput({ root: document }), null);
});

test('the field holds the same text as the lines, also after the lines change from outside', async () => {
  const t = setup();
  assert.equal(t.input.value, t.lines());
  showCode(t.document, t.document.querySelector('.code__lines'), 'diagram idef0 "New"');
  await tick();
  assert.equal(t.input.value, 'diagram idef0 "New"');
});

test('typing redraws the lines and asks for a run after a short pause, a new key restarts the pause', () => {
  const t = setup();
  t.type('diagram idef0 "A"\nbox A1 "One"');
  assert.equal(t.lines(), 'diagram idef0 "A"\nbox A1 "One"');
  assert.equal(t.timers.length, 1);
  assert.equal(t.timers[0].ms, RUN_DELAY_MS);
  assert.equal(t.api.pending(), true);
  t.type('diagram idef0 "B"');
  assert.deepEqual(t.cleared, [0]);
  t.timers[1].fn();
  assert.equal(t.runs.length, 1);
  assert.equal(t.api.pending(), false);
  assert.equal(t.lines(), 'diagram idef0 "B"');
});

test('the cursor position is shown in Russian and in English', () => {
  const ru = setup();
  ru.type('one\ntwo three', 7);
  assert.match(ru.document.querySelector('.editor-status__cursor').textContent, /Автосохранение: вкл · стр\. 2, стлб\. 4/);
  assert.deepEqual(ru.api.position(), { line: 2, column: 4 });
  const en = setup({ lang: 'en' });
  en.type('one\ntwo', 5);
  assert.match(en.document.querySelector('.editor-status__cursor').textContent, /line 2, col\. 2/);
  ['keyup', 'click', 'focus'].forEach((name) => en.input.dispatchEvent(new en.window.Event(name)));
});

test('Tab writes an indent, Shift+Tab and Ctrl+Tab are left to the browser', () => {
  const t = setup();
  t.type('a', 1);
  assert.equal(t.key({ key: 'Tab' }).defaultPrevented, true);
  assert.equal(t.input.value, 'a  ');
  assert.equal(t.key({ key: 'Tab', shiftKey: true }).defaultPrevented, false);
  assert.equal(t.key({ key: 'Tab', ctrlKey: true }).defaultPrevented, false);
  assert.equal(t.key({ key: 'x' }).defaultPrevented, false);
});

test('Enter keeps the indent of the line and adds one after an opening brace', () => {
  const t = setup();
  t.type('box A1 {', 8);
  t.key({ key: 'Enter' });
  assert.equal(t.input.value, 'box A1 {\n  ');
  t.type('box A1 {\n  input: X', 19);
  t.key({ key: 'Enter' });
  assert.equal(t.input.value, 'box A1 {\n  input: X\n  ');
  t.type('plain', 5);
  t.key({ key: 'Enter' });
  assert.equal(t.input.value, 'plain\n');
  assert.equal(t.key({ key: 'Enter', ctrlKey: true }).defaultPrevented, false);
  assert.equal(t.key({ key: 'Enter', shiftKey: true }).defaultPrevented, false);
});

test('a closing brace on an indented empty line steps one indent back', () => {
  const t = setup();
  t.type('box A1 {\n  ', 11);
  t.key({ key: '}' });
  assert.equal(t.input.selectionStart, 9);
  t.type('a {\n    ', 8);
  t.key({ key: '}' });
  assert.equal(t.input.selectionStart, 6);
  t.type('x', 1);
  t.key({ key: '}' });
  assert.equal(t.input.selectionStart, 1);
  t.type('', 0);
  t.key({ key: '}' });
  t.type(' ', 1);
  t.key({ key: '}' });
  t.key({ key: '}', ctrlKey: true });
});

test('a link of the problems panel puts the cursor on the line of the problem', () => {
  const t = setup();
  t.type('one\ntwo\nthree', 0);
  const page = t.document.querySelector('.app-page--editor');
  const link = (href) => {
    const a = t.document.createElement('a');
    a.className = 'problems__location';
    if (href) a.setAttribute('href', href);
    page.append(a);
    return a;
  };
  const click = (node) => node.dispatchEvent(new t.window.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.equal(click(link('#line-3')), false);
  assert.equal(t.input.selectionStart, 8);
  click(link('#line-1'));
  assert.equal(t.input.selectionStart, 0);
  assert.equal(click(link(null)), true);
  assert.equal(click(link('#nowhere')), true);
  click(page);
});

test('the field works on a page without the cursor note', () => {
  const window = new JSDOM(
    '<!doctype html><html lang="ru"><body><div class="app-page--editor"><div class="code"><ol class="code__lines"><li class="code__line"><code>a</code></li></ol><textarea class="code__input"></textarea></div></div></body></html>',
  ).window;
  const api = initCodeInput({ root: window.document, setTimer: () => 0, clearTimer: () => {} });
  const input = window.document.querySelector('.code__input');
  input.value = 'b';
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.equal(api.position().line, 1);
});

test('Escape frees the Tab key for one press, so the field is not a keyboard trap', () => {
  const { input, window } = setup();
  const press = (key) => {
    const event = new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    input.dispatchEvent(event);
    return event.defaultPrevented;
  };
  assert.equal(press('Tab'), true);
  press('Escape');
  assert.equal(press('Tab'), false);
  assert.equal(press('Tab'), true);
});

test('the field is sized again when the hidden pane gets a size', () => {
  const window = new JSDOM(pages.ru, { url: 'http://localhost/' }).window;
  let resized = null;
  window.ResizeObserver = class {
    constructor(callback) {
      resized = callback;
    }
    observe() {}
  };
  initCodeInput({ root: window.document });
  const input = window.document.querySelector('.code__input');
  assert.equal(input.style.height, '8px');
  Object.defineProperty(window.document.querySelector('.code__lines'), 'scrollHeight', { value: 400 });
  resized();
  assert.equal(input.style.height, '408px');
});

test('Shift+Tab takes one indent off the line or the selected lines and keeps the caret (UI-07)', () => {
  const t = setup();
  t.type('  a\n    b\nc', 5);
  assert.equal(t.key({ key: 'Tab', shiftKey: true }).defaultPrevented, true);
  assert.equal(t.input.value, '  a\n  b\nc');
  assert.equal(t.input.selectionStart, 3 + 1 + 0);
  t.type('  a\n    b\nc');
  t.input.setSelectionRange(0, 9);
  assert.equal(t.key({ key: 'Tab', shiftKey: true }).defaultPrevented, true);
  assert.equal(t.input.value, 'a\n  b\nc');
  t.type('c');
  assert.equal(t.key({ key: 'Tab', shiftKey: true }).defaultPrevented, false);
});

test('an unfinished IME composition is not drawn, parsed or changed, and it is parsed once after compositionend', () => {
  for (const sample of ['ダイアグラム', '图表', 'תרשים', 'مخطط']) {
    const t = setup();
    t.type('diagram idef0 "A"');
    t.input.dispatchEvent(new t.window.CompositionEvent('compositionstart', { bubbles: true }));
    assert.equal(t.api.pending(), false);
    assert.deepEqual(t.cleared, [0]);
    const draft = `diagram idef0 "${sample}"`;
    t.input.value = draft;
    t.input.dispatchEvent(new t.window.Event('input', { bubbles: true }));
    assert.equal(t.lines(), 'diagram idef0 "A"');
    assert.equal(t.timers.length, 1, 'no run during the composition');
    assert.equal(t.input.value, draft);
    t.input.dispatchEvent(new t.window.CompositionEvent('compositionend', { bubbles: true }));
    assert.equal(t.lines(), draft);
    assert.equal(t.timers.length, 2);
    assert.equal(t.input.value, draft);
  }
});

test('an input event flagged as composing, and Enter during a composition, change nothing', () => {
  const t = setup();
  t.input.value = 'diagram idef0 "X"';
  t.input.dispatchEvent(new t.window.InputEvent('input', { bubbles: true, isComposing: true }));
  assert.equal(t.timers.length, 0);
  const before = t.input.value;
  t.key({ key: 'Enter', isComposing: true });
  assert.equal(t.input.value, before);
});

test('compositionstart with no pending run clears nothing', () => {
  const t = setup();
  t.input.dispatchEvent(new t.window.CompositionEvent('compositionstart', { bubbles: true }));
  assert.deepEqual(t.cleared, []);
});

test('the block and the arrow of the line under the cursor are marked in the drawing', async () => {
  const { document, input, type } = setup({ lang: 'en' });
  const remote = document.querySelector('.canvas__remote');
  remote.innerHTML = '<g class="notation__node" data-id="a" data-line="2"></g><path class="notation__edge" data-line="3"></path><g data-id="b"></g>';
  type('diagram bpmn\nstart a\nflow a -> b', 14);
  const marked = () => [...remote.querySelectorAll('.notation__item--linked')].map((item) => item.dataset.line);
  assert.deepEqual(marked(), ['2']);
  input.setSelectionRange(input.value.length, input.value.length);
  input.dispatchEvent(new document.defaultView.Event('keyup', { bubbles: true }));
  assert.deepEqual(marked(), ['3']);
  // A new drawing keeps the mark for the line of the cursor.
  remote.innerHTML = '<g class="notation__node" data-id="c" data-line="3"></g>';
  await tick();
  assert.deepEqual(marked(), ['3']);
});
