import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDiagram, renderNotation } from '../../site/js/notations/index.js';

// FIPS PUB 183, 3.3.3 (12): control feedbacks are drawn "up and over", input and mechanism feedbacks "down and under".
const box = (id) => `box ${id} "Step ${id}" {\n input: In ${id}\n control: Rule ${id}\n output: Out ${id}\n mechanism: Who ${id}\n}`;
const source = (arrows) => ['diagram idef0 "Feedback"', box('A1'), box('A2'), box('A3'), ...arrows].join('\n');

const pathOf = (arrows) => {
  const svg = renderNotation(parseDiagram(source(arrows)));
  const edges = [...svg.matchAll(/<path class="[^"]*notation__edge[^"]*"[^>]* d="([^"]+)"/g)].map((item) => item[1]);
  const boxes = [...svg.matchAll(/<rect x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)" fill="#ffffff" stroke/g)].map((m) => m.slice(1).map(Number));
  const [x, y, w, h] = boxes[0];
  const points = [...edges[0].matchAll(/([MHVL])(-?[\d.]+)(?: (-?[\d.]+))?/g)].reduce((acc, [, op, a, b]) => {
    const last = acc.at(-1) ?? [0, 0];
    if (op === 'H') return [...acc, [Number(a), last[1]]];
    if (op === 'V') return [...acc, [last[0], Number(a)]];
    return [...acc, [Number(a), Number(b)]];
  }, []);
  return { points, top: y, bottom: y + h, left: x, width: w };
};

test('an input feedback goes down and under the diagram, not over the box', () => {
  const { points, top, bottom } = pathOf(['arrow A3.output -> A1.input']);
  const lowest = Math.max(...points.map((point) => point[1]));
  assert.ok(lowest > bottom, `lane ${lowest} must be under the first box (bottom ${bottom})`);
  assert.ok(Math.min(...points.map((point) => point[1])) >= top, 'no segment runs over the top of the box');
  assert.ok(Math.min(...points.map((point) => point[0])) >= 0, 'the line stays on the page');
});

test('a mechanism feedback goes under and a control feedback goes over', () => {
  const mechanism = pathOf(['arrow A3.output -> A1.mechanism']);
  assert.ok(Math.max(...mechanism.points.map((point) => point[1])) > mechanism.bottom);
  const control = pathOf(['arrow A3.output -> A1.control']);
  assert.ok(Math.min(...control.points.map((point) => point[1])) < control.top);
});
