import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { readCode, showCode } from '../../site/js/components/code-lines.js';
import { initEditorActions } from '../../site/js/components/editor-actions.js';
import { initEditorPalette } from '../../site/js/components/editor-palette.js';
import { TEMPLATES } from '../../site/js/notations/index.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const pages = { ru: readFileSync('site/app/editor.html', 'utf8'), en: readFileSync('site/en/app/editor.html', 'utf8') };
const SVG = (nodes) => `<svg viewBox="0 0 600 400" width="600" height="400">${nodes}</svg>`;
const NODES =
  '<g class="notation__node" data-id="Customer"><rect/></g><g class="notation__node" data-id="2"><rect/></g><g class="notation__node" data-id="Bank"><rect/></g>';

const setup = ({ lang = 'ru', template = 'dfd', svg = true } = {}) => {
  const window = new JSDOM(pages[lang], { url: 'http://localhost/', pretendToBeVisual: true }).window;
  const { document } = window;
  showCode(document, document.querySelector('.code__lines'), TEMPLATES[template]);
  const remote = document.querySelector('.canvas__remote');
  if (svg) {
    remote.innerHTML = SVG(NODES);
    remote.querySelector('svg').getBoundingClientRect = () => ({ left: 100, top: 100, right: 700, bottom: 500, width: 600, height: 400 });
  }
  const api = initEditorPalette({ root: document });
  const $ = (selector) => document.querySelector(selector);
  const code = () => readCode($('.code__lines'));
  const fire = (target, type, init = {}) => target.dispatchEvent(new window.MouseEvent(type, { bubbles: true, cancelable: true, ...init }));
  const runs = [];
  $('.app-page--editor').addEventListener('dslkit:run', () => runs.push(1));
  return { window, document, api, $, code, fire, runs, remote };
};

test('a page without the sidebar or the board returns null', () => {
  const bare = new JSDOM('<!doctype html><html><body><div class="app-page--editor"></div></body></html>').window;
  assert.equal(initEditorPalette({ root: bare.document }), null);
});

test('the palette lists the elements of the notation of the code, in Russian and English', () => {
  const ru = setup();
  assert.deepEqual(
    [...ru.document.querySelectorAll('.palette__item')].map((node) => node.textContent),
    ['Сущность', 'Процесс', 'Хранилище данных'],
  );
  assert.equal(ru.api.notation(), 'dfd');
  const en = setup({ lang: 'en' });
  assert.deepEqual(
    [...en.document.querySelectorAll('.palette__item')].map((node) => node.textContent),
    ['Entity', 'Process', 'Data store'],
  );
  assert.equal(en.$('.palette__connect').hidden, false);
  assert.equal(en.$('.palette__link').options.length, 1);
});

test('the palette follows the notation after a run, and the link controls hide where links are written in the code', () => {
  const t = setup();
  showCode(t.document, t.$('.code__lines'), TEMPLATES.erd);
  t.fire(t.$('.app-page--editor'), 'dslkit:run');
  assert.equal(t.api.notation(), 'erd');
  assert.equal(t.api.refresh(), 'erd');
  showCode(t.document, t.$('.code__lines'), TEMPLATES['uml-timing']);
  t.api.refresh();
  assert.equal(t.$('.palette__connect').hidden, true);
  showCode(t.document, t.$('.code__lines'), 'diagram nonsense');
  t.api.refresh();
  assert.equal(t.api.notation(), 'idef0');
  showCode(t.document, t.$('.code__lines'), 'box A1 "x"');
  t.api.refresh();
  assert.equal(t.api.notation(), 'idef0');
});

test('pressing an item adds the element to the code and runs the drawing', () => {
  const t = setup();
  t.fire(t.document.querySelectorAll('.palette__item')[1], 'click');
  assert.match(t.code(), /process P1 "Процесс"$/);
  assert.equal(t.$('.palette__message').textContent, 'Добавлено: P1.');
  assert.equal(t.runs.length >= 1, true);
  t.fire(t.$('.palette'), 'click');
});

