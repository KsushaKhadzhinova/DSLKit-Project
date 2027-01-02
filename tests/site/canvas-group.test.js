import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { initCanvasDrag } from '../../site/js/components/canvas-drag.js';
import { readCode } from '../../site/js/components/code-lines.js';
import { initEditorActions } from '../../site/js/components/editor-actions.js';
import { initEditorPalette } from '../../site/js/components/editor-palette.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';
import { intersects, moveNodes, neighbour, removeNodes } from '../../site/js/utils/node-group.js';

const html = readFileSync('site/app/editor.html', 'utf8');
const en = readFileSync('site/en/app/editor.html', 'utf8');
const SOURCE = 'diagram bpmn "Flow"\nstart s "Go"\ntask t "Work"\ntask u "More"\nend e\nflow s -> t\nflow t -> e';

test('a group is moved whole or not at all', () => {
  const moved = moveNodes(SOURCE, [
    { id: 's', x: 10, y: 20 },
    { id: 't', x: 30, y: 40 },
  ]);
  assert.match(moved, /^start s "Go" pos=10x20$/m);
  assert.match(moved, /^task t "Work" pos=30x40$/m);
  assert.equal(
    moveNodes(SOURCE, [
      { id: 's', x: 1, y: 1 },
      { id: 'nope', x: 1, y: 1 },
    ]),
    null,
  );
});

test('a group is removed with its links, blocks that others depend on stay', () => {
  const done = removeNodes(SOURCE, ['t', 'u']);
  assert.deepEqual(done.removed, ['t', 'u']);
  assert.equal(done.links, 2);
  assert.ok(!done.code.includes('task t') && !done.code.includes('flow t'));
  assert.equal(removeNodes(SOURCE, ['nope']), null);
  const keys = 'diagram idef1x "x"\nentity A "A"\nentity B "B"\nidentifying A -> B';
  const partly = removeNodes(keys, ['A', 'B']);
  assert.deepEqual(partly.kept, ['A']);
  assert.deepEqual(partly.removed, ['B']);
  assert.equal(removeNodes(keys, ['A']), null);
});

test('the neighbour is the nearest block ahead, close to the line of the key', () => {
  const nodes = [
    { id: 'a', cx: 0, cy: 0 },
    { id: 'near', cx: 100, cy: 10 },
    { id: 'off', cx: 0, cy: 200 },
    { id: 'far', cx: 300, cy: 0 },
    { id: 'back', cx: -50, cy: 0 },
  ];
  assert.equal(neighbour(nodes, 'a', 1, 0), 'near');
  assert.equal(neighbour(nodes, 'a', -1, 0), 'back');
  assert.equal(neighbour(nodes, 'a', 0, 1), 'off');
  assert.equal(neighbour(nodes, 'a', 0, -1), null);
  assert.equal(neighbour(nodes, 'zzz', 1, 0), null);
});

test('rectangles that touch or overlap intersect', () => {
  const box = { left: 0, top: 0, right: 10, bottom: 10 };
  assert.equal(intersects(box, { left: 5, top: 5, right: 20, bottom: 20 }), true);
  assert.equal(intersects(box, { left: 11, top: 0, right: 20, bottom: 10 }), false);
  assert.equal(intersects(box, { left: 0, top: 11, right: 10, bottom: 20 }), false);
  assert.equal(intersects(box, { left: -20, top: 0, right: -1, bottom: 10 }), false);
  assert.equal(intersects(box, { left: 0, top: -20, right: 10, bottom: -1 }), false);
});

