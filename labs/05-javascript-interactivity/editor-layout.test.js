import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { bindSplitter, createLayoutStore, initEditorLayout, LAYOUT_KEY } from '../../site/js/components/editor-layout.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const pages = { ru: readFileSync('site/app/editor.html', 'utf8'), en: readFileSync('site/en/app/editor.html', 'utf8') };
const memory = () => createStorage(createMemoryBackend());

const setup = ({ lang = 'ru', storage = memory(), sizes = {} } = {}) => {
  const { window } = new JSDOM(pages[lang], { url: 'http://localhost/' });
  const { document } = window;
  const page = document.querySelector('.app-page--editor');
  const sidebar = document.querySelector('.editor-sidebar');
  const problems = document.querySelector('.problems');
  Object.defineProperty(page, 'clientWidth', { value: sizes.width ?? 1000, configurable: true });
  Object.defineProperty(page, 'clientHeight', { value: sizes.height ?? 800, configurable: true });
  // The screen follows what the page wrote, like a real layout; without it the stylesheet default is used.
  const written = (name, fallback) => {
    const value = Number.parseFloat(page.style.getPropertyValue(name));
    return Number.isNaN(value) ? fallback : value;
  };
  sidebar.getBoundingClientRect = () => ({ left: 56, width: written('--sidebar-width', sizes.sidebar ?? 224) });
  problems.getBoundingClientRect = () => ({ bottom: 760, height: written('--problems-height', sizes.problems ?? 144) });
  const api = initEditorLayout({ root: document, storage });
  const [bySidebar, byProblems] = api.separators;
  // jsdom has a native setPointerCapture that rejects the ids of synthetic events; these tests start without capture.
  bySidebar.setPointerCapture = undefined;
  byProblems.setPointerCapture = undefined;
  const fire = (target, type, init = {}) => {
    const event = new window.MouseEvent(type, { bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
  };
  const press = (target, key, init = {}) => {
    const event = new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  };
  return { window, document, page, sidebar, problems, api, bySidebar, byProblems, storage, fire, press };
};

test('the layout store keeps one object, ignores damaged data and keeps unknown fields', () => {
  const storage = memory();
  const store = createLayoutStore(storage);
  assert.equal(store.number('sidebar'), null);
  assert.equal(store.flag('collapsed'), false);
  storage.set(LAYOUT_KEY, { sidebar: '200', problems: Number.NaN, collapsed: 'yes', future: { a: 1 } });
  assert.equal(store.number('sidebar'), null);
  assert.equal(store.number('problems'), null);
  assert.equal(store.flag('collapsed'), false);
  store.set('sidebar', 240);
  store.set('collapsed', true);
  assert.deepEqual(storage.get(LAYOUT_KEY), { sidebar: 240, problems: null, collapsed: true, future: { a: 1 } });
  store.set('collapsed', false);
  store.set('sidebar', null);
  assert.equal(store.flag('collapsed'), false);
  assert.equal(store.number('sidebar'), null);
  storage.set(LAYOUT_KEY, [1, 2]);
  assert.equal(store.number('sidebar'), null);
  store.set('sidebar', 180);
  assert.deepEqual(storage.get(LAYOUT_KEY), { sidebar: 180 });
});

test('a page without the explorer, the panel or a storage gets no splitters', () => {
  const empty = new JSDOM('<!doctype html><html><body></body></html>').window.document;
  assert.equal(initEditorLayout({ root: empty, storage: memory() }), null);
  const { document } = new JSDOM(pages.ru).window;
  assert.equal(initEditorLayout({ root: document }), null);
  assert.equal(document.querySelector('.editor-splitter--sidebar'), null);
});

for (const [lang, names] of Object.entries({
  ru: ['Ширина проводника файлов', 'Высота нижней панели'],
  en: ['Width of the file explorer', 'Height of the bottom panel'],
})) {
  test(`both separators have a role, a name and values for assistive technology (${lang})`, () => {
    const { bySidebar, byProblems, sidebar, problems, document } = setup({ lang });
    assert.equal(bySidebar.previousElementSibling, sidebar);
    assert.equal(byProblems.previousElementSibling, problems);
    for (const [element, name, orientation] of [
      [bySidebar, names[0], 'vertical'],
      [byProblems, names[1], 'horizontal'],
    ]) {
      assert.equal(element.getAttribute('role'), 'separator');
      assert.equal(element.getAttribute('aria-label'), name);
      assert.equal(element.getAttribute('aria-orientation'), orientation);
      assert.equal(element.tabIndex, 0);
    }
    assert.equal(bySidebar.getAttribute('aria-valuemin'), '160');
    assert.equal(bySidebar.getAttribute('aria-valuemax'), '400');
    assert.equal(bySidebar.getAttribute('aria-valuenow'), '224');
    assert.equal(byProblems.getAttribute('aria-valuemin'), '96');
    assert.equal(byProblems.getAttribute('aria-valuemax'), '480');
    assert.equal(byProblems.getAttribute('aria-valuenow'), '144');
    assert.equal(bySidebar.getAttribute('aria-controls'), 'editor-sidebar');
    assert.ok(document.getElementById('editor-sidebar'), 'aria-controls points at an existing element');
    assert.equal(byProblems.getAttribute('aria-controls'), 'problems-panel');
  });
}

test('the explorer follows the pointer between its limits and the size is saved when the pointer is released', () => {
  const { bySidebar, page, storage, fire } = setup();
  fire(bySidebar, 'pointermove', { clientX: 500 });
  assert.equal(page.style.getPropertyValue('--sidebar-width'), '', 'nothing moves without a drag');
  assert.equal(fire(bySidebar, 'pointerdown', { button: 0 }).defaultPrevented, true);
  fire(bySidebar, 'pointermove', { clientX: 300 });
  assert.equal(page.style.getPropertyValue('--sidebar-width'), '244px');
  assert.equal(bySidebar.getAttribute('aria-valuenow'), '244');
  assert.equal(storage.get(LAYOUT_KEY), null, 'a move alone saves nothing');
  fire(bySidebar, 'pointermove', { clientX: 9000 });
  assert.equal(bySidebar.getAttribute('aria-valuenow'), '400');
  fire(bySidebar, 'pointermove', { clientX: 0 });
  assert.equal(bySidebar.getAttribute('aria-valuenow'), '160');
  fire(bySidebar, 'pointerup');
  assert.equal(storage.get(LAYOUT_KEY).sidebar, 160);
  fire(bySidebar, 'pointermove', { clientX: 400 });
  assert.equal(bySidebar.getAttribute('aria-valuenow'), '160', 'released');
  fire(bySidebar, 'pointerup');
});

test('a second button and a cancelled drag are handled; pointer capture is used when there is one', () => {
  const { bySidebar, byProblems, storage, fire } = setup();
  assert.equal(fire(bySidebar, 'pointerdown', { button: 2 }).defaultPrevented, false);
  fire(bySidebar, 'pointermove', { clientX: 300 });
  assert.equal(bySidebar.getAttribute('aria-valuenow'), '224');
  let captured = 0;
  byProblems.setPointerCapture = () => {
    captured += 1;
  };
  fire(byProblems, 'pointerdown');
  fire(byProblems, 'pointermove', { clientY: 600 });
  assert.equal(captured, 1);
  assert.equal(byProblems.getAttribute('aria-valuenow'), '160');
  fire(byProblems, 'pointercancel');
  assert.equal(storage.get(LAYOUT_KEY).problems, 160);
});

test('the bottom panel grows upwards and is kept at most 60 per cent of the page', () => {
  const { byProblems, page, fire } = setup();
  fire(byProblems, 'pointerdown');
  fire(byProblems, 'pointermove', { clientY: 560 });
  assert.equal(page.style.getPropertyValue('--problems-height'), '200px');
  fire(byProblems, 'pointermove', { clientY: 0 });
  assert.equal(byProblems.getAttribute('aria-valuenow'), '480');
  fire(byProblems, 'pointermove', { clientY: 5000 });
  assert.equal(byProblems.getAttribute('aria-valuenow'), '96');
});

test('arrow keys, Shift, End, PageUp, PageDown and Home work and are saved', () => {
  const { bySidebar, byProblems, page, storage, press } = setup();
  assert.equal(press(bySidebar, 'ArrowRight'), true);
  assert.equal(bySidebar.getAttribute('aria-valuenow'), '240');
  press(bySidebar, 'ArrowLeft');
  press(bySidebar, 'ArrowLeft', { shiftKey: true });
  assert.equal(bySidebar.getAttribute('aria-valuenow'), '160');
  assert.equal(storage.get(LAYOUT_KEY).sidebar, 160);
  press(bySidebar, 'End');
  assert.equal(bySidebar.getAttribute('aria-valuenow'), '400');
  press(bySidebar, 'PageDown');
  assert.equal(bySidebar.getAttribute('aria-valuenow'), '160');
  press(bySidebar, 'PageUp');
  assert.equal(bySidebar.getAttribute('aria-valuenow'), '400');
  assert.equal(press(bySidebar, 'Home'), true);
  assert.equal(page.style.getPropertyValue('--sidebar-width'), '');
  assert.equal(bySidebar.getAttribute('aria-valuenow'), '224', 'the size of the stylesheet is read back');
  assert.equal('sidebar' in storage.get(LAYOUT_KEY), false);
  assert.equal(press(bySidebar, 'x'), false);
  press(byProblems, 'ArrowUp');
  assert.equal(byProblems.getAttribute('aria-valuenow'), '160');
  press(byProblems, 'ArrowDown');
  press(byProblems, 'ArrowDown');
  assert.equal(byProblems.getAttribute('aria-valuenow'), '128');
});

test('a double click resets', () => {
  const { bySidebar, page, press, fire } = setup();
  press(bySidebar, 'End');
  assert.notEqual(page.style.getPropertyValue('--sidebar-width'), '');
  fire(bySidebar, 'dblclick');
  assert.equal(page.style.getPropertyValue('--sidebar-width'), '');
});

test('saved sizes are applied on the next visit, kept in the limits, and damaged ones are ignored', () => {
  const storage = memory();
  storage.set(LAYOUT_KEY, { sidebar: 300, problems: 5000, split: 40, unknown: true });
  const { page, bySidebar, byProblems } = setup({ storage });
  assert.equal(page.style.getPropertyValue('--sidebar-width'), '300px');
  assert.equal(byProblems.getAttribute('aria-valuenow'), '480');
  assert.equal(bySidebar.getAttribute('aria-valuenow'), '300');
  const damaged = memory();
  damaged.set(LAYOUT_KEY, { sidebar: 'wide', problems: null });
  assert.equal(setup({ storage: damaged }).page.style.getPropertyValue('--sidebar-width'), '');
  const old = memory();
  old.set(LAYOUT_KEY, { split: 45 });
  assert.equal(setup({ storage: old }).bySidebar.getAttribute('aria-valuenow'), '224', 'a layout of an older version loads');
});

test('a smaller window pulls a chosen size back and leaves the default to the stylesheet', () => {
  const storage = memory();
  storage.set(LAYOUT_KEY, { sidebar: 400 });
  const context = setup({ storage });
  Object.defineProperty(context.page, 'clientWidth', { value: 600, configurable: true });
  context.sidebar.getBoundingClientRect = () => ({ left: 56, width: 180 });
  context.problems.getBoundingClientRect = () => ({ bottom: 760, height: 150 });
  context.window.dispatchEvent(new context.window.Event('resize'));
  assert.equal(context.bySidebar.getAttribute('aria-valuenow'), '240');
  assert.equal(context.page.style.getPropertyValue('--sidebar-width'), '240px');
  assert.equal(context.byProblems.getAttribute('aria-valuenow'), '150', 'the default follows the stylesheet');
});

test('the room falls back when the page has no size and the limits never cross', () => {
  const { bySidebar, byProblems } = setup({ sizes: { width: 0, height: 0 } });
  assert.equal(bySidebar.getAttribute('aria-valuemax'), '480');
  assert.equal(byProblems.getAttribute('aria-valuemax'), '720');
  const small = setup({ sizes: { width: 100, height: 100 } });
  assert.equal(small.bySidebar.getAttribute('aria-valuemax'), '160');
  assert.equal(small.byProblems.getAttribute('aria-valuemax'), '96');
});

test('bindSplitter exposes its state', () => {
  const element = new JSDOM('<div></div>').window.document.querySelector('div');
  let applied = 0;
  const splitter = bindSplitter({
    element,
    keys: {},
    limits: () => [10, 20],
    apply: (value) => {
      applied = value;
    },
    restore: () => 15,
    pointer: () => 0,
    save: () => {},
  });
  assert.equal(splitter.set(99), 20);
  assert.equal(applied, 20);
  assert.equal(splitter.dragging(), false);
  assert.equal(splitter.reset(), 15);
  assert.equal(splitter.value(), 15);
});

test('a key step starts from the size on the screen, not from a number that went stale', () => {
  const { problems, byProblems, press, window } = setup();
  assert.equal(byProblems.getAttribute('aria-valuenow'), '144');
  // The stylesheet changed the panel behind the splitter (for instance it was folded and opened again).
  problems.getBoundingClientRect = () => ({ bottom: 760, height: 112 });
  byProblems.dispatchEvent(new window.FocusEvent('focus'));
  assert.equal(byProblems.getAttribute('aria-valuenow'), '112', 'focus shows the real size');
  problems.getBoundingClientRect = () => ({ bottom: 760, height: 120 });
  press(byProblems, 'ArrowUp');
  assert.equal(byProblems.getAttribute('aria-valuenow'), '136', 'one step is 16 px from the real size');
});

test('bindSplitter without measure steps from its own value', () => {
  const element = new JSDOM('<div></div>').window.document.querySelector('div');
  const splitter = bindSplitter({
    element,
    keys: { ArrowUp: 1 },
    limits: () => [0, 100],
    apply: () => {},
    restore: () => 20,
    pointer: () => 0,
    save: () => {},
  });
  splitter.sync();
  element.dispatchEvent(new element.ownerDocument.defaultView.FocusEvent('focus'));
  element.dispatchEvent(new element.ownerDocument.defaultView.KeyboardEvent('keydown', { key: 'ArrowUp' }));
  assert.equal(splitter.value(), 36);
});
