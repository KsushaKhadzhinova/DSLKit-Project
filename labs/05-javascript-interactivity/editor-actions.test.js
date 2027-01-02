import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mock, test } from 'node:test';
import { JSDOM } from 'jsdom';
import { readCode, showCode } from '../../site/js/components/code-lines.js';
import { FIT_MAX, FIT_MIN_SMALL, ZOOM_MAX, ZOOM_MIN, ZOOM_STEP } from '../../site/js/components/canvas-view.js';
import { codeFromHash, initEditorActions } from '../../site/js/components/editor-actions.js';
import { initEditor } from '../../site/js/components/editor.js';
import { clearPositions, formatCode } from '../../site/js/utils/format-code.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const pages = { ru: readFileSync('site/app/editor.html', 'utf8'), en: readFileSync('site/en/app/editor.html', 'utf8') };
const memory = () => createStorage(createMemoryBackend());
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

const setup = ({ lang = 'ru', clipboard = { writeText: async () => {} }, storage = memory(), prepare = () => {}, url = 'http://localhost/' } = {}) => {
  const window = new JSDOM(pages[lang], { url }).window;
  const { document } = window;
  prepare(document);
  initEditor({ root: document, storage, setTimer: () => 0, clearTimer: () => {} });
  const api = initEditorActions({ root: document, storage, clipboard });
  const press = (selector) => document.querySelector(selector).dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  const note = () => document.querySelector('.editor-status__saved').textContent;
  const code = () => readCode(document.querySelector('.code__lines'));
  const write = async (text) => {
    showCode(document, document.querySelector('.code__lines'), text);
    await tick();
  };
  return { window, document, api, storage, press, note, code, write };
};

test('a page without the editor returns null', () => {
  const { document } = new JSDOM('<!doctype html><html><body></body></html>').window;
  assert.equal(initEditorActions({ root: document, storage: memory() }), null);
});

test('undo and redo walk through the states of the code', async () => {
  const { api, press, note, code, write } = setup();
  const first = code();
  await write('diagram idef0 "One"');
  await write('diagram idef0 "Two"');
  assert.equal(api.states().length, 3);
  press('[data-action="undo"]');
  assert.equal(code(), 'diagram idef0 "One"');
  assert.match(note(), /отменено/);
  await tick();
  assert.equal(api.states().length, 3);
  press('[data-action="undo"]');
  assert.equal(code(), first);
  press('[data-action="undo"]');
  assert.equal(note(), 'Отменять нечего.');
  press('[data-action="redo"]');
  press('[data-action="redo"]');
  assert.equal(code(), 'diagram idef0 "Two"');
  assert.match(note(), /возвращено/);
  press('[data-action="redo"]');
  assert.equal(note(), 'Возвращать нечего.');
});

test('Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y undo and redo from the canvas, and the code field (it shares the one history)', async () => {
  const { window, document, code, write, note } = setup();
  const first = code();
  await write('diagram idef0 "One"');
  const key = (target, init) => {
    const event = new window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, ctrlKey: true, ...init });
    target.dispatchEvent(event);
    return event;
  };
  const canvas = document.querySelector('.canvas__remote');
  assert.equal(key(canvas, { key: 'z' }).defaultPrevented, true);
  assert.equal(code(), first);
  assert.equal(key(canvas, { key: 'y' }).defaultPrevented, true);
  assert.equal(code(), 'diagram idef0 "One"');
  key(canvas, { key: 'z' });
  key(canvas, { key: 'Z', shiftKey: true });
  assert.equal(code(), 'diagram idef0 "One"');
  assert.match(note(), /возвращено/);
  const field = document.querySelector('.code__input');
  assert.equal(key(field, { key: 'z' }).defaultPrevented, true);
  const search = document.createElement('input');
  document.body.append(search);
  assert.equal(key(search, { key: 'z' }).defaultPrevented, false);
  assert.equal(key(canvas, { key: 'z', altKey: true }).defaultPrevented, false);
  assert.equal(key(canvas, { key: 'q' }).defaultPrevented, false);
});

test('a new change after undo drops the redo branch and the history is limited', async () => {
  const { api, press, code, write } = setup();
  await write('diagram idef0 "A"');
  press('[data-action="undo"]');
  await tick();
  await write('diagram idef0 "B"');
  press('[data-action="redo"]');
  assert.equal(code(), 'diagram idef0 "B"');
  for (let index = 0; index < 110; index += 1) await write(`diagram idef0 "N${index}"`);
  assert.equal(api.states().length, 100);
  assert.equal(api.position(), 99);
});

test('English messages are used on the English page', async () => {
  const { press, note, write } = setup({ lang: 'en' });
  press('[data-action="undo"]');
  assert.equal(note(), 'Nothing to undo.');
  await write('diagram idef0 "One"');
  press('[data-action="undo"]');
  assert.equal(note(), 'Change undone.');
});