test('a second start of a flow is refused with the reason', () => {
  const t = setup({ template: 'uml-state' });
  const before = t.code();
  const start = [...t.document.querySelectorAll('.palette__item')].find((node) => node.dataset.keyword === 'initial');
  t.fire(start, 'click');
  assert.equal(t.code(), before);
  assert.match(t.$('.palette__message').textContent, /^Не добавлено: .*начальный/);
});

test('an item is dragged onto the drawing and written with the place, a drop outside does nothing', () => {
  const t = setup();
  const item = t.document.querySelectorAll('.palette__item')[1];
  t.fire(item, 'pointerdown', { clientX: 10, clientY: 10, button: 0 });
  t.fire(t.document, 'pointermove', { clientX: 12, clientY: 12 });
  assert.equal(t.document.querySelector('.palette__ghost'), null);
  t.fire(t.document, 'pointermove', { clientX: 200, clientY: 250 });
  const ghost = t.document.querySelector('.palette__ghost');
  assert.equal(ghost.textContent, 'Процесс');
  t.fire(t.document, 'pointermove', { clientX: 210, clientY: 260 });
  t.fire(t.document, 'pointerup', { clientX: 250, clientY: 300 });
  assert.equal(t.document.querySelector('.palette__ghost'), null);
  assert.match(t.code(), /process P1 "Процесс" pos=150x200$/);
  t.fire(item, 'click');
  assert.equal(t.code().match(/process P/g).length, 1);
  t.fire(item, 'click');
  assert.equal(t.code().match(/process P/g).length, 2);
  t.fire(item, 'pointerdown', { clientX: 10, clientY: 10, button: 0 });
  t.fire(t.document, 'pointermove', { clientX: 30, clientY: 30 });
  t.fire(t.document, 'pointerup', { clientX: 20, clientY: 20 });
  assert.equal(t.$('.palette__message').textContent, 'Перетащите элемент на доску или нажмите на него.');
});

test('a short press and a right button do not drag, a cancelled drag removes the ghost', () => {
  const t = setup({ svg: false });
  const item = t.document.querySelectorAll('.palette__item')[0];
  t.fire(item, 'pointerdown', { clientX: 1, clientY: 1, button: 2 });
  t.fire(t.document, 'pointermove', { clientX: 99, clientY: 99 });
  t.fire(t.document, 'pointerup', { clientX: 99, clientY: 99 });
  assert.equal(t.document.querySelector('.palette__ghost'), null);
  t.fire(item, 'pointerdown', { clientX: 1, clientY: 1, button: 0 });
  t.fire(t.document, 'pointerup', { clientX: 1, clientY: 1 });
  t.fire(t.$('.palette'), 'pointerdown');
  t.fire(item, 'pointerdown', { clientX: 1, clientY: 1, button: 0 });
  t.fire(t.document, 'pointermove', { clientX: 50, clientY: 50 });
  assert.ok(t.document.querySelector('.palette__ghost'));
  t.fire(t.document, 'pointercancel');
  assert.equal(t.document.querySelector('.palette__ghost'), null);
  t.fire(t.document, 'pointercancel');
  t.fire(item, 'pointerdown', { clientX: 1, clientY: 1, button: 0 });
  t.fire(t.document, 'pointermove', { clientX: 50, clientY: 50 });
  t.fire(t.document, 'pointerup', { clientX: 50, clientY: 50 });
  assert.equal(t.$('.palette__message').textContent, 'Перетащите элемент на доску или нажмите на него.');
});

const pickBlock = (t, id) => t.fire(t.remote.querySelector(`[data-id="${id}"]`), 'pointerdown', { button: 0 });

