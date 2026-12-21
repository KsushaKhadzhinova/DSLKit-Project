import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { createCanvasView, FIT_READABLE, ZOOM_MIN } from '../../site/js/components/canvas-view.js';
import { showCode, readCode } from '../../site/js/components/code-lines.js';
import { fittingScale, MAX_CANVAS_AREA, MAX_CANVAS_SIDE } from '../../site/js/utils/exporters.js';

test('only the changed lines are built again', () => {
  const { document } = new JSDOM('<ol class="code__lines"></ol>').window;
  const list = document.querySelector('ol');
  showCode(document, list, 'a\nb\nc\nd');
  const [first, , third, last] = list.children;
  third.classList.add('code__line--found');
  showCode(document, list, 'a\nx\ny\nc\nd');
  assert.equal(readCode(list), 'a\nx\ny\nc\nd');
  assert.equal(list.children[0], first);
  assert.equal(list.children[3], third);
  assert.equal(list.children[4], last);
  assert.equal(third.classList.contains('code__line--found'), false);
  showCode(document, list, 'a\nd');
  assert.equal(readCode(list), 'a\nd');
  showCode(document, list, 'a\nd\ne');
  assert.equal(readCode(list), 'a\nd\ne');
});

test('a large drawing is saved at a scale the browser can still draw', () => {
  assert.equal(fittingScale(800, 600, 2), 2);
  assert.equal(fittingScale(40000, 100, 2), MAX_CANVAS_SIDE / 40000);
  assert.equal(fittingScale(100, 40000, 2), MAX_CANVAS_SIDE / 40000);
  assert.ok(Math.abs(fittingScale(12000, 12000, 2) ** 2 * 144e6 - MAX_CANVAS_AREA) < 1);
});

const canvas = () => {
  const { window } = new JSDOM('<div class="page"><div class="canvas__remote"><svg viewBox="0 0 20000 100"></svg></div></div>');
  const { document } = window;
  const remote = document.querySelector('.canvas__remote');
  Object.defineProperties(remote, { clientWidth: { value: 1000 }, clientHeight: { value: 600 } });
  return { window, remote, view: createCanvasView({ root: document, page: document.querySelector('.page') }) };
};
const turn = (window, remote, deltaY) => remote.dispatchEvent(new window.WheelEvent('wheel', { deltaY, ctrlKey: true, cancelable: true }));

test('a very large drawing is fitted no lower than the readable scale, marked as limited, and the zoom steps from there', () => {
  const { remote, view } = canvas();
  assert.equal(view.fit(), FIT_READABLE);
  assert.equal(remote.dataset.fitLimited, 'true');
  assert.ok(view.zoomIn() > FIT_READABLE);
  assert.ok(view.zoomOut() >= ZOOM_MIN);
});

test('the wheel steps of one frame are applied together', () => {
  const { window, remote, view } = canvas();
  const frames = [];
  window.requestAnimationFrame = (draw) => frames.push(draw);
  view.fit();
  turn(window, remote, -100);
  turn(window, remote, -100);
  assert.equal(frames.length, 1);
  assert.equal(view.zoom(), FIT_READABLE);
  frames[0]();
  const together = view.zoom();
  delete window.requestAnimationFrame;
  view.fit();
  turn(window, remote, -100);
  turn(window, remote, -100);
  assert.ok(Math.abs(view.zoom() - together) < 1e-9);
});
