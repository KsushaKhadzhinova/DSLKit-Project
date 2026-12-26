import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { initBoard, SYNC_DELAY_MS } from '../../site/js/components/board.js';
import { createAccountStore } from '../../site/js/storage/accounts.js';
import { createProjectStore, DAILY_LIMIT } from '../../site/js/storage/projects.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const html = readFileSync('site/app/board.html', 'utf8');
const memory = () => createStorage(createMemoryBackend());
const boardSource = (items = []) => JSON.stringify({ v: 1, view: { x: 0, y: 0, k: 1 }, grid: { on: true, size: 24 }, items });
const STICKY = { id: 'i1', type: 'sticky', x: 100, y: 100, w: 180, h: 180, rot: 0, z: 1, text: 'One', style: {} };

const open = ({ query = '', storage = memory(), server, answers = [], box = null, markup = html, clock = { at: 1_000_000 }, navigate } = {}) => {
  const window = new JSDOM(markup, { url: `http://localhost/app/board.html${query}` }).window;
  const { document } = window;
  const svg = document.querySelector('.board__canvas');
  // jsdom refuses to capture a pointer it has not seen.
  svg.setPointerCapture = undefined;
  if (box) svg.getBoundingClientRect = () => ({ left: 0, top: 0, ...box });
  const timers = [];
  const asked = [];
  const api = initBoard({
    root: document,
    storage,
    navigate,
    now: () => clock.at,
    setTimer: (fn, ms) => timers.push({ fn, ms }),
    clearTimer: () => {},
    dialogs: {
      choose: async (text, options) => {
        asked.push({ text, options });
        return answers.shift();
      },
    },
    ...(server ? { server: () => server } : {}),
  });
  const fire = (target, type, init = {}) => {
    const Event = type.startsWith('key') ? window.KeyboardEvent : type === 'wheel' ? window.WheelEvent : window.MouseEvent;
    const event = new Event(type, { bubbles: true, cancelable: true, ...init });
    if ('pointerId' in init || type.startsWith('pointer')) Object.defineProperty(event, 'pointerId', { value: init.pointerId ?? 1 });
    target.dispatchEvent(event);
    return event;
  };
  const tap = (target, x, y, extra = {}) => {
    fire(target, 'pointerdown', { clientX: x, clientY: y, ...extra });
    fire(target, 'pointerup', { clientX: x, clientY: y, ...extra });
  };
  const drag = (target, from, to, extra = {}) => {
    fire(target, 'pointerdown', { clientX: from[0], clientY: from[1], ...extra });
    fire(svg, 'pointermove', { clientX: to[0], clientY: to[1], ...extra });
    fire(svg, 'pointerup', { clientX: to[0], clientY: to[1], ...extra });
  };
  const tool = (name, detail = 1) => fire(document.querySelector(`[data-tool="${name}"]`), 'click', { detail });
  const key = (key, extra = {}, target = document.body) => fire(target, 'keydown', { key, ...extra });
  const item = (id = 'i1') => document.querySelector(`[data-id="${id}"]`);
  const field = () => document.querySelector('.board__editor');
  const projects = () => createProjectStore({ storage }).list();
  const scene = () => JSON.parse(projects()[0].source);
  const status = () => document.querySelector('[data-board-status]').textContent;
  return { window, document, svg, api, storage, timers, asked, fire, tap, drag, tool, key, item, field, projects, scene, status, clock };
};

const stored = (items = [STICKY], extra = {}) => {
  const storage = memory();
  const project = createProjectStore({ storage }).save({ title: 'Plan', notation: 'board', kind: 'board', source: boardSource(items), ...extra });
  return { storage, query: `?p=${project.id}`, project };
};

test('a page without a canvas of a board is left alone', () => {
  const { document } = new JSDOM('<!doctype html><body></body>').window;
  assert.equal(initBoard({ root: document, storage: memory() }), null);
});