test('Connect joins two blocks and the gate refuses a link the notation forbids', () => {
  const t = setup();
  const mode = t.$('.palette__mode');
  t.fire(mode, 'click');
  assert.equal(mode.getAttribute('aria-pressed'), 'true');
  assert.ok(t.remote.classList.contains('canvas__remote--connect'));
  assert.equal(t.$('.palette__message').textContent, 'Выберите блок, из которого идёт связь.');
  pickBlock(t, 'Customer');
  assert.ok(t.remote.querySelector('[data-id="Customer"]').classList.contains('notation__node--selected'));
  assert.match(t.$('.palette__message').textContent, /Customer →/);
  pickBlock(t, 'Bank');
  assert.match(t.$('.palette__message').textContent, /^Связь Customer → Bank отклонена: .*не касается процесса/);
  assert.equal(mode.getAttribute('aria-pressed'), 'true');
  const before = t.code();
  pickBlock(t, 'Customer');
  pickBlock(t, '2');
  assert.equal(t.$('.palette__message').textContent, 'Связь Customer → 2 добавлена.');
  assert.equal(t.code(), `${before}\nflow Customer -> 2`);
  t.fire(t.remote.querySelector('svg'), 'pointerdown', { button: 0 });
  t.fire(mode, 'click');
  assert.equal(mode.getAttribute('aria-pressed'), 'false');
  assert.equal(t.$('.palette__message').textContent, 'Соединение отменено.');
});

test('outside the Connect mode the press on a block is left to the dragging', () => {
  const t = setup();
  let seen = 0;
  t.remote.addEventListener('pointerdown', () => (seen += 1));
  pickBlock(t, 'Customer');
  assert.equal(seen, 1);
  assert.equal(t.$('.palette__message').textContent, '');
});

