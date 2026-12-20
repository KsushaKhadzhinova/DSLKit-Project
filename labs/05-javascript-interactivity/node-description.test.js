import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { describeDrawing, describeNodes } from '../../site/js/utils/node-description.js';
import { parseDiagram } from '../../site/js/notations/index.js';

const flow = parseDiagram('diagram dag "Build"\ntask a "Compile"\ntask b "Test"\ntask c "Ship"\ndepend a -> b "ok"\ndepend a -> c\n');

test('a block reads as its type, then outgoing, then incoming connections, with the names of the other blocks (T042.1)', () => {
  const texts = describeNodes(flow, 'en');
  assert.match(texts.get('a'), /^Type: .+\. Connections: outgoing: to Test \(ok\), to Ship\.$/);
  assert.match(texts.get('b'), /Connections: incoming: from Compile \(ok\)\.$/);
  assert.match(describeNodes(flow, 'ru').get('c'), /Тип: .+\. Связи: входящие связи: от Compile\.$/);
});

test('both directions are joined, a lonely block has no connections and an IDEF0 box is read from its arrows', () => {
  const model = {
    nodes: [{ id: 'x', label: 'X' }, { id: 'y' }, { id: 'z', label: ' ', kind: '' }, { id: 'w', label: 'W', kind: 'process' }],
    edges: [
      { from: 'x', to: 'y' },
      { from: 'w', to: 'x' },
      { from: 'x', to: 'gone' },
    ],
  };
  const texts = describeNodes(model, 'en');
  assert.equal(texts.get('x'), 'Connections: outgoing: to y, to gone; incoming: from W.');
  assert.equal(texts.get('z'), 'Connections: no connections.');
  assert.match(texts.get('w'), /^Type: .*\. Connections: outgoing: to X\.$/);
  const idef0 = {
    boxes: [
      { id: 'A1', name: 'Make' },
      { id: 'A2', name: 'Pack' },
    ],
    arrows: [{ from: 'A1', to: 'A2', label: 'goods' }],
  };
  assert.equal(describeNodes(idef0, 'ru').get('A2'), 'Связи: входящие связи: от Make (goods).');
  assert.equal(describeNodes({}, 'en').size, 0);
});

test('the description is attached to a block once and never to a block the model does not know', () => {
  const { document } = new JSDOM(
    '<svg xmlns="http://www.w3.org/2000/svg"><g class="notation__node" data-id="a"></g><g class="notation__node" data-id="zzz"></g></svg>',
    { contentType: 'text/html' },
  ).window;
  const drawing = document.querySelector('svg');
  describeDrawing(drawing, flow, 'en');
  describeDrawing(drawing, flow, 'en');
  const [known, unknown] = drawing.querySelectorAll('.notation__node');
  assert.equal(known.querySelectorAll('desc').length, 1);
  assert.equal(known.getAttribute('aria-describedby'), known.querySelector('desc').id);
  assert.match(known.querySelector('desc').textContent, /to Test/);
  assert.equal(unknown.querySelector('desc'), null);
});
