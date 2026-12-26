import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { boardSvg, byZ, shapeOf, transformOf } from '../../site/js/board/draw.js';
import {
  boundsOf,
  createItem,
  emptyScene,
  moveItem,
  panView,
  parseScene,
  serializeScene,
  SOURCE_MAX,
  toBoard,
  TYPES,
  wrapText,
  zoomView,
} from '../../site/js/board/scene.js';

test('the client limit of a board is the limit of the server', () => {
  assert.equal(SOURCE_MAX, JSON.parse(readFileSync('server/limits.json', 'utf8')).boardSourceMax);
});

test('a scene survives the way through its text', () => {
  const scene = emptyScene();
  TYPES.forEach((type) =>
    scene.items.push(createItem(scene, type, 100, 100, type === 'diagram' ? { fields: { notation: 'idef0', source: 'diagram idef0' } } : {})),
  );
  scene.items[0].text = 'Привет\nworld';
  assert.deepEqual(parseScene(serializeScene(scene)), scene);
  assert.deepEqual(parseScene(''), emptyScene());
});

test('a text that is not a scene of version 1 is refused', () => {
  ['{', 'null', '[]', '1', '{"v":2,"items":[]}', '{"v":1}', 'diagram idef0 "A"'].forEach((source) => assert.equal(parseScene(source), null, source));
});

test('damaged fields get defaults, unknown items are kept, broken ones are dropped', () => {
  const scene = parseScene(
    JSON.stringify({
      v: 1,
      view: { x: 'a', k: 1000 },
      grid: { on: false, size: 1 },
      extra: 'kept',
      items: [
        { id: 'a', type: 'sticky', x: 1e99, w: -5, text: 7, style: [] },
        { id: 'b', type: 'text', x: 5, y: 6, w: 7, h: 8, rot: 9, z: 2, text: 'x'.repeat(3000), style: { color: 'red' } },
        { id: 'c', type: 'arrow', from: 'a' },
        { id: 1, type: 'rect' },
        { id: 'd' },
        null,
      ],
    }),
  );
  assert.equal(scene.extra, 'kept');
  assert.deepEqual(scene.view, { x: 0, y: 0, k: 8 });
  assert.deepEqual(scene.grid, { on: false, size: 4 });
  assert.equal(scene.items.length, 3);
  assert.deepEqual(scene.items[0], { id: 'a', type: 'sticky', x: 1e6, y: 0, w: 1, h: 180, rot: 0, z: 0, text: '', style: {} });
  assert.equal(scene.items[1].text.length, 2000);
  assert.deepEqual(scene.items[2], { id: 'c', type: 'arrow', from: 'a' });
  assert.deepEqual(parseScene('{"v":1,"items":[]}'), emptyScene());
});

test('a new item is centred, lies on top and has a free id', () => {
  const scene = emptyScene();
  scene.items.push({ id: 'i2', type: 'arrow' });
  const item = createItem(scene, 'rect', 100, 100);
  assert.deepEqual([item.id, item.x, item.y, item.z], ['i3', 0, 40, 1]);
  scene.items.push(item);
  assert.equal(createItem(scene, 'text', 0, 0).z, 2);
  moveItem(item, 10.4, Number.NaN);
  assert.deepEqual([item.x, item.y], [10, 40]);
});

test('the view turns screen points into board points and zooms around a point', () => {
  const view = { x: 10, y: 20, k: 2 };
  assert.deepEqual(toBoard(view, 30, 40), { x: 10, y: 10 });
  assert.deepEqual(panView(view, 1, 2), { x: 11, y: 22, k: 2 });
  const zoomed = zoomView(view, 4, 30, 40);
  assert.deepEqual(toBoard(zoomed, 30, 40), { x: 10, y: 10 });
  assert.equal(zoomView(view, 100, 0, 0).k, 8);
  assert.equal(zoomView(view, 0, 0, 0).k, 0.1);
});

test('the bounds cover the known items only', () => {
  assert.equal(boundsOf([{ type: 'arrow' }]), null);
  assert.deepEqual(
    boundsOf([
      { type: 'rect', x: 0, y: 5, w: 10, h: 10 },
      { type: 'rect', x: -10, y: 0, w: 5, h: 5 },
    ]),
    { x: -10, y: 0, w: 20, h: 15 },
  );
});

test('a long text is broken into lines', () => {
  assert.deepEqual(wrapText('aa bb cc', 5), ['aa bb', 'cc']);
  assert.deepEqual(wrapText('ab abcdefgh\n\nz', 3), ['ab', 'abc', 'def', 'gh', '', 'z']);
  assert.deepEqual(wrapText('ab', 0), ['a', 'b']);
});

test('every type is drawn with its shape and text; a tall text is cut', () => {
  const scene = emptyScene();
  const tags = TYPES.map((type) => shapeOf({ ...createItem(scene, type, 0, 0), text: 'Hi' }).map((node) => node.tag));
  assert.deepEqual(tags, [
    ['rect', 'text'],
    ['rect', 'text'],
    ['rect', 'text'],
    ['ellipse', 'text'],
    ['polygon', 'text'],
    ['rect', 'text'],
  ]);
  const small = { type: 'rect', w: 100, h: 1, text: 'a\nb\nc' };
  assert.equal(shapeOf(small).length, 2);
  assert.deepEqual(shapeOf({ type: 'arrow' }), []);
});

test('items are drawn in the order of z and a rotated one is turned around its middle', () => {
  assert.deepEqual(byZ([{ z: 2 }, {}, { z: 1 }]), [{}, { z: 1 }, { z: 2 }]);
  assert.equal(transformOf({ x: 1, y: 2, w: 10, h: 20, rot: 0 }), 'translate(1 2)');
  assert.equal(transformOf({ x: 1, y: 2, w: 10, h: 20, rot: 90 }), 'translate(1 2) rotate(90 5 10)');
});

test('the preview of a board is an SVG with escaped text', () => {
  const scene = emptyScene();
  const item = createItem(scene, 'sticky', 0, 0);
  item.text = '<script>&"';
  scene.items.push(item, { id: 'u', type: 'arrow' });
  const svg = boardSvg(serializeScene(scene));
  assert.match(svg, /^<svg xmlns=.*viewBox="-100 -100 200 200"/);
  assert.ok(svg.includes('&#60;script&#62;&#38;&#34;') && !svg.includes('<script'));
  assert.equal(boardSvg(''), null);
  assert.equal(boardSvg('nonsense'), null);
});