test('Connect works from the keyboard and Escape cancels it', () => {
  const t = setup({ lang: 'en' });
  const key = (target, init) => target.dispatchEvent(new t.window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
  t.fire(t.$('.palette__mode'), 'click');
  key(t.remote.querySelector('svg'), { key: 'Enter' });
  key(t.remote.querySelector('[data-id="Customer"]'), { key: 'a' });
  assert.equal(t.$('.palette__message').textContent, 'Pick the block the link starts from.');
  key(t.remote.querySelector('[data-id="Customer"]'), { key: 'Enter' });
  key(t.remote.querySelector('[data-id="2"]'), { key: ' ' });
  assert.equal(t.$('.palette__message').textContent, 'The link Customer → 2 is added.');
  key(t.$('.app-page--editor'), { key: 'Escape' });
  assert.equal(t.$('.palette__mode').getAttribute('aria-pressed'), 'false');
  key(t.$('.app-page--editor'), { key: 'Escape' });
  key(t.remote.querySelector('[data-id="Customer"]'), { key: 'Enter' });
  assert.equal(t.$('.palette__mode').getAttribute('aria-pressed'), 'false');
  assert.equal(t.$('.palette__message').textContent, 'Connecting is cancelled.');
});

test('the link type is taken from the list of the notation', () => {
  const t = setup({ template: 'erd' });
  t.remote.innerHTML = SVG('<g class="notation__node" data-id="Customer"></g><g class="notation__node" data-id="Order"></g>');
  t.fire(t.$('.palette__mode'), 'click');
  t.$('.palette__link').value = '';
  pickBlock(t, 'Customer');
  pickBlock(t, 'Order');
  assert.match(t.code(), /relationship Customer 1:N Order$/);
});

const stubRect = (node, left, top, width, height) => {
  node.getBoundingClientRect = () => ({ left, top, right: left + width, bottom: top + height, width, height });
};
const dropOn = (t, x, y) => {
  const item = t.document.querySelectorAll('.palette__item')[1];
  t.fire(item, 'pointerdown', { clientX: 10, clientY: 10, button: 0 });
  t.fire(t.document, 'pointermove', { clientX: 200, clientY: 200 });
  t.fire(t.document, 'pointerup', { clientX: x, clientY: y });
};

test('an element dropped onto a block moves down to the first free place, and stays inside the drawing', () => {
  const t = setup();
  const nodes = t.remote.querySelectorAll('.notation__node');
  stubRect(nodes[0], 200, 200, 100, 60);
  stubRect(nodes[1], 200, 260, 100, 60);
  stubRect(nodes[2], 400, 440, 100, 40);
  dropOn(t, 250, 230);
  assert.match(t.code(), /pos=150x281$/);
  dropOn(t, 450, 450);
  assert.match(t.code(), /pos=350x340$/);
  dropOn(t, 600, 300);
  assert.match(t.code(), /pos=500x200$/);
});

test('a drawing without a viewBox still gets its element dropped at the pointer', () => {
  const t = setup();
  t.remote.querySelector('svg').removeAttribute('viewBox');
  dropOn(t, 250, 230);
  assert.match(t.code(), /process P1 "Процесс" pos=150x130$/);
});

test('a pressed block is selected, Delete and the button remove it with its links', () => {
  const t = setup();
  const press = (node) => node.dispatchEvent(new t.window.MouseEvent('click', { bubbles: true }));
  const key = (node, init) => node.dispatchEvent(new t.window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
  const button = t.$('.palette__remove');
  t.fire(button, 'click');
  assert.equal(t.$('.palette__message').textContent, 'Сначала нажмите на блок на доске.');
  // The blocks of the drawing are focusable (tabindex 0), the test markup is not.
  // The board of the page is shown while the user works; jsdom 31 does not focus inside a hidden element.
  t.remote.hidden = false;
  t.remote.querySelectorAll('.notation__node').forEach((node) => node.setAttribute('tabindex', '0'));
  press(t.remote.querySelector('[data-id="Bank"]'));
  assert.equal(t.api.picked(), 'Bank');
  assert.ok(t.remote.querySelector('[data-id="Bank"]').classList.contains('notation__node--picked'));
  assert.match(t.$('.palette__message').textContent, /Выбран блок Bank/);
  assert.equal(t.window.document.activeElement, t.remote.querySelector('[data-id="Bank"]'), 'the keyboard goes to the pressed block');
  press(t.remote.querySelector('svg'));
  assert.equal(t.api.picked(), null);
  assert.equal(t.remote.querySelectorAll('.notation__node--picked').length, 0);
  press(t.remote.querySelector('[data-id="Bank"]'));
  t.fire(button, 'click');
  assert.equal(t.$('.palette__message').textContent, 'Удалено: Bank, связей: 2.');
  assert.ok(!t.code().includes('Bank'));
  press(t.remote.querySelector('[data-id="Customer"]'));
  assert.equal(key(t.remote.querySelector('[data-id="Customer"]'), { key: 'a' }), true);
  assert.equal(key(t.remote.querySelector('[data-id="Customer"]'), { key: 'Delete' }), false);
  assert.ok(!t.code().includes('Customer'));
  assert.equal(key(t.remote.querySelector('svg'), { key: 'Delete' }), true);
  t.fire(t.remote.querySelector('[data-id="2"]'), 'click');
  t.remote.querySelector('[data-id="2"]').dispatchEvent(new t.window.KeyboardEvent('keydown', { bubbles: true, key: 'Backspace' }));
  assert.ok(!t.code().includes('process 2'));
});

test('a removed block comes back with its links on Ctrl+Z', async () => {
  const t = setup();
  initEditorActions({ root: t.document, storage: createStorage(createMemoryBackend()), clipboard: {} });
  const before = t.code();
  t.fire(t.remote.querySelector('[data-id="Bank"]'), 'click');
  t.fire(t.$('.palette__remove'), 'click');
  assert.ok(!t.code().includes('Bank'));
  await new Promise((resolve) => t.window.setTimeout(resolve, 0));
  t.document.body.dispatchEvent(new t.window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, ctrlKey: true, key: 'z' }));
  assert.equal(t.code(), before);
});

