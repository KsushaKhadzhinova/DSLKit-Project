import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHistory } from '../../site/js/board/history.js';
import { boxOf, idsInRect, angleToward, normalizeAngle, resizeFrame } from '../../site/js/board/scene.js';

test('undo and redo walk over the saved states', () => {
  const history = createHistory(3);
  assert.equal(history.undo('now'), null);
  assert.equal(history.redo('now'), null);
  history.record('a');
  history.record('a');
  history.record('b');
  assert.deepEqual(history.size(), { undo: 2, redo: 0 });
  assert.equal(history.undo('c'), 'b');
  assert.equal(history.redo('b'), 'c');
  assert.equal(history.undo('c'), 'b');
  history.record('x');
  assert.deepEqual(history.size(), { undo: 2, redo: 0 });
  history.record('y');
  history.record('z');
  assert.deepEqual(history.size(), { undo: 3, redo: 0 });
  history.clear();
  assert.deepEqual(history.size(), { undo: 0, redo: 0 });
});

test('angles are whole numbers in the range from -179 to 180', () => {
  assert.deepEqual([0, 190, -190, 360, 180, -180, 725.4].map(normalizeAngle), [0, -170, 170, 0, 180, 180, 5]);
});

test('a resize keeps the top left corner in place, also for a turned item', () => {
  assert.deepEqual(resizeFrame({ x: 10, y: 10, w: 100, h: 50, rot: 0 }, 20, 10), { x: 10, y: 10, w: 120, h: 60 });
  assert.deepEqual(resizeFrame({ x: 10, y: 10, w: 100, h: 50, rot: 0 }, -500, -500), { x: 10, y: 10, w: 24, h: 24 });
  // turned by 90 degrees the item grows along the screen the other way round
  const grown = resizeFrame({ x: 0, y: 0, w: 100, h: 100, rot: 90 }, 0, 20);
  assert.deepEqual([grown.w, grown.h], [120, 100]);
  const corner = (frame) => {
    const c = { x: frame.x + frame.w / 2, y: frame.y + frame.h / 2 };
    return { x: Math.round(c.x + frame.h / 2), y: Math.round(c.y - frame.w / 2) };
  };
  assert.deepEqual(corner(grown), corner({ x: 0, y: 0, w: 100, h: 100 }));
});

test('a rotation handle points an item at the pointer', () => {
  const item = { x: 0, y: 0, w: 100, h: 100 };
  assert.equal(angleToward(item, 50, -100, false), 0);
  assert.equal(angleToward(item, 200, 50, false), 90);
  assert.equal(angleToward(item, 150, -20, false), 55);
  assert.equal(angleToward(item, 150, -20, true), 60);
});

test('a frame touches the items that it overlaps, turned ones by their outline', () => {
  const items = [
    { id: 'a', type: 'rect', x: 0, y: 0, w: 100, h: 100, rot: 0 },
    { id: 'b', type: 'rect', x: 300, y: 0, w: 100, h: 100, rot: 0 },
    { id: 'c', type: 'line', x: 0, y: 0 },
    { id: 'd', type: 'rect', x: 200, y: 0, w: 100, h: 20, rot: 90 },
  ];
  assert.deepEqual(idsInRect(items, { x1: 90, y1: 90, x2: -10, y2: -10 }), ['a']);
  assert.deepEqual(idsInRect(items, { x1: -10, y1: -10, x2: 500, y2: 500 }), ['a', 'b', 'd']);
  assert.deepEqual(idsInRect(items, { x1: 400, y1: 200, x2: 500, y2: 300 }), []);
  assert.deepEqual(idsInRect(items, { x1: 190, y1: -50, x2: 195, y2: -45 }), []);
  assert.deepEqual(idsInRect(items, { x1: 245, y1: -35, x2: 255, y2: -30 }), ['d']);
  const box = boxOf(items[3]);
  assert.deepEqual([box.left, box.right, box.top, box.bottom].map(Math.round), [240, 260, -40, 60]);
});