test('Save and Ctrl+S ask the autosave to save at once, even with the switch off', () => {
  const window = new JSDOM(pages.ru, { url: 'http://localhost/' }).window;
  const { document } = window;
  const storage = memory();
  initEditor({ root: document, storage, setTimer: () => 0, clearTimer: () => {}, now: () => Date.UTC(2026, 9, 24, 9, 30) });
  initEditorActions({ root: document, storage });
  document.querySelector('.editor-toolbar__switch').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(document.querySelector('.editor-toolbar__switch').getAttribute('aria-checked'), 'false');
  document.querySelector('[data-action="save"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.match(storage.get('editor-source'), /^diagram idef0/);
  assert.match(document.querySelector('.editor-status__saved').textContent, /Сохранено/);
  storage.set('editor-source', 'old');
  const other = new window.KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true });
  document.querySelector('.code').dispatchEvent(other);
  assert.equal(other.defaultPrevented, true);
  assert.match(storage.get('editor-source'), /^diagram idef0/);
  const plain = new window.KeyboardEvent('keydown', { key: 's', bubbles: true, cancelable: true });
  document.querySelector('.code').dispatchEvent(plain);
  assert.equal(plain.defaultPrevented, false);
});

test('Check runs the diagram and moves focus to the first problem, or says there is none', () => {
  const { document, press, note } = setup();
  const runs = mock.fn();
  document.querySelector('.app-page--editor').addEventListener('dslkit:run', runs);
  press('[data-action="check"]');
  assert.equal(runs.mock.callCount(), 1);
  assert.equal(document.activeElement, document.querySelector('.problems__location'));
  assert.equal(note(), 'Проверка выполнена.');
  document.querySelector('.problems__list').replaceChildren();
  press('[data-action="check"]');
  assert.equal(note(), 'Проверка выполнена: проблем нет.');
});

test('Format indents the code by blocks and reports when nothing changes', async () => {
  const { press, note, code, write } = setup();
  await write('diagram idef0 "T"\nbox A0 "x" {\ninput: Order\n}\n');
  press('[data-action="format"]');
  assert.equal(code(), 'diagram idef0 "T"\nbox A0 "x" {\n  input: Order\n}');
  assert.equal(note(), 'Код отформатирован.');
  press('[data-action="format"]');
  assert.equal(note(), 'Код уже отформатирован.');
});