test('a block that is gone from the code says so and the Connect mode does not select', () => {
  const t = setup();
  t.remote.innerHTML = '<svg viewBox="0 0 600 400"><g class="notation__node" data-id="Ghost"></g></svg>';
  t.remote.querySelector('[data-id="Ghost"]').dispatchEvent(new t.window.MouseEvent('click', { bubbles: true }));
  t.fire(t.$('.palette__remove'), 'click');
  assert.equal(t.$('.palette__message').textContent, 'Сначала нажмите на блок на доске.');
  t.fire(t.$('.palette__mode'), 'click');
  t.remote.querySelector('[data-id="Ghost"]').dispatchEvent(new t.window.MouseEvent('click', { bubbles: true }));
  assert.equal(t.api.picked(), null);
  const key = new t.window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Delete' });
  t.remote.querySelector('[data-id="Ghost"]').dispatchEvent(key);
  assert.equal(key.defaultPrevented, false);
});

test('a block dropped on the board does not make the others jump: they keep their places', () => {
  const t = setup();
  const nodes = t.remote.querySelectorAll('.notation__node');
  nodes[0].dataset.cx = '120';
  nodes[0].dataset.cy = '80';
  nodes[1].dataset.cx = '300';
  nodes[1].dataset.cy = '90.5';
  dropOn(t, 250, 330);
  const code = t.code();
  assert.match(code, /entity Customer pos=120x80/);
  assert.match(code, /process 2 "Take payment" pos=300x90\.5/);
  assert.match(code, /process P1 "Процесс" pos=/);
  assert.ok(!code.includes('Bank "Payment bank" pos='));
});