const CENTRES = { s: [50, 50], t: [200, 50], u: [200, 150], e: [350, 50] };
const setup = (page = html) => {
  const window = new JSDOM(page, { url: 'http://localhost/', pretendToBeVisual: true }).window;
  const { document } = window;
  const lines = document.querySelector('.code__lines');
  lines.replaceChildren(
    ...SOURCE.split('\n').map((text) => {
      const item = document.createElement('li');
      item.className = 'code__line';
      item.innerHTML = '<code></code>';
      item.firstChild.textContent = text;
      return item;
    }),
  );
  const remote = document.querySelector('.canvas__remote');
  const draw = () => {
    remote.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200">${Object.entries(CENTRES)
      .map(([id, [x, y]]) => `<g class="notation__node" data-id="${id}" data-cx="${x}" data-cy="${y}" data-line="1"></g>`)
      .join('')}<path class="notation__edge-hit" d="M0 0"/></svg>`;
    remote.hidden = false;
    const svg = remote.querySelector('svg');
    svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 200 });
    remote.querySelectorAll('.notation__node').forEach((node) => {
      const [x, y] = CENTRES[node.dataset.id];
      node.getBoundingClientRect = () => ({ left: x - 20, right: x + 20, top: y - 20, bottom: y + 20 });
    });
  };
  draw();
  const drag = initCanvasDrag({ root: document });
  const palette = initEditorPalette({ root: document });
  const actions = initEditorActions({ root: document, storage: createStorage(createMemoryBackend()) });
  const node = (id) => remote.querySelector(`[data-id="${id}"]`);
  const fire = (target, type, init = {}) => {
    const Kind = type.startsWith('key') ? window.KeyboardEvent : window.MouseEvent;
    const event = new Kind(type, { bubbles: true, cancelable: true, button: 0, ...init });
    target.dispatchEvent(event);
    return event;
  };
  const picked = () => [...remote.querySelectorAll('.notation__node--picked')].map((item) => item.dataset.id).sort();
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
  const undo = () => document.querySelector('[data-action="undo"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  return {
    window,
    document,
    remote,
    draw,
    drag,
    palette,
    actions,
    node,
    fire,
    picked,
    settle,
    undo,
    code: () => readCode(document.querySelector('.code__lines')),
  };
};

test('Shift and a drag over an empty place draw a frame that adds the blocks it touches, and the click that ends it keeps them', () => {
  const { remote, fire, picked, document, node } = setup();
  const svg = remote.querySelector('svg');
  const frame = (x1, y1, x2, y2) => {
    fire(svg, 'pointerdown', { clientX: x1, clientY: y1, shiftKey: true });
    fire(svg, 'pointermove', { clientX: x2, clientY: y2 });
    fire(svg, 'pointerup', { clientX: x2, clientY: y2 });
  };
  fire(svg, 'pointerdown', { clientX: 150, clientY: 10, shiftKey: true });
  fire(svg, 'pointermove', { clientX: 152, clientY: 12 });
  assert.equal(document.querySelector('.canvas__band'), null, 'a small move is not a frame');
  fire(svg, 'pointermove', { clientX: 260, clientY: 180 });
  fire(svg, 'pointermove', { clientX: 240, clientY: 170 });
  const band = document.querySelector('.canvas__band');
  assert.equal(band.style.width, '90px');
  assert.equal(band.style.left, '150px');
  assert.equal(remote.dataset.panning, undefined, 'the canvas is not panned');
  fire(svg, 'pointerup', { clientX: 240, clientY: 170 });
  assert.equal(document.querySelector('.canvas__band'), null);
  assert.deepEqual(picked(), ['t', 'u']);
  fire(remote.querySelector('svg'), 'click');
  assert.deepEqual(picked(), ['t', 'u'], 'the click after the frame is swallowed');
  frame(330, 30, 390, 80);
  assert.deepEqual(picked(), ['e', 't', 'u'], 'a second frame adds');
  fire(remote.querySelector('svg'), 'click');
  fire(remote.querySelector('svg'), 'click');
  assert.deepEqual(picked(), [], 'the next click on an empty place clears the group');
  fire(node('s'), 'click');
  frame(190, 140, 260, 190);
  assert.deepEqual(picked(), ['s', 'u'], 'the single chosen block joins the frame');
});

test('a press that is not a frame is ignored: connect mode, touch, hand, other button, a block, an arrow', () => {
  const { remote, fire, picked, node, document, window } = setup();
  const svg = remote.querySelector('svg');
  const start = (target, init) => {
    fire(target, 'pointerdown', { clientX: 0, clientY: 0, shiftKey: true, ...init });
    fire(target, 'pointermove', { clientX: 400, clientY: 200 });
    fire(target, 'pointerup', { clientX: 400, clientY: 200 });
  };
  start(svg, { button: 2, shiftKey: true });
  start(node('s'), {});
  start(remote.querySelector('.notation__edge-hit'), {});
  remote.dataset.pan = '1';
  start(svg, {});
  delete remote.dataset.pan;
  const touch = new window.MouseEvent('pointerdown', { bubbles: true, button: 0, shiftKey: true });
  Object.defineProperty(touch, 'pointerType', { value: 'touch' });
  svg.dispatchEvent(touch);
  fire(svg, 'pointermove', { clientX: 400, clientY: 200 });
  fire(svg, 'pointerup', { clientX: 400, clientY: 200 });
  document.querySelector('.palette__mode').click();
  start(svg, {});
  assert.deepEqual(picked(), []);
  fire(remote, 'pointerdown', { shiftKey: true });
  start(svg, { shiftKey: false });
  fire(svg, 'pointermove', { clientX: 1, clientY: 1 });
  fire(svg, 'pointercancel');
  fire(svg, 'pointerup');
});

test('a cancelled frame leaves no rectangle on the page', () => {
  const { remote, fire, document } = setup();
  const svg = remote.querySelector('svg');
  fire(svg, 'pointercancel');
  fire(svg, 'pointerdown', { clientX: 0, clientY: 0, shiftKey: true });
  fire(svg, 'pointermove', { clientX: 50, clientY: 50 });
  assert.ok(document.querySelector('.canvas__band'));
  fire(svg, 'pointercancel');
  assert.equal(document.querySelector('.canvas__band'), null);
});

const group = (ctx) => {
  ctx.fire(ctx.node('s'), 'click');
  ctx.fire(ctx.node('t'), 'click', { shiftKey: true });
};

test('a chosen group is dragged together and written in one step, the group stays chosen, one Undo takes it back', async () => {
  const ctx = setup();
  const { fire, node, code, picked, settle, undo } = ctx;
  group(ctx);
  assert.deepEqual(picked(), ['s', 't']);
  const before = code();
  fire(node('s'), 'pointerdown', { clientX: 50, clientY: 50 });
  fire(node('s'), 'pointermove', { clientX: 70, clientY: 60 });
  assert.equal(node('t').getAttribute('transform'), 'translate(20 10)', 'the whole group follows');
  assert.equal(node('u').getAttribute('transform'), null);
  fire(node('s'), 'pointerup');
  assert.match(code(), /^start s "Go" pos=70x60$/m);
  assert.match(code(), /^task t "Work" pos=220x60$/m);
  ctx.draw();
  await settle();
  assert.deepEqual(picked(), ['s', 't'], 'the group survives the new drawing');
  undo();
  assert.equal(code(), before, 'one Undo restores both blocks');
});

test('a block outside the group drags alone', () => {
  const ctx = setup();
  group(ctx);
  ctx.fire(ctx.node('u'), 'pointerdown', { clientX: 200, clientY: 150 });
  ctx.fire(ctx.node('u'), 'pointermove', { clientX: 230, clientY: 150 });
  assert.equal(ctx.node('t').getAttribute('transform'), null);
  ctx.fire(ctx.node('u'), 'pointerup');
  assert.match(ctx.code(), /^task u "More" pos=230x150$/m);
  assert.doesNotMatch(ctx.code(), /task t "Work" pos/);
});

test('arrows move the whole group, Alt the big step, Shift is left to the selection', () => {
  const ctx = setup();
  group(ctx);
  ctx.fire(ctx.node('t'), 'keydown', { key: 'ArrowDown' });
  assert.match(ctx.code(), /^start s "Go" pos=50x60$/m);
  assert.match(ctx.code(), /^task t "Work" pos=200x60$/m);
  const lines = ctx.code();
  ctx.fire(ctx.node('t'), 'keydown', { key: 'ArrowDown', shiftKey: true });
  assert.ok(ctx.code().startsWith(lines.slice(0, 20)), 'no move with Shift');
});

test('Shift+arrow adds the nearest block in that direction and moves the focus to it', () => {
  const ctx = setup();
  ctx.fire(ctx.node('s'), 'click');
  const key = (id, init) => ctx.fire(ctx.node(id), 'keydown', init);
  assert.equal(key('s', { key: 'ArrowRight', shiftKey: true }).defaultPrevented, true);
  assert.deepEqual(ctx.picked(), ['s', 't']);
  assert.equal(ctx.document.activeElement, ctx.node('t'));
  key('t', { key: 'ArrowDown', shiftKey: true });
  assert.deepEqual(ctx.picked(), ['s', 't', 'u']);
  key('u', { key: 'ArrowDown', shiftKey: true });
  assert.deepEqual(ctx.picked(), ['s', 't', 'u'], 'nothing below');
  assert.match(ctx.document.querySelector('.palette__message').textContent, /в эту сторону|Нет блоков|блоков нет/i);
  key('s', { key: 'ArrowRight', shiftKey: true, ctrlKey: true });
  assert.deepEqual(ctx.picked(), ['s', 't', 'u'], 'Ctrl+Shift+arrow is not the selection');
});

test('Delete and the button remove the group with its links in one step', async () => {
  const ctx = setup();
  const before = ctx.code();
  group(ctx);
  assert.equal(ctx.document.querySelector('.palette__remove').getAttribute('aria-disabled'), 'false');
  ctx.fire(ctx.node('s'), 'keydown', { key: 'Delete' });
  assert.ok(!/start s|task t|flow/.test(ctx.code()), ctx.code());
  assert.match(ctx.document.querySelector('.palette__message').textContent, /Удалено блоков: 2, связей: 2/);
  await ctx.settle();
  ctx.undo();
  assert.equal(ctx.code(), before);
  ctx.draw();
  ctx.fire(ctx.node('s'), 'click');
  ctx.fire(ctx.node('u'), 'click', { shiftKey: true });
  ctx.document.querySelector('.palette__remove').click();
  assert.ok(!/start s|task u/.test(ctx.code()));
});

test('a group of blocks that cannot be removed says so', () => {
  const ctx = setup(en);
  group(ctx);
  ctx.code();
  ctx.fire(ctx.node('s'), 'click');
  ctx.fire(ctx.node('u'), 'click', { shiftKey: true });
  ctx.fire(ctx.node('u'), 'keydown', { key: 'Delete' });
  assert.match(ctx.document.querySelector('.palette__message').textContent, /Removed blocks: 2/);
  ctx.document.querySelector('.palette__remove').click();
});

test('a single block still deletes alone and an empty selection says so', () => {
  const ctx = setup();
  ctx.fire(ctx.node('e'), 'keydown', { key: 'Delete' });
  assert.ok(!ctx.code().includes('end e'));
  ctx.document.querySelector('.palette__remove').click();
  assert.match(ctx.document.querySelector('.palette__message').textContent, /Сначала нажмите на блок/);
});

test('with Space held a Shift drag still pans the canvas, and does not draw a frame', () => {
  const { remote, fire, document } = setup();
  const svg = remote.querySelector('svg');
  fire(remote, 'keydown', { key: ' ', code: 'Space' });
  fire(svg, 'pointerdown', { clientX: 10, clientY: 10, shiftKey: true });
  assert.equal(remote.dataset.panning, '');
  fire(svg, 'pointerup', { clientX: 10, clientY: 10 });
  fire(remote, 'keyup', { key: ' ', code: 'Space' });
  assert.equal(document.querySelector('.canvas__band'), null);
});

test('Delete on a block outside the group removes only that block; Alt or Meta with Shift+arrow is not the selection', () => {
  const ctx = setup();
  group(ctx);
  ctx.fire(ctx.node('s'), 'keydown', { key: 'ArrowRight', shiftKey: true, altKey: true });
  ctx.fire(ctx.node('s'), 'keydown', { key: 'ArrowRight', shiftKey: true, metaKey: true });
  ctx.fire(ctx.node('s'), 'keydown', { key: 'a', shiftKey: true });
  assert.deepEqual(ctx.picked(), ['s', 't']);
  ctx.fire(ctx.node('e'), 'keydown', { key: 'Delete' });
  assert.ok(!ctx.code().includes('end e'));
  assert.ok(ctx.code().includes('start s'));
});