test('Share copies the code to the clipboard and reports a failure', async () => {
  const copied = [];
  const ok = setup({ clipboard: { writeText: async (text) => copied.push(text) } });
  await ok.api.actions.share();
  assert.equal(copied.length, 1);
  assert.match(copied[0], /^http:\/\/localhost\/#s=[\w-]+$/);
  assert.equal(codeFromHash(copied[0].slice('http://localhost/'.length)), ok.code());
  assert.equal(ok.note(), 'Ссылка на диаграмму скопирована: по ней откроется этот код.');
  const failing = setup({
    clipboard: {
      writeText: async () => {
        throw new Error('denied');
      },
    },
  });
  await failing.api.actions.share();
  assert.equal(failing.note(), 'Не удалось скопировать код.');
});

test('Auto layout removes the places written by moving blocks', async () => {
  const { press, note, code, write } = setup();
  press('[data-action="layout"]');
  assert.equal(note(), 'В коде нет ручного расположения блоков.');
  await write('diagram idef0 "T"\nbox A0 "x pos=1x1" pos=10x20 {');
  press('[data-action="layout"]');
  assert.equal(code(), 'diagram idef0 "T"\nbox A0 "x pos=1x1" {');
  assert.equal(note(), 'Ручное расположение блоков сброшено.');
});

test('the Theme button switches between light and dark and remembers the choice', () => {
  const { document, press, storage } = setup();
  document.documentElement.dataset.theme = 'light';
  press('[data-action="theme"]');
  assert.equal(document.documentElement.dataset.theme, 'dark');
  assert.equal(storage.get('theme'), 'dark');
  press('[data-action="theme"]');
  assert.equal(document.documentElement.dataset.theme, 'light');
  assert.equal(storage.get('theme'), 'light');
});

test('the menu buttons and the Files section open and close the explorer', () => {
  const { document, press } = setup();
  const sidebar = document.querySelector('.editor-sidebar');
  press('.editor-topbar [data-action="sidebar"]');
  assert.ok(sidebar.classList.contains('editor-sidebar--open'));
  assert.equal(document.querySelector('.editor-topbar [data-action="sidebar"]').getAttribute('aria-pressed'), 'true');
  press('[data-panel="files"]');
  assert.equal(sidebar.classList.contains('editor-sidebar--open'), false);
  assert.equal(document.querySelector('[data-panel="files"]').getAttribute('aria-pressed'), 'false');
  press('[data-panel="files"]');
  assert.ok(sidebar.classList.contains('editor-sidebar--open'));
});

test('without the explorer the menu buttons do nothing', () => {
  const { document, api, press } = setup({ prepare: (document) => document.querySelector('.editor-sidebar').remove() });
  press('.editor-topbar [data-action="sidebar"]');
  assert.equal(api.actions.sidebar(), false);
  assert.equal(document.querySelector('.editor-sidebar'), null);
});

test('the banner button shows and hides the problems panel', () => {
  const { document, press } = setup();
  const button = document.querySelector('.editor-banner [data-action="problems"]');
  press('.editor-banner [data-action="problems"]');
  assert.equal(button.getAttribute('aria-expanded'), 'true');
  assert.ok(document.querySelector('.problems').classList.contains('problems--open'));
  assert.equal(document.activeElement, document.querySelector('.problems__location'));
  press('.editor-banner [data-action="problems"]');
  assert.equal(button.getAttribute('aria-expanded'), 'false');
  assert.equal(document.querySelector('.problems').classList.contains('problems--open'), false);
});

test('zoom buttons change the scale of the drawing within the limits and Fit resets it', () => {
  const { document, api, press } = setup();
  const remote = document.querySelector('.canvas__remote');
  press('[data-action="zoom-in"]');
  assert.equal(api.zoom(), ZOOM_STEP);
  assert.equal(remote.dataset.zoom, String(ZOOM_STEP));
  assert.equal(remote.style.getPropertyValue('--canvas-zoom'), String(ZOOM_STEP));
  for (let index = 0; index < 30; index += 1) press('[data-action="zoom-in"]');
  assert.equal(api.zoom(), ZOOM_MAX);
  assert.ok(ZOOM_MAX >= 16 && ZOOM_MAX <= 64);
  press('[data-action="zoom-fit"]');
  assert.equal(api.zoom(), 1);
  assert.equal('zoom' in remote.dataset, false);
  for (let index = 0; index < 30; index += 1) press('[data-action="zoom-out"]');
  assert.equal(api.zoom(), ZOOM_MIN);
});

// A canvas of 400 x 300 with a drawing of the given viewBox; the drawing starts at (10, 20) and grows with the scale.
const drawn = async (viewBox = '0 0 800 300', attributes = '') => {
  const context = setup();
  const remote = context.document.querySelector('.canvas__remote');
  const size = { width: 400, height: 300 };
  Object.defineProperty(remote, 'clientWidth', { get: () => size.width });
  Object.defineProperty(remote, 'clientHeight', { get: () => size.height });
  const draw = async () => {
    remote.innerHTML = `<svg ${viewBox ? `viewBox="${viewBox}"` : ''} ${attributes}></svg>`;
    const svg = remote.querySelector('svg');
    svg.getBoundingClientRect = () => ({ left: 10, top: 20, width: 800 * context.api.zoom(), height: 300 * context.api.zoom() });
    await tick();
  };
  await draw();
  const wheel = (init) => {
    const event = new context.window.WheelEvent('wheel', { bubbles: true, cancelable: true, ...init });
    remote.dispatchEvent(event);
    return event;
  };
  return { ...context, remote, size, draw, wheel };
};

test('a new drawing is fitted to the canvas, a chosen scale stays until another diagram is opened', async () => {
  const { window, document, api, press, remote, draw, size } = await drawn();
  assert.equal(api.zoom(), 0.5);
  assert.equal(remote.dataset.fit, '0.5');
  assert.equal(remote.style.getPropertyValue('--canvas-width'), '800px');
  press('[data-action="zoom-in"]');
  await draw();
  assert.equal(api.zoom(), 0.5 * ZOOM_STEP);
  assert.equal('fit' in remote.dataset, false);
  document.querySelector('.app-page--editor').dispatchEvent(new window.CustomEvent('dslkit:open'));
  await draw();
  assert.equal(remote.dataset.fit, '0.5');
  size.width = 0;
  press('[data-action="zoom-fit"]');
  assert.equal('fit' in remote.dataset, false);
});

test('on a phone and in a low window the first fit keeps the text readable, the Fit button shows the whole drawing', async () => {
  const { document, window, api, press, remote, size, draw } = await drawn();
  assert.equal(api.zoom(), 0.5);
  Object.defineProperty(window, 'innerWidth', { value: 375, configurable: true });
  // Another diagram is fitted at the readable scale, which may cut a wide one.
  document.querySelector('.app-page--editor').dispatchEvent(new window.CustomEvent('dslkit:open'));
  await draw();
  assert.equal(api.zoom(), FIT_MIN_SMALL);
  assert.equal(remote.dataset.fit, String(FIT_MIN_SMALL));
  // The button fits the whole drawing, and a resize keeps it that way.
  press('[data-action="zoom-fit"]');
  assert.equal(api.zoom(), 0.5);
  press('[data-action="zoom-fit"]');
  assert.equal(api.zoom(), 0.5);
  // A drawing that fits at a larger scale keeps it.
  size.width = 2000;
  size.height = 2000;
  press('[data-action="zoom-fit"]');
  assert.equal(api.zoom(), 2.5);
  // A wide window that is low (a phone on its side) is small as well.
  Object.defineProperty(window, 'innerWidth', { value: 844, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: 390, configurable: true });
  size.width = 400;
  size.height = 300;
  document.querySelector('.app-page--editor').dispatchEvent(new window.CustomEvent('dslkit:open'));
  await draw();
  assert.equal(api.zoom(), FIT_MIN_SMALL);
  press('[data-action="zoom-fit"]');
  assert.equal(api.zoom(), 0.5);
});

test('editing keeps the place of a fitted drawing while it fits, opening and Fit centre it', async () => {
  const { document, window, press, remote, draw } = await drawn();
  const top = () => remote.style.getPropertyValue('--canvas-top');
  const change = async (viewBox) => {
    remote.innerHTML = `<svg viewBox="${viewBox}"></svg>`;
    await tick();
  };
  assert.equal(top(), '75px');
  await change('0 0 800 400');
  assert.equal(top(), '75px');
  press('[data-action="zoom-fit"]');
  assert.equal(top(), '50px');
  await change('0 0 800 600');
  assert.equal(top(), '0px');
  document.querySelector('.app-page--editor').dispatchEvent(new window.CustomEvent('dslkit:open'));
  await draw();
  assert.equal(top(), '75px');
});

test('fitting reads width and height without a viewBox, limits the enlargement and ignores a drawing of unknown size', async () => {
  assert.equal((await drawn('', 'width="40" height="30"')).api.zoom(), FIT_MAX);
  assert.equal('fit' in (await drawn('')).remote.dataset, false);
  // A canvas without a height is not fitted either.
  const { api, size, remote } = await drawn();
  size.height = 0;
  api.actions['zoom-fit']();
  assert.equal('fit' in remote.dataset, false);
});

test('the wheel copes with a drawing without a size on the screen and with no drawing at all', async () => {
  const { api, remote, wheel } = await drawn();
  remote.querySelector('svg').getBoundingClientRect = () => ({ left: 0, top: 0, width: 0, height: 0 });
  wheel({ deltaY: -100, ctrlKey: true });
  assert.ok(api.zoom() > 0.5);
  remote.replaceChildren();
  assert.equal(wheel({ deltaY: -100, ctrlKey: true }).defaultPrevented, false);
});

test('Ctrl + wheel zooms toward the pointer and a plain wheel only scrolls', async () => {
  const { api, remote, wheel } = await drawn();
  assert.equal(wheel({ deltaY: -100 }).defaultPrevented, false);
  assert.equal(api.zoom(), 0.5);
  const event = wheel({ deltaY: -100, ctrlKey: true, clientX: 210, clientY: 95 });
  assert.equal(event.defaultPrevented, true);
  assert.ok(api.zoom() > 0.5);
  // The pointer was at the middle of the drawing (400 x 150 at scale 0.5): the canvas scrolls so that the middle stays under it.
  assert.ok(Math.abs(remote.scrollLeft - (10 + 400 * api.zoom() - 210)) < 1);
  assert.ok(Math.abs(remote.scrollTop - (20 + 150 * api.zoom() - 95)) < 1);
  const before = api.zoom();
  wheel({ deltaY: 3, deltaMode: 1, metaKey: true });
  assert.ok(api.zoom() < before);
  for (let index = 0; index < 20; index += 1) wheel({ deltaY: -1000, ctrlKey: true });
  assert.equal(api.zoom(), ZOOM_MAX);
});

test('a resized canvas is fitted again unless the user chose a scale', () => {
  let resize;
  const { document, api, press } = setup({
    prepare: (document) => {
      document.defaultView.ResizeObserver = class {
        constructor(callback) {
          resize = callback;
        }
        observe() {}
      };
    },
  });
  const remote = document.querySelector('.canvas__remote');
  Object.defineProperty(remote, 'clientWidth', { value: 400 });
  Object.defineProperty(remote, 'clientHeight', { value: 300 });
  remote.innerHTML = '<svg viewBox="0 0 800 300"></svg>';
  resize();
  assert.equal(api.zoom(), 0.5);
  press('[data-action="zoom-in"]');
  resize();
  assert.equal(api.zoom(), 0.5 * ZOOM_STEP);
});

test('zoom works without the drawing area and unknown buttons are ignored', () => {
  const { document, api, press } = setup({ prepare: (document) => document.querySelector('.canvas__remote').remove() });
  assert.equal(api.actions['zoom-in'](), ZOOM_STEP);
  const page = document.querySelector('.app-page--editor');
  page.insertAdjacentHTML('beforeend', '<button type="button" data-action="constructor" id="odd">x</button>');
  press('#odd');
  press('.code');
  assert.equal(api.zoom(), ZOOM_STEP);
});

for (const lang of ['ru', 'en']) {
  test(`the bottom panel starts folded, opens and folds again with an accessible name (${lang})`, () => {
    const { document, press } = setup({ lang });
    const page = document.querySelector('.app-page--editor');
    const button = document.querySelector('[data-action="panel"]');
    assert.equal(page.dataset.panel, 'collapsed');
    assert.equal(button.getAttribute('aria-expanded'), 'false');
    assert.equal(button.getAttribute('aria-label'), button.dataset.expand);
    press('[data-action="panel"]');
    assert.equal('panel' in page.dataset, false);
    assert.equal(button.getAttribute('aria-label'), button.dataset.collapse);
    press('[data-action="panel"]');
    assert.equal(page.dataset.panel, 'collapsed');
    for (const opener of ['[data-problems-tab="output"]', '[data-action="check"]', '.editor-banner [data-action="problems"]']) {
      press(opener);
      assert.equal('panel' in page.dataset, false, opener);
      press('[data-action="panel"]');
    }
  });
}

test('without the collapse button the panel still opens on Check', () => {
  const { api } = setup({ prepare: (document) => document.querySelector('[data-action="panel"]').remove() });
  assert.equal(api.actions.panel(), true);
});

test('the status note is optional', async () => {
  const { api } = setup({ prepare: (document) => document.querySelector('.editor-status__saved').remove() });
  assert.equal(api.actions.undo(), 'Отменять нечего.');
});

test('formatCode handles closing lines, quoted braces and blank lines', () => {
  assert.equal(formatCode('a {\n\n\n  b {\nc "}" \n} }\n\n}\n\n'), 'a {\n\n  b {\n    c "}"\n  } }\n\n}');
  assert.equal(formatCode('} else {\nx\n}'), '} else {\n  x\n}');
  assert.equal(formatCode('\n\nline'), 'line');
  assert.equal(formatCode(''), '');
});

test('clearPositions removes pos= outside of the quoted strings only', () => {
  assert.equal(clearPositions('box A "pos=1x1" pos=3x4  \nplain'), 'box A "pos=1x1"\nplain');
});

test('the Templates tab swaps the explorer for the templates and the Files tab brings the explorer back', () => {
  const { document, press } = setup();
  const sidebar = document.querySelector('.editor-sidebar');
  const tab = document.querySelector('[data-panel="templates"]');
  press('[data-panel="templates"]');
  assert.equal(sidebar.dataset.view, 'templates');
  assert.equal(tab.getAttribute('aria-pressed'), 'true');
  assert.ok(sidebar.classList.contains('editor-sidebar--open'));
  press('[data-panel="templates"]');
  assert.equal(sidebar.classList.contains('editor-sidebar--open'), false);
  press('[data-panel="templates"]');
  assert.ok(sidebar.classList.contains('editor-sidebar--open'));
  press('[data-panel="files"]');
  assert.equal(sidebar.dataset.view, 'files');
  assert.equal(tab.getAttribute('aria-pressed'), 'false');
});

test('without the explorer the Templates tab does nothing', () => {
  const { document, press } = setup({ prepare: (document) => document.querySelector('.editor-sidebar').remove() });
  press('[data-panel="templates"]');
  press('[data-panel="files"]');
  assert.equal(document.querySelector('.editor-sidebar'), null);
});

test('undo and redo are switched off where there is nothing to undo or redo', async () => {
  const { press, document, write } = setup();
  const state = (name) => document.querySelector(`[data-action="${name}"]`).getAttribute('aria-disabled');
  assert.deepEqual([state('undo'), state('redo')], ['true', 'true']);
  await write('diagram idef0 "One"');
  assert.deepEqual([state('undo'), state('redo')], ['false', 'true']);
  press('[data-action="undo"]');
  assert.deepEqual([state('undo'), state('redo')], ['true', 'false']);
});

test('a code too long for an address is copied as text, and a link opens the code in the editor', async () => {
  const copied = [];
  const t = setup({ clipboard: { writeText: async (text) => copied.push(text) } });
  await t.write(['diagram idef0 "Big"', ...Array.from({ length: 800 }, (_, index) => `box A${index} "x" {`)].join(String.fromCharCode(10)));
  await t.api.actions.share();
  assert.equal(copied[0], t.code());
  assert.equal(t.note(), 'Код скопирован в буфер обмена.');
});

test('the address of a link is read back, and a damaged or empty one is ignored', () => {
  const pack = (text) => `#s=${Buffer.from(text).toString('base64url')}`;
  assert.equal(codeFromHash(pack('diagram dfd "Привет 🙂"')), 'diagram dfd "Привет 🙂"');
  assert.equal(codeFromHash('#other'), null);
  assert.equal(codeFromHash('#s=!!!not base64!!!'), null);
  assert.equal(codeFromHash(pack('   ')), null);
  assert.equal(codeFromHash(pack('x'.repeat(100001))), null);
  assert.equal(codeFromHash('#s=//8'), null);
});

test('opening a link of the Share button puts its code into the editor', () => {
  const code = ['diagram dfd "Shared"', 'entity E'].join(String.fromCharCode(10));
  const t = setup({ url: `http://localhost/app/editor.html#s=${Buffer.from(code).toString('base64url')}` });
  assert.equal(t.code(), code);
});

test('the panels are folded by default and each project remembers how the user left them', () => {
  const storage = memory();
  const url = 'http://localhost/app/editor.html?project=p1';
  const first = setup({ storage, url });
  assert.equal(first.document.querySelector('.app-page--editor').dataset.panel, 'collapsed');
  assert.equal(first.document.querySelector('.editor-sidebar').classList.contains('editor-sidebar--open'), false);
  first.press('[data-panel="files"]');
  first.press('[data-action="panel"]');
  assert.equal(storage.get('editor_layout')['problems:p1'], true);
  assert.equal(storage.get('editor_layout')['explorer:p1'], true);
  const again = setup({ storage, url });
  assert.equal('panel' in again.document.querySelector('.app-page--editor').dataset, false);
  assert.equal(again.document.querySelector('.editor-sidebar').classList.contains('editor-sidebar--open'), true);
  assert.equal(again.document.querySelector('[data-panel="files"]').getAttribute('aria-pressed'), 'true');
  const other = setup({ storage, url: 'http://localhost/app/editor.html?project=p2' });
  assert.equal(other.document.querySelector('.app-page--editor').dataset.panel, 'collapsed');
  assert.equal(other.document.querySelector('.editor-sidebar').classList.contains('editor-sidebar--open'), false);
  storage.set('editor_layout', { sidebar: 240, split: 50 });
  assert.equal(setup({ storage }).document.querySelector('.app-page--editor').dataset.panel, 'collapsed');
});

test('the menu entries of the side panels press the button of the activity bar and close the menu', () => {
  const { document, press } = setup();
  const menu = document.querySelector('.editor-menu');
  menu.setAttribute('open', '');
  const pressed = [];
  document.querySelector('.editor-activity [data-panel="git"]').addEventListener('click', () => pressed.push('git'));
  press('[data-proxy="git"]');
  assert.deepEqual(pressed, ['git']);
  assert.equal(menu.hasAttribute('open'), false);
});

test('a menu entry without its button in the activity bar does nothing', () => {
  const { document, press } = setup({ prepare: (doc) => doc.querySelector('.editor-activity [data-panel="git"]').remove() });
  assert.doesNotThrow(() => press('[data-proxy="git"]'));
  const loose = document.createElement('button');
  loose.dataset.proxy = 'git';
  assert.ok(loose);
});

// Pointer events of a mouse or a finger: jsdom has no PointerEvent, so the fields are added to a mouse event.
const pointer = (window, target, type, { pointerId = 1, pointerType = 'mouse', ...init } = {}) => {
  const event = new window.MouseEvent(type, { bubbles: true, cancelable: true, ...init });
  Object.defineProperties(event, { pointerId: { value: pointerId }, pointerType: { value: pointerType } });
  target.dispatchEvent(event);
  return event;
};
const key = (window, target, type, init) => {
  const event = new window.KeyboardEvent(type, { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
};

test('dragging the empty canvas moves the view, a block is not taken, a click after a drag is not passed on', async () => {
  const { window, remote } = await drawn();
  const svg = remote.querySelector('svg');
  svg.innerHTML = '<g class="notation__node" data-cx="1" data-cy="1"><rect></rect></g>';
  const node = svg.querySelector('g');
  remote.scrollLeft = 100;
  remote.scrollTop = 50;
  assert.equal(pointer(window, node, 'pointerdown', { button: 0 }).defaultPrevented, false, 'a block keeps its own drag');
  assert.equal('panning' in remote.dataset, false);
  assert.equal(pointer(window, svg, 'pointerdown', { button: 2 }).defaultPrevented, false, 'only the main button');
  pointer(window, remote, 'pointermove', { clientX: 5, clientY: 5 });
  assert.equal(remote.scrollLeft, 100, 'nothing moves without a drag');
  let captured = 0;
  remote.setPointerCapture = () => {
    captured += 1;
  };
  const down = pointer(window, svg, 'pointerdown', { button: 0, clientX: 200, clientY: 200 });
  assert.equal(down.defaultPrevented, true);
  assert.equal(captured, 1);
  assert.equal('panning' in remote.dataset, true);
  pointer(window, remote, 'pointermove', { clientX: 170, clientY: 220 });
  assert.equal(remote.scrollLeft, 130);
  assert.equal(remote.scrollTop, 30);
  pointer(window, remote, 'pointerup');
  assert.equal('panning' in remote.dataset, false);
  let clicks = 0;
  window.document.addEventListener('click', () => (clicks += 1));
  remote.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(clicks, 0, 'the click that ends a drag is dropped');
  remote.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(clicks, 1, 'and only that one');
  // A press without a move keeps its click.
  pointer(window, svg, 'pointerdown', { button: 0, clientX: 10, clientY: 10 });
  pointer(window, remote, 'pointermove', { clientX: 11, clientY: 10 });
  pointer(window, remote, 'pointercancel');
  remote.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(clicks, 2);
});

test('the canvas without a drawing has no hand', async () => {
  const { window, remote } = await drawn();
  remote.innerHTML = '';
  assert.equal(pointer(window, remote, 'pointerdown', { button: 0 }).defaultPrevented, false);
});

test('with Space held the whole canvas is a hand and a block is not dragged', async () => {
  const { window, document, remote } = await drawn();
  const svg = remote.querySelector('svg');
  svg.innerHTML = '<g class="notation__node" data-cx="1" data-cy="1"><rect></rect></g>';
  const node = svg.querySelector('g');
  const area = document.querySelector('.code__input');
  assert.equal(key(window, area, 'keydown', { key: ' ' }).defaultPrevented, false, 'a space typed in the code stays a space');
  assert.equal(key(window, document.body, 'keydown', { key: ' ' }).defaultPrevented, false, 'the pointer is not over the canvas');
  assert.equal('pan' in remote.dataset, false);
  pointer(window, remote, 'pointerenter');
  assert.equal(key(window, document.body, 'keydown', { key: ' ', code: 'Space' }).defaultPrevented, true);
  assert.equal(remote.dataset.pan, 'ready');
  assert.equal(key(window, document.body, 'keydown', { key: ' ' }).defaultPrevented, false, 'a held key repeats');
  key(window, document.body, 'keydown', { key: 'a' });
  key(window, document.body, 'keyup', { key: 'a' });
  assert.equal(remote.dataset.pan, 'ready');
  remote.scrollLeft = 40;
  assert.equal(pointer(window, node, 'pointerdown', { button: 0, clientX: 50, clientY: 50 }).defaultPrevented, true);
  pointer(window, remote, 'pointermove', { clientX: 30, clientY: 50 });
  assert.equal(remote.scrollLeft, 60);
  pointer(window, remote, 'pointerup');
  assert.equal(key(window, document.body, 'keyup', { key: ' ' }).defaultPrevented, true);
  assert.equal('pan' in remote.dataset, false);
  assert.equal(key(window, document.body, 'keyup', { key: ' ' }).defaultPrevented, false);
  key(window, document.body, 'keydown', { key: ' ' });
  window.dispatchEvent(new window.Event('blur'));
  assert.equal('pan' in remote.dataset, false, 'losing the window lets go of the key');
  pointer(window, remote, 'pointerleave');
  assert.equal(key(window, document.body, 'keydown', { key: ' ' }).defaultPrevented, false);
  assert.equal(key(window, node, 'keydown', { key: ' ' }).defaultPrevented, true, 'a focused block of the canvas counts as being on it');
  key(window, node, 'keyup', { key: ' ' });
  pointer(window, remote, 'pointerenter');
  const button = document.querySelector('[data-action="zoom-in"]');
  assert.equal(key(window, button, 'keydown', { key: ' ' }).defaultPrevented, true, 'over the canvas Space is the hand, not a press of a button');
});

test('two fingers pinch the drawing toward their middle; one finger is left to the browser', async () => {
  const { window, api, remote } = await drawn();
  const svg = remote.querySelector('svg');
  const touch = (type, pointerId, clientX, clientY) => pointer(window, svg, type, { pointerType: 'touch', pointerId, clientX, clientY });
  const start = api.zoom();
  assert.equal(touch('pointerdown', 1, 100, 100).defaultPrevented, false);
  touch('pointermove', 1, 90, 100);
  assert.equal(api.zoom(), start, 'one finger does not zoom');
  touch('pointerdown', 2, 200, 100);
  touch('pointermove', 2, 300, 100);
  assert.ok(Math.abs(api.zoom() - (start * 210) / 110) < 1e-9, 'the gap between the fingers grew from 110 to 210 px');
  touch('pointermove', 2, 300, 100);
  touch('pointerup', 2, 300, 100);
  touch('pointermove', 1, 80, 100);
  const kept = api.zoom();
  touch('pointermove', 1, 10, 10);
  assert.equal(api.zoom(), kept, 'a pinch ends with the second finger');
  touch('pointercancel', 1, 0, 0);
  pointer(window, svg, 'pointerup', { pointerId: 9 });
});

test('a pinch with both fingers on one point or without a drawing changes nothing', async () => {
  const { window, api, remote } = await drawn();
  const svg = remote.querySelector('svg');
  const touch = (type, pointerId, clientX, clientY) => pointer(window, remote, type, { pointerType: 'touch', pointerId, clientX, clientY });
  const start = api.zoom();
  touch('pointerdown', 1, 100, 100);
  touch('pointerdown', 2, 100, 100);
  touch('pointermove', 2, 100, 100);
  assert.equal(api.zoom(), start);
  svg.remove();
  touch('pointermove', 2, 150, 100);
  assert.equal(api.zoom(), start);
});

test('a drawing too large to fit readably is fitted at the readable scale and the Fit button says to zoom in', async () => {
  const { api, press, remote, document } = await drawn('0 0 20000 20000');
  assert.equal(api.zoom(), 0.5);
  assert.equal(remote.dataset.fitLimited, 'true');
  press('[data-action="zoom-fit"]');
  assert.match(document.querySelector('.editor-status__saved')?.textContent ?? '', /too large|слишком велика/);
  const small = await drawn();
  small.press('[data-action="zoom-fit"]');
  assert.equal('fitLimited' in small.remote.dataset, false);
});

test('zoom keys: + and Ctrl+= zoom in, - and Ctrl+- zoom out, Ctrl+0 fits; only over or inside the canvas and never while typing', async () => {
  const { window, document, api, remote } = await drawn();
  const key = (init, target = remote) => {
    const event = new window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
  };
  assert.equal(api.zoom(), 0.5);
  assert.equal(key({ key: '=', ctrlKey: true }).defaultPrevented, true);
  assert.equal(api.zoom(), 0.5 * ZOOM_STEP);
  key({ key: '+' });
  assert.equal(api.zoom(), 0.5 * ZOOM_STEP ** 2);
  key({ key: 'x', code: 'NumpadAdd' });
  assert.equal(api.zoom(), 0.5 * ZOOM_STEP ** 3);
  key({ key: '-', ctrlKey: true });
  key({ key: '_' });
  key({ key: 'x', code: 'NumpadSubtract' });
  assert.equal(api.zoom(), 0.5);
  key({ key: '+' });
  assert.equal(key({ key: '0', ctrlKey: true }).defaultPrevented, true);
  assert.equal(api.zoom(), 0.5);
  assert.equal('zoom' in remote.dataset, false);
  key({ key: '+' });
  key({ key: 'x', code: 'Digit0', metaKey: true });
  assert.equal(api.zoom(), 0.5);
  key({ key: 'x', code: 'Numpad0', ctrlKey: true });
  // Other keys, a plain 0, Alt and keys already handled are left alone.
  assert.equal(key({ key: 'a' }).defaultPrevented, false);
  assert.equal(key({ key: '0' }).defaultPrevented, false);
  assert.equal(key({ key: '+', altKey: true }).defaultPrevented, false);
  assert.equal(api.zoom(), 0.5);
  // Typing in a field and a page outside the canvas keep their keys.
  const input = document.createElement('input');
  document.body.append(input);
  assert.equal(key({ key: '+' }, input).defaultPrevented, false);
  assert.equal(key({ key: '+' }, document.body).defaultPrevented, false);
  // The pointer over the canvas is enough.
  remote.dispatchEvent(new window.Event('pointerenter'));
  assert.equal(key({ key: '+' }, document.body).defaultPrevented, true);
  assert.equal(api.zoom(), 0.5 * ZOOM_STEP);
  remote.dispatchEvent(new window.Event('pointerleave'));
  // Without a drawing there is nothing to zoom.
  remote.innerHTML = '';
  assert.equal(key({ key: '+' }).defaultPrevented, false);
});

test('the zoom goes up to 32 times, shows its percentage, and the 100 % button, Ctrl+1 return to the natural size', async () => {
  const { window, document, api, press, remote } = await drawn();
  const value = document.querySelector('[data-zoom-value]');
  assert.equal(ZOOM_MAX, 32);
  assert.equal(value.textContent, `${Math.round(api.zoom() * 100)}%`);
  press('[data-action="zoom-in"]');
  assert.equal(value.textContent, `${Math.round(api.zoom() * 100)}%`);
  press('[data-action="zoom-reset"]');
  assert.equal(api.zoom(), 1);
  assert.equal(value.textContent, '100%');
  press('[data-action="zoom-in"]');
  key(window, remote, 'keydown', { key: '1', ctrlKey: true });
  assert.equal(api.zoom(), 1, 'Ctrl+1 is 100 %');
});

test('the hand button and the H key switch the hand on, so a block is not dragged but the view', async () => {
  const { window, document, press, remote } = await drawn();
  const svg = remote.querySelector('svg');
  svg.innerHTML = '<g class="notation__node" data-cx="1" data-cy="1"><rect></rect></g>';
  const node = svg.querySelector('g');
  const button = document.querySelector('[data-action="hand"]');
  press('[data-action="hand"]');
  assert.equal(button.getAttribute('aria-pressed'), 'true');
  assert.equal(remote.dataset.pan, 'ready');
  assert.equal(pointer(window, node, 'pointerdown', { button: 0 }).defaultPrevented, true);
  pointer(window, remote, 'pointerup');
  assert.equal(key(window, remote, 'keydown', { key: 'h' }).defaultPrevented, true);
  assert.equal(button.getAttribute('aria-pressed'), 'false');
  assert.equal('pan' in remote.dataset, false);
  assert.equal(pointer(window, node, 'pointerdown', { button: 0 }).defaultPrevented, false);
  assert.equal(key(window, remote, 'keydown', { key: 'h', ctrlKey: true }).defaultPrevented, false, 'Ctrl+H is not the hand');
});

test('a finger held still on the canvas sends a contextmenu event, as the right button does; a move or a second finger cancels it', async () => {
  const { window, remote } = await drawn();
  const svg = remote.querySelector('svg');
  const touch = (type, pointerId, clientX, clientY) => pointer(window, svg, type, { pointerType: 'touch', pointerId, clientX, clientY });
  const menus = [];
  remote.addEventListener('contextmenu', (event) => menus.push([event.clientX, event.clientY]));
  const wait = () => new Promise((done) => setTimeout(done, 560));
  touch('pointerdown', 1, 120, 80);
  touch('pointermove', 1, 123, 82);
  await wait();
  assert.deepEqual(menus, [[120, 80]]);
  let clicks = 0;
  remote.addEventListener('click', () => clicks++);
  svg.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(clicks, 0, 'the click after the long press is not passed on');
  touch('pointerup', 1, 120, 80);
  touch('pointerdown', 1, 120, 80);
  touch('pointermove', 1, 200, 80);
  await wait();
  touch('pointerup', 1, 200, 80);
  touch('pointerdown', 1, 120, 80);
  touch('pointerdown', 2, 220, 80);
  await wait();
  touch('pointerup', 2, 220, 80);
  touch('pointerup', 1, 120, 80);
  touch('pointerdown', 1, 10, 10);
  touch('pointerup', 1, 10, 10);
  await wait();
  assert.equal(menus.length, 1, 'a move, a second finger and a short tap send nothing');
});

test('a burst of typing in the code field is one step of the history, a pause or another source starts a new step', async () => {
  let now = 1000;
  const clock = mock.method(Date, 'now', () => now);
  try {
    const { window, document, api, write } = setup();
    const field = document.querySelector('.code__input');
    const type = async (target, text) => {
      target.dispatchEvent(new window.Event('input', { bubbles: true }));
      await write(text);
    };
    await write('diagram idef0 "A"');
    assert.equal(api.states().length, 2);
    await type(field, 'diagram idef0 "AB"');
    assert.equal(api.states().length, 3, 'the first letter of a burst is a step');
    now += 100;
    await type(field, 'diagram idef0 "ABC"');
    assert.equal(api.states().length, 3, 'a quick letter joins the step');
    now += 5000;
    await type(field, 'diagram idef0 "ABCD"');
    assert.equal(api.states().length, 4, 'a letter after a pause is a new step');
    now += 100;
    await type(document, 'diagram idef0 "ABCDE"');
    assert.equal(api.states().length, 5, 'an input that is not in the code field is never merged');
  } finally {
    clock.mock.restore();
  }
});