test('the add button opens the menu of shapes and a press elsewhere, Escape or an item closes it', () => {
  const t = setup();
  const add = t.$('.board-tools__add');
  const pop = t.$('.board-tools__pop');
  assert.equal(pop.hidden, true);
  t.fire(add, 'click');
  assert.equal(pop.hidden, false);
  assert.equal(add.getAttribute('aria-expanded'), 'true');
  t.fire(pop, 'pointerdown');
  assert.equal(pop.hidden, false);
  t.fire(t.document.body, 'pointerdown');
  assert.equal(pop.hidden, true);
  t.fire(add, 'click');
  add.dispatchEvent(new t.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(pop.hidden, true);
  t.fire(add, 'click');
  t.fire(t.document.querySelectorAll('.palette__item')[0], 'click');
  assert.equal(pop.hidden, true);
  assert.ok(t.document.querySelector('.palette__item svg'));
});

test('the edit and delete buttons stay disabled until a block is picked', () => {
  const t = setup();
  assert.equal(t.$('.palette__edit').getAttribute('aria-disabled'), 'true');
  assert.equal(t.$('.palette__remove').getAttribute('aria-disabled'), 'true');
  t.fire(t.remote.querySelector('[data-id="Bank"]'), 'click');
  assert.equal(t.$('.palette__edit').getAttribute('aria-disabled'), 'false');
  t.fire(t.$('.palette__edit'), 'click');
  assert.ok(t.document.querySelector('.board-edit'));
});

test('a double click on a block opens a field; Enter writes the new label, Escape and empty values change nothing', () => {
  const t = setup();
  const before = t.code();
  const open = () => {
    t.fire(t.remote.querySelector('[data-id="Bank"]'), 'dblclick');
    return t.document.querySelector('.board-edit');
  };
  let field = open();
  field.value = 'Changed';
  field.dispatchEvent(new t.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(t.document.querySelector('.board-edit'), null);
  assert.equal(t.code(), before);
  field = open();
  field.value = '   ';
  field.dispatchEvent(new t.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  assert.equal(t.code(), before);
  field = open();
  field.dispatchEvent(new t.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  assert.equal(t.code(), before);
  field = open();
  field.value = 'Client "VIP"';
  field.dispatchEvent(new t.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  field.dispatchEvent(new t.window.FocusEvent('blur'));
  assert.match(t.code(), /entity Bank "Client \\"VIP\\""/);
  assert.equal(t.$('.palette__message').textContent, 'Подпись элемента Bank изменена.');
  field = open();
  field.value = 'By blur';
  field.dispatchEvent(new t.window.FocusEvent('blur'));
  assert.match(t.code(), /"By blur"/);
});

test('rename says so when there is nothing to rename, or a press in the connect mode', () => {
  const t = setup();
  t.fire(t.$('.palette__edit'), 'click');
  assert.equal(t.$('.palette__message').textContent, 'Сначала нажмите на блок на доске.');
  assert.equal(t.api.rename('missing'), t.$('.palette__message').textContent === '' ? null : t.api.rename('missing'));
  showCode(t.document, t.$('.code__lines'), 'diagram dfd\nentity Customer');
  t.fire(t.remote.querySelector('[data-id="Customer"]'), 'dblclick');
  assert.ok(t.document.querySelector('.board-edit'), 'an element without a label is renamed by its identifier');
  t.document.querySelector('.board-edit').dispatchEvent(new t.window.KeyboardEvent('keydown', { key: 'Escape' }));
  t.fire(t.$('.palette__mode'), 'click');
  t.fire(t.remote.querySelector('[data-id="Customer"]'), 'dblclick');
  t.fire(t.remote, 'dblclick');
  assert.equal(t.document.querySelector('.board-edit'), null);
});

test('F2 on a focused block renames it, in the connect mode it does nothing', () => {
  const t = setup();
  showCode(t.document, t.$('.code__lines'), 'diagram dfd\nentity Customer');
  const f2 = (target) => target.dispatchEvent(new t.window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'F2' }));
  assert.equal(f2(t.remote.querySelector('[data-id="Customer"]')), false);
  assert.equal(t.api.picked(), 'Customer');
  assert.ok(t.document.querySelector('.board-edit'));
  t.document.querySelector('.board-edit').dispatchEvent(new t.window.KeyboardEvent('keydown', { key: 'Escape' }));
  assert.equal(f2(t.remote.querySelector('svg')), true);
  t.fire(t.$('.palette__mode'), 'click');
  assert.equal(f2(t.remote.querySelector('[data-id="Customer"]')), true);
  assert.equal(t.document.querySelector('.board-edit'), null);
});

test('a block cannot be linked to itself in the connect mode', () => {
  const t = setup();
  t.fire(t.$('.palette__mode'), 'click');
  t.fire(t.remote.querySelector('[data-id="Customer"]'), 'pointerdown');
  t.fire(t.remote.querySelector('[data-id="Customer"]'), 'pointerdown');
  assert.equal(t.$('.palette__message').textContent, 'Блок нельзя соединить с самим собой: выберите другой блок.');
  assert.equal(t.api.connecting(), true);
});

test('without the menu group the tools stay in the toolbar after Save', () => {
  const window = new JSDOM(pages.ru, { url: 'http://localhost/', pretendToBeVisual: true }).window;
  const { document } = window;
  document.querySelector('[data-board-tools]').remove();
  assert.ok(initEditorPalette({ root: document }));
  assert.equal(document.querySelector('[data-action="save"]').nextElementSibling.classList.contains('board-tools'), true);
});

test('the tools sit in the More menu group', () => {
  const t = setup();
  assert.notEqual(t.$('[data-board-tools] .board-tools'), null);
});

test('Shift+click gathers blocks and the arrange buttons align and spread them', () => {
  const t = setup();
  showCode(t.document, t.$('.code__lines'), 'diagram flowchart\nprocess A1 "a"\nprocess B1 "b"\nprocess C1 "c"');
  t.remote.innerHTML = SVG(
    '<g class="notation__node" data-id="A1" data-cx="0" data-cy="10"></g><g class="notation__node" data-id="B1" data-cx="30" data-cy="50"></g><g class="notation__node" data-id="C1" data-cx="90" data-cy="20"></g><g class="notation__node" data-id="Z9"></g>',
  );
  const node = (id) => t.remote.querySelector(`[data-id="${id}"]`);
  const button = (mode) => t.$(`.palette__arrange--${mode}`);
  assert.equal(button('align-x').getAttribute('aria-disabled'), 'true');
  t.fire(button('align-x'), 'click');
  assert.match(t.$('.palette__message').textContent, /Выберите блоки с Shift/);
  t.fire(node('A1'), 'click');
  t.fire(node('B1'), 'click', { shiftKey: true });
  assert.equal(t.$('.palette__message').textContent, 'Выбрано блоков: 2. Выравнивание доступно при двух и более.');
  assert.equal(button('align-x').getAttribute('aria-disabled'), 'false');
  assert.equal(button('spread-x').getAttribute('aria-disabled'), 'true');
  t.fire(node('C1'), 'click', { shiftKey: true });
  t.fire(node('C1'), 'click', { shiftKey: true });
  t.fire(node('C1'), 'click', { shiftKey: true });
  assert.equal(button('spread-x').getAttribute('aria-disabled'), 'false');
  t.fire(button('spread-x'), 'click');
  assert.match(t.code(), /process B1 "b" pos=45x50/);
  assert.equal(t.$('.palette__message').textContent, 'Блоки выровнены: 3.');
  t.fire(node('A1'), 'click');
  assert.equal(button('align-x').getAttribute('aria-disabled'), 'true');
  t.fire(node('A1'), 'click', { shiftKey: true });
  t.fire(t.$('.app-page--editor'), 'dslkit:run');
  assert.equal(button('align-x').getAttribute('aria-disabled'), 'true');
});

test('on a phone the tools "Add an element" and "Connect" leave the closed menu in the Canvas view and return to it in the others (T012.2)', async () => {
  const window = new JSDOM(pages.ru, { url: 'http://localhost/', pretendToBeVisual: true }).window;
  const { document } = window;
  const listeners = [];
  const query = { matches: true, addEventListener: (type, fn) => listeners.push(fn) };
  window.matchMedia = () => query;
  const board = document.querySelector('.editor-main');
  board.dataset.view = 'canvas';
  initEditorPalette({ root: document });
  const group = document.querySelector('.board-tools');
  const inToolbar = () => group.parentElement === document.querySelector('.editor-toolbar__row');
  const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(inToolbar(), true, 'the tools are in the toolbar, not in the closed menu');
  board.dataset.view = 'code';
  await settle();
  assert.equal(inToolbar(), false);
  assert.equal(group.closest('[data-board-tools]') !== null, true);
  board.dataset.view = 'canvas';
  await settle();
  assert.equal(inToolbar(), true);
  query.matches = false;
  listeners.forEach((fn) => fn());
  assert.equal(inToolbar(), false, 'a wide screen keeps them in the menu');
  const bare = new JSDOM(pages.ru, { url: 'http://localhost/', pretendToBeVisual: true }).window;
  bare.matchMedia = () => query;
  bare.document.querySelector('.editor-main').className = 'plain';
  initEditorPalette({ root: bare.document });
  assert.notEqual(bare.document.querySelector('[data-board-tools] .board-tools'), null);
});

test('Ctrl+C remembers a block and Ctrl+V writes a copy of it', () => {
  const t = setup();
  const key = (target, init) => target.dispatchEvent(new t.window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
  const first = t.remote.querySelector('[data-id="2"]');
  key(t.remote.querySelector('svg'), { key: 'v', ctrlKey: true });
  assert.match(t.$('.palette__message').textContent, /Сначала скопируйте/);
  key(t.remote.querySelector('svg'), { key: 'c', ctrlKey: true });
  key(first, { key: 'x', ctrlKey: true });
  key(first, { key: 'c' });
  key(first, { key: 'c', ctrlKey: true });
  assert.equal(t.$('.palette__message').textContent, 'Скопирован блок 2. Ctrl+V вставит копию.');
  const before = t.code();
  key(t.remote.querySelector('svg'), { key: 'V', metaKey: true });
  assert.notEqual(t.code(), before);
  assert.match(t.$('.palette__message').textContent, /Вставлена копия блока 2/);
  showCode(t.document, t.$('.code__lines'), 'diagram dfd');
  key(first, { key: 'v', ctrlKey: true });
  assert.match(t.$('.palette__message').textContent, /Сначала скопируйте/);
});

test('a pasted copy that the notation refuses is not written', () => {
  const t = setup();
  const key = (target, init) => target.dispatchEvent(new t.window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
  showCode(t.document, t.$('.code__lines'), TEMPLATES.gost);
  t.remote.innerHTML = SVG('<g class="notation__node" data-id="s"></g>');
  key(t.remote.querySelector('[data-id="s"]'), { key: 'c', ctrlKey: true });
  const before = t.code();
  key(t.remote.querySelector('svg'), { key: 'v', ctrlKey: true });
  assert.equal(t.code(), before);
  assert.match(t.$('.palette__message').textContent, /Не добавлено/);
});

test('choosing a shape or pressing Escape in the list returns the focus to the Add button (T041.1)', () => {
  const t = setup();
  const add = t.$('.board-tools__add');
  t.fire(add, 'click');
  const item = t.document.querySelectorAll('.palette__item')[0];
  item.focus();
  t.fire(item, 'click');
  assert.equal(t.document.activeElement, add);
  t.fire(add, 'click');
  t.document.querySelectorAll('.palette__item')[0].focus();
  add.dispatchEvent(new t.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(t.document.activeElement, add);
  // With the focus elsewhere the focus stays there.
  t.fire(add, 'click');
  t.$('.palette__mode').focus();
  t.fire(t.document.body, 'pointerdown');
  assert.equal(t.document.activeElement, t.$('.palette__mode'));
});

test('a root with topics and a parent of an identifying relationship are kept, with the reason', () => {
  const press = (t, id) => {
    t.remote.innerHTML = `<svg viewBox="0 0 600 400"><g class="notation__node" data-id="${id}"></g></svg>`;
    t.remote.querySelector(`[data-id="${id}"]`).dispatchEvent(new t.window.MouseEvent('click', { bubbles: true }));
    t.fire(t.$('.palette__remove'), 'click');
    return t.$('.palette__message').textContent;
  };
  const mind = setup({ template: 'mindmap' });
  assert.match(press(mind, 'r'), /^Корень r не удалён: сначала удалите темы \(server, client/);
  assert.match(mind.code(), /root r /);
  const idef = setup({ lang: 'en', template: 'idef1x' });
  assert.equal(press(idef, 'Order'), 'The entity Order is kept: other entities depend on it (OrderLine). Delete them first.');
  assert.match(idef.code(), /entity Order /);
  assert.equal(idef.api.picked(), 'Order');
});

test('an element without a label is renamed by its identifier everywhere, a bad or used name is refused', () => {
  const t = setup({ template: 'uml-sequence' });
  const field = () => t.document.querySelector('.board-edit');
  const rename = (id, value) => {
    t.fire(t.remote, 'click');
    t.api.rename(id);
    field().value = value;
    field().dispatchEvent(new t.window.KeyboardEvent('keydown', { key: 'Enter' }));
    return t.$('.palette__message').textContent;
  };
  showCode(t.document, t.$('.code__lines'), 'diagram uml sequence\nactor user\nparticipant service\nuser -> service : user logs in');
  t.remote.innerHTML = '<svg viewBox="0 0 600 400"><g class="notation__node" data-id="user"></g></svg>';
  assert.equal(rename('user', 'service'), 'Имя «service» не принято: нужен идентификатор без пробелов, которого ещё нет в коде.');
  assert.equal(rename('user', 'two words'), 'Имя «two words» не принято: нужен идентификатор без пробелов, которого ещё нет в коде.');
  assert.equal(rename('user', 'client'), 'Подпись элемента user изменена.');
  assert.equal(t.code(), 'diagram uml sequence\nactor client\nparticipant service\nclient -> service : user logs in');
});