test('a new board is not stored until something is put on it', () => {
  const page = open();
  page.fire(page.document.querySelector('[data-board-title]'), 'change');
  assert.equal(page.projects().length, 0);
  page.tool('sticky');
  assert.equal(page.document.querySelector('.app-page--board').dataset.tool, 'sticky');
  page.tap(page.svg, 300, 200);
  assert.equal(page.projects()[0].kind, 'board');
  assert.equal(page.projects()[0].notation, 'board');
  assert.deepEqual(page.scene().items[0], { ...STICKY, x: 210, y: 110, text: '' });
  assert.match(page.window.location.search, /^\?p=/);
  assert.match(page.document.querySelector('a[hreflang]').href, /en\/app\/board\.html\?p=/);
  assert.equal(page.api.tool(), 'select');
  // the sticky note opens its text at once; Ctrl+Enter writes it
  page.field().value = 'Hello';
  page.key('a', {}, page.field());
  page.key('Enter', { ctrlKey: true }, page.field());
  assert.equal(page.field(), null);
  assert.equal(page.scene().items[0].text, 'Hello');
  assert.equal(page.item().getAttribute('aria-label'), 'Стикер: Hello');
  assert.equal(page.status(), 'Сохранено');
});

test('shapes get the focus, texts open an editor that Escape and blur close', () => {
  const page = open();
  ['rect', 'ellipse', 'diamond'].forEach((name, index) => {
    page.tool(name);
    page.tap(page.svg, 100 + index, 100);
    assert.equal(page.field(), null);
    assert.equal(page.document.activeElement, page.item(`i${index + 1}`));
  });
  page.tool('text');
  page.tap(page.svg, 500, 500);
  page.key('Escape', {}, page.field());
  assert.equal(page.document.activeElement, page.item('i4'));
  page.key('Enter', {}, page.item('i4'));
  page.field().value = 'Note';
  page.field().dispatchEvent(new page.window.FocusEvent('blur'));
  assert.equal(page.scene().items[3].text, 'Note');
  // a second editor closes the first one
  page.key('Enter', {}, page.item('i1'));
  page.key('Enter', {}, page.item('i2'));
  assert.equal(page.document.querySelectorAll('.board__editor').length, 1);
});

test('a tool pressed with the keyboard puts the item in the middle of the screen', () => {
  const page = open({ box: { width: 800, height: 600 } });
  page.tool('rect', 0);
  assert.deepEqual([page.scene().items[0].x, page.scene().items[0].y], [300, 240]);
  page.tool('hand', 0);
  assert.equal(page.api.tool(), 'hand');
  // a creation tool chosen with a hotkey works with Enter on the canvas
  page.key('o', { code: 'KeyO' });
  page.key('Enter', {}, page.svg);
  assert.equal(page.scene().items[1].type, 'ellipse');
  page.key('Enter', {}, page.svg);
  assert.equal(page.scene().items.length, 2);
});

test('hotkeys choose tools, Escape returns to the selection', () => {
  const page = open();
  page.key('ы', { code: 'KeyS' });
  assert.equal(page.api.tool(), 'sticky');
  page.key('d');
  assert.equal(page.api.tool(), 'diamond');
  page.key('Escape');
  assert.equal(page.api.tool(), 'select');
  page.key('h', { ctrlKey: true });
  page.key('h', {}, page.document.querySelector('[data-board-title]'));
  page.key('q');
  page.key(undefined);
  assert.equal(page.api.tool(), 'select');
});

test('an item is dragged in board coordinates and saved once', () => {
  const { storage, query } = stored();
  const page = open({ storage, query });
  assert.equal(page.document.querySelector('[data-board-title]').value, 'Plan');
  page.drag(page.item(), [150, 150], [151, 151]);
  assert.equal(page.projects()[0].rev, 1);
  page.clock.at += 1000;
  page.drag(page.item(), [150, 150], [250, 130]);
  assert.deepEqual([page.scene().items[0].x, page.scene().items[0].y], [200, 80]);
  assert.equal(page.projects()[0].rev, 2);
  assert.equal(page.item().getAttribute('aria-pressed'), 'true');
  // a click on the empty space takes the selection away
  page.tap(page.svg, 5, 5);
  assert.equal(page.item().getAttribute('aria-pressed'), 'false');
});

