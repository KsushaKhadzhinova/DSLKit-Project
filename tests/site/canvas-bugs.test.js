import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pointInDrawing } from '../../site/js/components/canvas-drag.js';
import { boundsOf, resizeFrame, wheelPixels } from '../../site/js/board/scene.js';
import { clipboardAction } from '../../site/js/utils/node-copy.js';

const svgOf = (viewBox) => ({ getBoundingClientRect: () => ({ left: 0, top: 0, width: 200, height: 100 }), getAttribute: () => viewBox });

test('the point of the drawing is read from a viewBox with commas or outer spaces', () => {
  for (const box of ['0 0 400 200', '0,0,400,200', '  0 0 400 200 ', '0, 0, 400, 200']) {
    assert.deepEqual(pointInDrawing(svgOf(box), 100, 50), { x: 200, y: 100 }, box);
  }
});

test('the frame of a board item that is smaller than the minimum does not grow when it is shrunk', () => {
  const small = { x: 0, y: 0, w: 10, h: 10, rot: 0 };
  const out = resizeFrame(small, -1, -1);
  assert.ok(out.w <= 10 && out.h <= 10);
  assert.equal(resizeFrame({ x: 0, y: 0, w: 100, h: 100, rot: 0 }, -500, -500).w, 24);
});

test('the wheel of a mouse that counts lines or pages is scaled to pixels', () => {
  assert.equal(wheelPixels(3, 0), 3);
  assert.equal(wheelPixels(3, 1), 48);
  assert.equal(wheelPixels(1, 2), 400);
});

test('fit bounds include the turn of an item', () => {
  const item = { type: 'rect', x: 0, y: 0, w: 200, h: 20, rot: 90 };
  const box = boundsOf([item]);
  assert.ok(Math.abs(box.x - 90) < 1e-6 && Math.abs(box.w - 20) < 1e-6);
  assert.ok(Math.abs(box.y + 90) < 1e-6 && Math.abs(box.h - 200) < 1e-6);
});

test('Ctrl+C and Ctrl+V work on any keyboard layout', () => {
  assert.equal(clipboardAction({ ctrlKey: true, key: 'c', code: 'KeyC' }), 'copy');
  assert.equal(clipboardAction({ ctrlKey: true, key: 'с', code: 'KeyC' }), 'copy');
  assert.equal(clipboardAction({ metaKey: true, key: 'м', code: 'KeyV' }), 'paste');
  assert.equal(clipboardAction({ key: 'c', code: 'KeyC' }), null);
  assert.equal(clipboardAction({ ctrlKey: true, key: 'x', code: 'KeyX' }), null);
});