test('two taps on one item edit its text', () => {
  const { storage, query } = stored([STICKY, { ...STICKY, id: 'i2', z: 2 }]);
  const page = open({ storage, query });
  page.tap(page.item('i1'), 1, 1);
  page.clock.at += 1000;
  page.tap(page.item('i1'), 1, 1);
  assert.equal(page.field(), null);
  page.tap(page.item('i2'), 1, 1);
  assert.equal(page.field(), null);
  page.tap(page.item('i2'), 1, 1);
  assert.equal(page.field().value, 'One');
  // an editor follows the view
  page.fire(page.svg, 'wheel', { deltaX: 10, deltaY: 20 });
  assert.equal(page.field().style.left, '90px');
});

test('arrows move the focused item, on the empty canvas they move the view', () => {
  const { storage, query } = stored();
  const page = open({ storage, query });
  page.item().focus();
  page.key('ArrowRight', {}, page.item());
  page.key('ArrowDown', { shiftKey: true }, page.item());
  assert.deepEqual([page.scene().items[0].x, page.scene().items[0].y], [110, 101]);
  page.key('ArrowLeft', {}, page.svg);
  assert.equal(page.api.scene().view.x, 40);
  page.key('ArrowUp');
  assert.equal(page.api.scene().view.y, 0);
});

test('the hand, the middle button and Space move the view instead of the items', () => {
  const { storage, query } = stored();
  const page = open({ storage, query });
  page.drag(page.item(), [0, 0], [10, 0], { button: 1 });
  page.tool('hand');
  page.drag(page.item(), [0, 0], [10, 0]);
  page.tool('select');
  page.key(' ', { code: 'Space' });
  assert.equal(page.document.querySelector('.app-page--board').dataset.panning, 'ready');
  page.drag(page.item(), [0, 0], [10, 0]);
  page.fire(page.document.body, 'keyup', { code: 'Space' });
  assert.equal(page.document.querySelector('.app-page--board').dataset.panning, undefined);
  assert.equal(page.api.scene().view.x, 30);
  assert.equal(page.api.scene().items[0].x, 100);
  // Space on a button presses the button; a blur lets the hand go
  const event = page.key(' ', { code: 'Space' }, page.document.querySelector('[data-zoom-in]'));
  assert.equal(event.defaultPrevented, false);
  page.key(' ', { code: 'Space' });
  page.window.dispatchEvent(new page.window.Event('blur'));
  assert.equal(page.document.querySelector('.app-page--board').dataset.panning, undefined);
  // the right button does nothing
  page.drag(page.svg, [0, 0], [50, 0], { button: 2 });
  assert.equal(page.api.scene().view.x, 30);
});

test('the wheel scrolls, with Ctrl it zooms; the buttons zoom and fit', () => {
  const { storage, query } = stored();
  const page = open({ storage, query, box: { width: 800, height: 600 } });
  const level = () => page.document.querySelector('[data-zoom-level]').textContent;
  page.fire(page.svg, 'wheel', { deltaX: 5, deltaY: 5 });
  assert.deepEqual([page.api.scene().view.x, page.api.scene().view.y], [-5, -5]);
  page.fire(page.svg, 'wheel', { deltaY: -100, ctrlKey: true });
  assert.equal(level(), '122%');
  page.fire(page.svg, 'wheel', { deltaY: 100, metaKey: true });
  assert.equal(level(), '100%');
  page.fire(page.document.querySelector('[data-zoom-in]'), 'click');
  assert.equal(level(), '125%');
  page.fire(page.document.querySelector('[data-zoom-out]'), 'click');
  assert.equal(level(), '100%');
  page.fire(page.document.querySelector('[data-zoom-fit]'), 'click');
  assert.deepEqual(page.api.scene().view, { x: 210, y: 110, k: 1 });
  page.api.scene().items.length = 0;
  page.api.fit();
  assert.deepEqual(page.api.scene().view, { x: 0, y: 0, k: 1 });
});

test('two fingers pinch and pan', () => {
  const page = open();
  const touch = (type, pointerId, clientX, clientY) => page.fire(page.svg, type, { pointerId, clientX, clientY });
  touch('pointermove', 9, 0, 0);
  touch('pointerup', 9, 0, 0);
  touch('pointerdown', 1, 0, 0);
  touch('pointerdown', 2, 100, 0);
  touch('pointermove', 2, 200, 0);
  assert.equal(page.api.scene().view.k, 2);
  touch('pointerup', 2, 200, 0);
  touch('pointermove', 1, 50, 0);
  assert.equal(page.api.scene().view.k, 2);
  touch('pointercancel', 1, 50, 0);
  touch('pointerdown', 1, 0, 0);
  touch('pointerdown', 2, 0, 0);
  touch('pointerup', 1, 0, 0);
  touch('pointerup', 2, 0, 0);
});

test('a focused item becomes the selected one', () => {
  const { storage, query } = stored();
  const page = open({ storage, query });
  page.fire(page.item(), 'focusin');
  assert.equal(page.item().getAttribute('aria-pressed'), 'true');
  page.fire(page.svg, 'focusin');
  assert.equal(page.item().getAttribute('aria-pressed'), 'true');
});

test('a board that cannot be read is shown read only and never overwritten', () => {
  const storage = memory();
  const project = createProjectStore({ storage }).save({ title: 'Old', notation: 'board', kind: 'board', source: '{"v":9}' });
  const page = open({ storage, query: `?p=${project.id}` });
  assert.match(page.status(), /только для просмотра/);
  assert.equal(page.api.tool(), 'hand');
  assert.equal(page.document.querySelector('[data-tool="sticky"]').disabled, true);
  page.key('s', { code: 'KeyS' });
  page.tool('sticky', 0);
  page.fire(page.document.querySelector('[data-board-title]'), 'change');
  assert.equal(page.api.tool(), 'hand');
  assert.equal(page.projects()[0].source, '{"v":9}');
});

test('a diagram opens in the text editor, a missing board is named', () => {
  const storage = memory();
  const diagram = createProjectStore({ storage }).save({ title: 'D', notation: 'erd', source: 'diagram erd "D"' });
  const went = [];
  open({ storage, query: `?p=${diagram.id}`, navigate: (url) => went.push(url) });
  assert.deepEqual(went, [`editor.html?p=${diagram.id}`]);
  assert.match(open({ query: '?p=nothing' }).status(), /не найдена/);
});

test('the limits of the store are told to the user', () => {
  const storage = memory();
  const store = createProjectStore({ storage });
  for (let index = 0; index < DAILY_LIMIT; index += 1) store.save({ title: `${index}`, notation: 'erd', source: '' });
  const page = open({ storage, clock: { at: Date.now() } });
  page.tool('rect', 0);
  assert.match(page.status(), /20 новых/);
});

test('a browser that refuses to write, a full store and a board in the trash are told', () => {
  const broken = memory();
  const refusing = open({ storage: { ...broken, set: () => false } });
  refusing.tool('rect', 0);
  assert.match(refusing.status(), /переполнено/);

  const full = memory();
  full.set(
    'projects',
    Array.from({ length: 200 }, (_, index) => ({ id: `q${index}`, title: '', notation: 'erd', source: '', updated: 1, created: 1 })),
  );
  const crowded = open({ storage: full, clock: { at: Date.now() } });
  crowded.tool('rect', 0);
  assert.match(crowded.status(), /200 проектов/);

  const { storage, query, project } = stored();
  const gone = open({ storage, query });
  createProjectStore({ storage }).trash(project.id);
  gone.key('ArrowRight', {}, gone.item());
  assert.match(gone.status(), /в корзине/);
});

test('a board over the size limit is not written, too many items are refused', () => {
  const items = Array.from({ length: 5000 }, (_, index) => ({ ...STICKY, id: `n${index}`, text: '' }));
  const { storage, query } = stored(items);
  const page = open({ storage, query });
  page.tool('rect', 0);
  assert.match(page.status(), /слишком много/);
  const big = stored([{ id: 'x', type: 'arrow', data: 'a'.repeat(2_000_000) }]);
  const heavy = open(big);
  heavy.tool('rect', 0);
  assert.match(heavy.status(), /больше 2 000 000/);
});

test('a board changed elsewhere asks what stays', async () => {
  for (const answer of ['mine', 'theirs', undefined]) {
    const { storage, query, project } = stored();
    const page = open({ storage, query, answers: [answer] });
    createProjectStore({ storage }).save({ id: project.id, title: 'Other', notation: 'board', source: boardSource() });
    page.key('ArrowRight', {}, page.item());
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(page.asked.length, 1);
    assert.equal(page.projects()[0].title, answer === 'mine' ? 'Plan' : 'Other');
    assert.equal(page.projects()[0].kind, 'board');
    assert.equal(page.item() === null, answer === 'theirs');
  }
});

const fakeServer = ({ results = [], pulled } = {}) => {
  const calls = [];
  const note =
    (name) =>
    (...args) =>
      calls.push([name, ...args]);
  return {
    calls,
    ready: async () => pulled?.(),
    announce: note('announce'),
    sync: {
      changed: note('changed'),
      flush: async () => results.shift() ?? { ok: true, conflicts: [] },
      rebase: note('rebase'),
      accept: note('accept'),
      revive: note('revive'),
      release: note('release'),
    },
  };
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test('every change goes to the server a moment later, at the latest when the page is left', async () => {
  const server = fakeServer();
  const page = open({ server });
  page.window.dispatchEvent(new page.window.Event('pagehide'));
  page.tool('rect', 0);
  assert.equal(server.calls[0][0], 'changed');
  assert.equal(page.timers[0].ms, SYNC_DELAY_MS);
  await page.timers[0].fn();
  page.key('ArrowRight', {}, page.item());
  page.window.dispatchEvent(new page.window.Event('pagehide'));
  page.window.dispatchEvent(new page.window.Event('online'));
  await settle();
  assert.equal(server.calls.filter(([name]) => name === 'announce').length, 3);
});

test('a conflict or a deletion told by the server is put to the user', async () => {
  for (const [answer, gone, called] of [
    ['mine', false, 'rebase'],
    ['theirs', false, 'accept'],
    ['revive', true, 'revive'],
    ['leave', true, 'release'],
    [undefined, true, 'announce'],
  ]) {
    const { storage, query, project } = stored();
    const conflict = gone ? { id: project.id, gone: 'trashed' } : { id: project.id, remote: { ...project, title: 'Remote' }, remoteRev: 7 };
    const server = fakeServer({ results: [{ ok: true, conflicts: [conflict] }] });
    const page = open({ storage, query, server, answers: [answer] });
    page.window.dispatchEvent(new page.window.Event('online'));
    await settle();
    assert.equal(page.asked.length, 1, String(answer));
    assert.ok(
      server.calls.some(([name]) => name === called),
      String(answer),
    );
  }
});

test('a board of the account arrives with the first pull', async () => {
  const storage = memory();
  const late = open({
    storage,
    query: '?p=far',
    server: fakeServer({
      pulled: () => createProjectStore({ storage }).adopt({ id: 'far', title: 'Far', notation: 'board', kind: 'board', source: '', updated: 1 }),
    }),
  });
  assert.equal(late.status(), '');
  await late.api.ready;
  assert.equal(late.api.project().title, 'Far');
  const lost = open({ query: '?p=far', server: fakeServer() });
  await lost.api.ready;
  assert.match(lost.status(), /не найдена/);
});

test('a page without the optional parts still works', () => {
  const bare =
    '<!doctype html><html lang="en"><body><main class="app-page--board"><svg class="board__canvas"><g data-board-camera></g></svg></main></body></html>';
  const page = open({ markup: bare });
  page.api.setTool('rect');
  page.tap(page.svg, 1, 1);
  assert.equal(page.projects().length, 1);
});

test('without a clock and a navigation of its own the page uses the ones of the browser', () => {
  const { storage } = stored();
  const diagram = createProjectStore({ storage }).save({ title: 'D', notation: 'graph', source: 'diagram graph "D"' });
  const { document } = new JSDOM(html, { url: `http://localhost/app/board.html?p=${diagram.id}` }).window;
  assert.equal(initBoard({ root: document, storage }).project(), null);
  const fresh = new JSDOM(html, { url: 'http://localhost/app/board.html' }).window.document;
  const own = createStorage(createMemoryBackend());
  initBoard({ root: fresh, storage: own });
  fresh.querySelector('[data-tool="rect"]').click();
  assert.ok(createProjectStore({ storage: own }).list()[0].updated > 0);
});

test('the board of a signed in user is stored for that user', async () => {
  const storage = memory();
  const { user } = await createAccountStore({ storage }).register({ name: 'Ann', email: 'ann@example.com', password: 'correct horse' });
  const page = open({ storage });
  page.tool('rect');
  page.tap(page.svg, 10, 10);
  assert.equal(createProjectStore({ storage, owner: user.id }).list().length, 1);
});

test('a board without a revision is saved, and the pointer is captured where the browser can', () => {
  const storage = memory();
  createProjectStore({ storage }).adopt({ id: 'old', title: 'Old', notation: 'board', kind: 'board', source: boardSource([STICKY]), updated: 1 });
  const page = open({ storage, query: '?p=old' });
  const captured = [];
  page.svg.setPointerCapture = (id) => captured.push(id);
  page.drag(page.item(), [100, 100], [140, 140]);
  assert.deepEqual(captured, [1]);
  assert.equal(page.scene().items[0].x, 140);
});

test('Enter opens no editor on a read only board, and only Ctrl or Cmd with Enter closes one', () => {
  const storage = memory();
  const broken = createProjectStore({ storage }).save({ title: 'B', notation: 'board', kind: 'board', source: 'not a board' });
  const locked = open({ storage, query: `?p=${broken.id}` });
  locked.key('Enter', {}, locked.svg);
  assert.equal(locked.field(), null);
  const frozen = stored();
  const page = open(frozen);
  page.key('Enter', {}, page.item());
  page.key('Enter', {}, page.field());
  assert.notEqual(page.field(), null);
  page.key('Enter', { metaKey: true }, page.field());
  assert.equal(page.field(), null);
});

const SECOND = { ...STICKY, id: 'i2', x: 400, y: 100, z: 2, text: 'Two' };
const picked = (page) => page.api.selection();
const handle = (page, name) => page.document.querySelector(`[data-handle="${name}"]`);

test('Shift adds an item to the selection and takes it away, a group moves together', () => {
  const { storage, query } = stored([STICKY, SECOND]);
  const page = open({ storage, query });
  page.tap(page.item('i1'), 150, 150);
  assert.equal(page.document.querySelector('[data-board-overlay]') !== null, true);
  page.tap(page.item('i2'), 450, 150, { shiftKey: true });
  assert.deepEqual(picked(page), ['i1', 'i2']);
  assert.equal(page.document.querySelector('[data-board-overlay]'), null);
  page.tap(page.item('i2'), 450, 150, { shiftKey: true });
  assert.deepEqual(picked(page), ['i1']);
  page.tap(page.item('i2'), 450, 150, { shiftKey: true });
  page.drag(page.item('i2'), [450, 150], [470, 170]);
  assert.deepEqual(
    page.scene().items.map((one) => [one.x, one.y]),
    [
      [120, 120],
      [420, 120],
    ],
  );
  // arrows move the whole group, an item that is not selected is selected by its arrow
  page.key('ArrowRight', {}, page.item('i1'));
  assert.deepEqual(
    page.scene().items.map((one) => one.x),
    [130, 430],
  );
  page.tap(page.svg, 700, 700);
  page.key('ArrowDown', {}, page.item('i2'));
  assert.deepEqual(picked(page), ['i2']);
  assert.deepEqual(
    page.scene().items.map((one) => one.y),
    [120, 130],
  );
  // a focus on an item of the group keeps the group
  page.key('a', { ctrlKey: true });
  page.fire(page.item('i1'), 'focusin');
  assert.deepEqual(picked(page), ['i1', 'i2']);
});

test('Shift and a drag over the empty canvas select what the frame touches', () => {
  const { storage, query } = stored([STICKY, SECOND, { id: 'x', type: 'future', z: 3 }]);
  const page = open({ storage, query });
  page.fire(page.svg, 'pointerdown', { clientX: 90, clientY: 90, shiftKey: true });
  page.fire(page.svg, 'pointermove', { clientX: 150, clientY: 150 });
  assert.deepEqual(picked(page), ['i1']);
  assert.equal(page.svg.querySelector('.board-marquee').getAttribute('width'), '60');
  page.fire(page.svg, 'pointermove', { clientX: 600, clientY: 400 });
  assert.deepEqual(picked(page), ['i1', 'i2']);
  page.fire(page.svg, 'pointerup', { clientX: 600, clientY: 400 });
  assert.equal(page.svg.querySelector('.board-marquee'), null);
  assert.equal(page.api.scene().view.x, 0);
  // a second frame with Shift on the item adds nothing twice; the old selection is kept
  page.tap(page.svg, 700, 700);
  page.tap(page.item('i1'), 150, 150);
  page.fire(page.svg, 'pointerdown', { clientX: 390, clientY: 90, shiftKey: true });
  page.fire(page.svg, 'pointermove', { clientX: 450, clientY: 150 });
  page.fire(page.svg, 'pointerup', { clientX: 450, clientY: 150 });
  assert.deepEqual(picked(page), ['i1', 'i2']);
  // Ctrl+A selects the known items only
  page.tap(page.svg, 700, 700);
  page.key('a', { ctrlKey: true });
  assert.deepEqual(picked(page), ['i1', 'i2']);
  page.key('Escape');
  assert.deepEqual(picked(page), []);
});

test('the corner resizes, the knob turns, Shift turns by steps, one undo takes each back', () => {
  const { storage, query } = stored();
  const page = open({ storage, query });
  page.tap(page.item(), 150, 150);
  // a tap on a handle changes nothing
  page.tap(handle(page, 'resize'), 280, 280);
  page.tap(handle(page, 'rotate'), 190, 74);
  assert.equal(page.projects()[0].rev, 1);
  page.drag(handle(page, 'resize'), [280, 280], [300, 310]);
  assert.deepEqual(
    ['w', 'h'].map((name) => page.scene().items[0][name]),
    [200, 210],
  );
  assert.equal(page.item().querySelector('rect').getAttribute('width'), '200');
  page.drag(handle(page, 'rotate'), [190, 74], [400, 205]);
  assert.equal(page.scene().items[0].rot, 90);
  page.fire(handle(page, 'rotate'), 'pointerdown', { clientX: 190, clientY: 74 });
  page.fire(page.svg, 'pointermove', { clientX: 300, clientY: 20, shiftKey: true });
  page.fire(page.svg, 'pointerup', { clientX: 300, clientY: 20 });
  assert.equal(page.scene().items[0].rot % 15, 0);
  assert.match(page.item().getAttribute('transform'), /rotate\(/);
  page.key('z', { ctrlKey: true });
  assert.equal(page.scene().items[0].rot, 90);
  page.key('z', { ctrlKey: true });
  assert.equal(page.scene().items[0].rot, 0);
  page.key('Z', { ctrlKey: true });
  assert.deepEqual(
    ['w', 'h'].map((name) => page.scene().items[0][name]),
    [180, 180],
  );
});

test('Delete, Backspace and the button remove the selection; undo and redo bring it back', () => {
  const { storage, query } = stored([STICKY, SECOND]);
  const page = open({ storage, query });
  const button = (name) => page.document.querySelector(`[data-${name}]`);
  assert.equal(button('delete').disabled, true);
  assert.equal(button('undo').disabled, true);
  page.key('Delete');
  assert.equal(page.scene().items.length, 2);
  page.tap(page.item('i1'), 150, 150);
  assert.equal(button('delete').disabled, false);
  const event = page.key('Delete');
  assert.equal(event.defaultPrevented, true);
  assert.deepEqual(
    page.scene().items.map((one) => one.id),
    ['i2'],
  );
  assert.equal(button('undo').disabled, false);
  page.fire(button('undo'), 'click');
  assert.equal(page.scene().items.length, 2);
  assert.equal(button('redo').disabled, false);
  page.fire(button('redo'), 'click');
  assert.equal(page.scene().items.length, 1);
  page.key('z', { ctrlKey: true });
  page.key('y', { ctrlKey: true });
  assert.equal(page.scene().items.length, 1);
  page.key('z', { metaKey: true, shiftKey: true, code: 'KeyZ' });
  page.key('z', { ctrlKey: true, shiftKey: true });
  assert.equal(page.scene().items.length, 1);
  page.key('z', { ctrlKey: true });
  page.tap(page.item('i2'), 450, 150);
  page.fire(button('delete'), 'click');
  page.key('Backspace');
  assert.equal(page.scene().items.length, 1);
  // other Ctrl keys keep their own meaning; nothing to undo or redo is no error
  assert.equal(page.key('c', { ctrlKey: true }).defaultPrevented, false);
  for (let times = 0; times < 6; times += 1) page.key('z', { ctrlKey: true });
  assert.equal(page.scene().items.length, 2);
  page.key('z', { ctrlKey: true });
  assert.equal(button('undo').disabled, true);
  // the undo of an item that was added and a text that was written
  page.tool('rect');
  page.tap(page.svg, 600, 400);
  assert.equal(page.scene().items.length, 3);
  page.key('z', { ctrlKey: true });
  assert.equal(page.scene().items.length, 2);
  assert.deepEqual(picked(page), []);
  page.clock.at += 1000;
  page.tap(page.item('i1'), 150, 150);
  page.tap(page.item('i1'), 150, 150);
  page.field().value = 'Changed';
  page.key('Enter', { ctrlKey: true }, page.field());
  assert.equal(page.scene().items[0].text, 'Changed');
  page.key('z', { ctrlKey: true });
  assert.equal(page.scene().items[0].text, 'One');
});

test('Alt with arrows resizes, brackets turn the selection', () => {
  const { storage, query } = stored([STICKY, SECOND]);
  const page = open({ storage, query });
  page.key('ArrowRight', { altKey: true });
  page.tap(page.item('i1'), 150, 150);
  page.key('x', { altKey: true });
  page.key('ArrowRight', { altKey: true });
  page.key('ArrowDown', { altKey: true, shiftKey: true });
  assert.deepEqual(
    ['w', 'h'].map((name) => page.scene().items[0][name]),
    [190, 181],
  );
  page.key(']');
  page.key('[', { code: 'BracketRight' });
  page.key('', { code: 'BracketLeft' });
  assert.equal(page.scene().items[0].rot, 15);
  page.key('a', { ctrlKey: true });
  page.key('ArrowRight', { altKey: true });
  assert.equal(page.scene().items[0].w, 190);
  page.key(']');
  assert.deepEqual(
    page.scene().items.map((one) => one.rot),
    [30, 15],
  );
  page.key('Escape');
  page.key(']');
  assert.equal(page.scene().items[1].rot, 15);
  assert.equal(page.document.querySelector('[data-board-overlay]'), null);
});

test('a board that is read only cannot be edited by keys or buttons, and has no handles', () => {
  const storage = memory();
  const project = createProjectStore({ storage }).save({ title: 'Old', notation: 'board', kind: 'board', source: '{"v":2}' });
  const page = open({ storage, query: `?p=${project.id}` });
  ['a', 'z', 'y'].forEach((letter) => page.key(letter, { ctrlKey: true }));
  page.key('Delete');
  page.key(']');
  page.key('ArrowRight', { altKey: true });
  page.fire(page.document.querySelector('[data-undo]'), 'click');
  page.fire(page.document.querySelector('[data-redo]'), 'click');
  page.fire(page.document.querySelector('[data-delete]'), 'click');
  assert.equal(page.document.querySelector('[data-board-overlay]'), null);
  assert.equal(createProjectStore({ storage }).list()[0].source, '{"v":2}');

  const sticky = stored();
  const second = open({ storage: sticky.storage, query: sticky.query });
  second.tap(second.item(), 150, 150);
  assert.equal(second.document.querySelector('[data-board-overlay]') !== null, true);
});
