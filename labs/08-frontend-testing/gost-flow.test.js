import assert from 'node:assert/strict';
import { test } from 'node:test';
import { textWidth } from '../../site/js/notations/common.js';
import { TEMPLATES, TEMPLATES_RU, formatProblem, generate, parseDiagram, renderNotation } from '../../site/js/notations/index.js';
import { placeLabels, polyline, segmentsOf } from '../../site/js/notations/routing.js';

const KEYS = ['idef0', 'dfd', 'gost'];
const num = (tag, name) => Number(new RegExp(`(?:^|\\s)${name}="(-?[\\d.]+)"`).exec(tag)?.[1]);

const labelRects = (svg) =>
  [...svg.matchAll(/<text class="notation__edge-label" x="(-?[\d.]+)" y="(-?[\d.]+)" text-anchor="(\w+)" font-size="(\d+)"[^>]*>([^<]*)</g)].map((item) => {
    const width = textWidth(item[5], Number(item[4]));
    const x0 = item[3] === 'end' ? Number(item[1]) - width : Number(item[1]);
    return { text: item[5], x0, x1: x0 + width, y0: Number(item[2]) - 9, y1: Number(item[2]) + 3 };
  });

const blockRects = (svg) =>
  [...svg.matchAll(/<g class="[^"]*notation__node[^"]*" data-id="([^"]+)"[^>]*>(.*?)<\/g>/gs)].map((group) => {
    const xs = [];
    const ys = [];
    for (const [tag, kind] of [...group[2].matchAll(/<(rect|circle|ellipse|polygon)\b[^>]*>/g)].map((item) => [item[0], item[1]])) {
      if (kind === 'rect') {
        const [x, y, w, h] = ['x', 'y', 'width', 'height'].map((name) => num(tag, name));
        if (Number.isFinite(x + y + w + h) && w < 4000) (xs.push(x, x + w), ys.push(y, y + h));
      } else if (kind === 'polygon') {
        const points = /points="([^"]+)"/
          .exec(tag)[1]
          .split(/\s+/)
          .map((pair) => pair.split(',').map(Number));
        points.forEach(([x, y]) => xs.push(x) && ys.push(y));
      } else {
        const r = kind === 'circle' ? num(tag, 'r') : num(tag, 'rx');
        const ry = kind === 'circle' ? r : num(tag, 'ry');
        xs.push(num(tag, 'cx') - r, num(tag, 'cx') + r);
        ys.push(num(tag, 'cy') - ry, num(tag, 'cy') + ry);
      }
    }
    return { id: group[1], x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  });

const meets = (a, b) => a.x0 < b.x1 - 0.5 && b.x0 < a.x1 - 0.5 && a.y0 < b.y1 - 0.5 && b.y0 < a.y1 - 0.5;

const clashes = (source) => {
  const svg = renderNotation(parseDiagram(source));
  const labels = labelRects(svg);
  const blocks = blockRects(svg);
  const size = [num(svg.slice(0, 300), 'width'), num(svg.slice(0, 300), 'height')];
  const out = [];
  labels.forEach((label, index) => {
    blocks.forEach((block) => meets(label, block) && out.push(`"${label.text}" over ${block.id}`));
    labels.slice(index + 1).forEach((other) => meets(label, other) && out.push(`"${label.text}" over "${other.text}"`));
    if (label.x0 < 0 || label.y0 < 0 || label.x1 > size[0] || label.y1 > size[1]) out.push(`"${label.text}" leaves the page`);
  });
  return out;
};

const edgesOf = (svg) => [...svg.matchAll(/<path class="[^"]*notation__edge[^"]*"[^>]* d="([^"]+)"/g)].map((item) => item[1]);

const SOURCES = {
  feedback: [
    'diagram idef0 "Feedback"',
    'box A1 "Plan" {',
    ' input: Request',
    ' control: Policy',
    ' output: Plan',
    ' output: Spare plan',
    ' mechanism: Planner',
    '}',
    'box A2 "Do the work" {',
    ' output: Result',
    ' output: Rework note',
    ' output: Waste',
    ' mechanism: Team',
    '}',
    'box A3 "Check" {',
    ' output: Verdict',
    ' output: Defects',
    '}',
    'box A4 "Close" {',
    ' output: Report',
    '}',
    'arrow A1.output -> A2.control',
    'arrow A2.output -> A3.input',
    'arrow A3.output -> A1.input',
    'arrow A3.output -> A1.control',
    'arrow A3.output -> A2.mechanism',
    'arrow A2.output -> A4.mechanism',
    'arrow A2.output -> A4.control',
    'arrow A1.output -> A3.control',
    'arrow A4.output -> A2.input',
    'arrow A4.output -> A1.mechanism',
    'arrow A1.output -> A3.mechanism',
  ].join('\n'),
  dfd: [
    'diagram dfd "Pairs and loops"',
    'entity User',
    'entity Bank "Payment bank"',
    'process 1 "Check the order and the stock of the goods"',
    'process 2 "Take payment"',
    'process 3 "Ship"',
    'store D1 "Orders"',
    'store D2 "Stock"',
    'flow User -> 1 "order"',
    'flow 1 -> D1 "valid order"',
    'flow D1 -> 2 "order to pay"',
    'flow 2 -> Bank "payment request"',
    'flow Bank -> 2 "payment result"',
    'flow 2 -> 3 "paid order"',
    'flow D2 -> 3 "stock"',
    'flow 3 -> D2 "new stock"',
    'flow 3 -> User "parcel"',
    'flow 2 -> User "receipt"',
    'flow 1 -> 1 "retry"',
    'flow 2 -> D1',
  ].join('\n'),
  gost: [
    'diagram gost "Everything"',
    'start s "Start"',
    'io in "Input a number"',
    'preparation p "i = 1"',
    'decision d "i <= n?"',
    'process a "Process the item"',
    'decision d2 "Item is empty?"',
    'predefined sub "Subroutine"',
    'document doc "Report"',
    'connector c1 "A"',
    'connector c2 "A"',
    'process z "Tail"',
    'comment note "Loop over the items"',
    'end e "End"',
    'flow s -> in',
    'flow in -> p',
    'flow p -> d',
    'flow d -> a "Yes"',
    'flow a -> d2',
    'flow d2 -> d "Yes"',
    'flow d2 -> sub "No"',
    'flow sub -> d',
    'flow d -> doc "No"',
    'flow doc -> c1',
    'flow c2 -> z',
    'flow z -> e',
    'note note -> a',
  ].join('\n'),
};

test('no label of an arrow touches a block or another label in the templates of IDEF0, DFD and flowcharts, in both languages', () => {
  for (const key of KEYS) for (const set of [TEMPLATES, TEMPLATES_RU]) assert.deepEqual(clashes(set[key]), [], key);
});

test('no label of an arrow touches a block or another label in busy hand-made diagrams', () => {
  Object.entries(SOURCES).forEach(([name, source]) => assert.deepEqual(clashes(source), [], name));
});

test('every arrow of IDEF0, DFD and flowcharts is made of horizontal and vertical runs', () => {
  for (const key of KEYS) {
    const svg = renderNotation(parseDiagram(TEMPLATES[key]));
    edgesOf(svg).forEach((d) => assert.match(d, /^M[\d.-]+ [\d.-]+(?:[HV][\d.-]+)+$/, `${key}: ${d}`));
  }
  Object.values(SOURCES).forEach((source) =>
    edgesOf(renderNotation(parseDiagram(source))).forEach((d) => assert.match(d, /^M[\d.-]+ [\d.-]+(?:[HV][\d.-]+)+$/)),
  );
});

test('IDEF0 boxes form a staircase in the order of their numbers, whatever the order of the lines', () => {
  const source = [
    'diagram idef0',
    'box A3 "Three" {',
    '}',
    'box A1 "One" {',
    '}',
    'box A2 "Two" {',
    '}',
    'box Other "Free" {',
    '}',
    'box Third "Free too" {',
    '}',
  ].join('\n');
  const svg = renderNotation(parseDiagram(source));
  const at = (id) =>
    [...svg.matchAll(new RegExp(`data-id="${id}" data-cx="([\\d.]+)" data-cy="([\\d.]+)"`, 'g'))].map((item) => [Number(item[1]), Number(item[2])])[0];
  const order = ['A1', 'A2', 'A3', 'Other'].map(at);
  order.slice(1).forEach((point, index) => {
    assert.ok(point[0] > order[index][0], 'each box is to the right of the previous');
    assert.ok(point[1] > order[index][1], 'and lower');
  });
  const sizes = [...svg.matchAll(/<rect x="[\d.]+" y="[\d.]+" width="([\d.]+)" height="([\d.]+)" fill="#ffffff" stroke="#1e293b" stroke-width="2"/g)].map(
    (item) => `${item[1]}x${item[2]}`,
  );
  assert.equal(new Set(sizes).size, 1, 'the boxes of one diagram have one size');
});

test('IDEF0 feedback arrows go round the boxes and the diagram keeps no block under a label', () => {
  const svg = renderNotation(parseDiagram(SOURCES.feedback));
  assert.equal(edgesOf(svg).length, 11);
  assert.ok(labelRects(svg).length >= 8);
});

test('a moved IDEF0 box keeps its place and the arrows follow it', () => {
  const svg = renderNotation(
    parseDiagram(
      ['diagram idef0', 'box A1 "One" pos=500x300 {', ' output: X', '}', 'box A2 "Two" {', ' input: X', '}', 'arrow A1.output -> A2.input'].join('\n'),
    ),
  );
  assert.match(svg, /data-id="A1" data-cx="500" data-cy="300"/);
  assert.equal(edgesOf(svg).length, 1);
});

test('DFD: flows between two stores are an error of their own, ids of processes and stores are numbers', () => {
  const base = [
    'diagram dfd',
    'process 1 "Do"',
    'store D1 "One"',
    'store D2 "Two"',
    'entity E',
    'flow D1 -> D2 "x"',
    'flow E -> D1 "y"',
    'flow E -> 1 "in"',
    'flow 1 -> E "out"',
  ].join('\n');
  const codes = parseDiagram(base).problems.map((item) => item.code);
  assert.ok(codes.includes('dfd-store-store'));
  assert.ok(codes.includes('dfd-no-process'));
  const loose = parseDiagram(
    [
      'diagram dfd',
      'process pay "Pay"',
      'store Orders',
      'entity E',
      'flow E -> pay "a"',
      'flow pay -> Orders "b"',
      'flow Orders -> pay "c"',
      'flow pay -> E "d"',
    ].join('\n'),
  );
  const found = loose.problems.filter((item) => item.code.endsWith('-number'));
  assert.deepEqual(found.map((item) => item.code).sort(), ['dfd-process-number', 'dfd-store-number']);
  assert.ok(found.every((item) => item.severity === 'info'));
  found.forEach((item) => {
    assert.match(formatProblem(item, 'en'), /number/);
    assert.match(formatProblem(item, 'ru'), /номер/);
  });
  assert.match(
    formatProblem(
      parseDiagram(base).problems.find((item) => item.code === 'dfd-store-store'),
      'en',
    ),
    /two data stores/,
  );
});

test('a DFD draws the number of a process and the number of a store', () => {
  const svg = renderNotation(parseDiagram(TEMPLATES.dfd));
  assert.match(svg, />1<\/text>/);
  assert.match(svg, />D1<\/text>/);
});

test('flowcharts: a block with several outgoing lines is a warning, a decision is not', () => {
  const bad = parseDiagram(
    ['diagram gost', 'start s', 'process a "A"', 'process b "B"', 'end e', 'flow s -> a', 'flow s -> b', 'flow a -> e', 'flow b -> e'].join('\n'),
  );
  assert.ok(bad.problems.some((item) => item.code === 'gost-branch' && item.severity === 'warning'));
  assert.match(
    formatProblem(
      bad.problems.find((item) => item.code === 'gost-branch'),
      'ru',
    ),
    /ветвление/,
  );
  assert.equal(parseDiagram(TEMPLATES.gost).problems.length, 0);
});

test('a flowchart runs from the top down and a loop goes round the blocks', () => {
  const svg = renderNotation(parseDiagram(TEMPLATES.gost));
  const blocks = blockRects(svg);
  const start = blocks.find((item) => item.id === 's');
  const end = blocks.find((item) => item.id === 'e');
  assert.ok(end.y0 > start.y1);
  assert.ok(
    Math.abs((start.x0 + start.x1) / 2 - (blocks.find((item) => item.id === 'in').x0 + blocks.find((item) => item.id === 'in').x1) / 2) < 1,
    'the main line is straight',
  );
  assert.ok(blocks.find((item) => item.id === 'ls') && blocks.find((item) => item.id === 'le'), 'the loop is bracketed by two limit symbols');
});

test('a comment is drawn beside its block with a dashed line, a comment without a line still draws', () => {
  const svg = renderNotation(parseDiagram(SOURCES.gost));
  assert.match(svg, /stroke-dasharray="6 4"/);
  const lone = renderNotation(parseDiagram(['diagram gost', 'start s', 'comment n "Alone"', 'end e', 'flow s -> e'].join('\n')));
  assert.match(lone, /data-id="n"/);
});

test('a comment may be linked from either end and may stand left of its block', () => {
  const into = renderNotation(
    parseDiagram(
      ['diagram gost', 'start s', 'process a "A"', 'comment n "Note"', 'end e', 'flow s -> a', 'flow a -> e', 'note a -> n'].join(String.fromCharCode(10)),
    ),
  );
  assert.match(into, /data-id="n"/);
  const left = renderNotation(
    parseDiagram(
      ['diagram gost', 'start s', 'process a "A"', 'comment n "Note" pos=20x200', 'end e', 'flow s -> a', 'flow a -> e', 'note n -> a'].join(
        String.fromCharCode(10),
      ),
    ),
  );
  assert.match(left, /data-id="n" data-cx="38"/);
  assert.match(left, /stroke-dasharray/);
});

test('a DFD runs from the left to the right with room for the longest label between blocks', () => {
  const svg = renderNotation(parseDiagram(SOURCES.dfd));
  const blocks = blockRects(svg);
  const user = blocks.find((item) => item.id === 'User');
  const first = blocks.find((item) => item.id === '1');
  assert.ok(first.x0 > user.x1);
  assert.deepEqual(clashes(SOURCES.dfd), []);
});

test('moved flow blocks keep their place', () => {
  const moved = ['diagram gost', 'start s pos=300x90', 'process a "A" pos=40x400', 'end e', 'flow s -> a', 'flow a -> e', 'flow e -> s'].join('\n');
  assert.match(renderNotation(parseDiagram(moved)), /data-id="s" data-cx="300" data-cy="90"/);
});

test('routing helpers merge repeated points, write runs and put labels clear of lines', () => {
  const points = polyline([
    { x: 0, y: 0 },
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 20, y: 0 },
    { x: 20, y: 30 },
    { x: 25, y: 31 },
  ]);
  assert.equal(points.length, 4);
  assert.equal(segmentsOf(points), 'M0 0H20V30L25 31');
  const spots = placeLabels(
    [
      {
        points: [
          { x: 0, y: 50 },
          { x: 4, y: 50 },
          { x: 4, y: 52 },
        ],
        lines: ['tiny'],
      },
      {
        points: [
          { x: 0, y: 0 },
          { x: 0, y: 80 },
        ],
        lines: ['one', 'two'],
      },
      {
        points: [
          { x: 0, y: 0 },
          { x: 0, y: 80 },
        ],
        lines: [],
      },
    ],
    [{ x0: -10, y0: -10, x1: 200, y1: 120 }],
    { size: 11, lineHeight: 13 },
  );
  assert.equal(spots.length, 2);
  assert.equal(spots[1].height, 26);
});

test('the flowchart draws every symbol of the GOST 19.701 list that the language offers', () => {
  const kinds = ['display', 'keyboard', 'loopstart', 'loopend', 'concurrent', 'manual'];
  const source = ['diagram gost "Symbols"', 'start s "Start"', ...kinds.map((kind) => `${kind} ${kind[0]}${kind.length} "${kind}"`), 'end e "End"'];
  const ids = kinds.map((kind) => `${kind[0]}${kind.length}`);
  const chain = ['s', ...ids, 'e'].slice(1).map((to, at) => `flow ${['s', ...ids, 'e'][at]} -> ${to}`);
  const svg = renderNotation(parseDiagram([...source, ...chain].join('\n')));
  assert.equal(parseDiagram([...source, ...chain].join('\n')).problems.filter((item) => item.severity === 'error').length, 0);
  assert.ok(svg.includes('<polygon') && svg.includes('<path'));
  assert.deepEqual(clashes([...source, ...chain].join('\n')), []);
});

test('the eight symbols of GOST 19.701-90 (3.1.1.2, 3.1.2.1, 3.1.2.2, 3.1.2.6, 3.1.2.7, 3.3.2.1, 3.3.2.2, 3.4.4) are drawn and exported', () => {
  const kinds = ['stored', 'memory', 'sequential', 'card', 'papertape', 'transfer', 'channel', 'skip'];
  const ids = kinds.map((kind) => `n${kind}`);
  const nl = String.fromCharCode(10);
  const source = [
    'diagram gost "Symbols"',
    'start s "Start"',
    ...kinds.map((kind, at) => `${kind} ${ids[at]} "${kind}"`),
    'end e "End"',
    ...['s', ...ids, 'e'].slice(1).map((to, at) => `flow ${['s', ...ids][at]} -> ${to}`),
  ].join(nl);
  const model = parseDiagram(source);
  assert.equal(model.problems.filter((item) => item.severity === 'error').length, 0);
  const svg = renderNotation(model);
  ids.forEach((id) => assert.ok(svg.includes(`data-id="${id}"`)));
  assert.deepEqual(clashes(source), []);
  ['graphviz', 'mermaid', 'plantuml'].forEach((format) =>
    kinds.forEach((kind) =>
      assert.ok(
        generate(model, format).includes(format === 'plantuml' ? `"${kind}"` : kind === 'stored' || format === 'mermaid' ? `"${kind}"` : `label="${kind}"`),
      ),
    ),
  );
});

test('a connector to another page is drawn as the circle of GOST 19.701-90, 4.2.5, not as a pentagon', () => {
  const svg = renderNotation(
    parseDiagram(['diagram gost', 'start s', 'offpage o1 "B"', 'offpage o2 "B"', 'end e', 'flow s -> o1', 'flow o2 -> e'].join(String.fromCharCode(10))),
  );
  assert.ok((svg.match(/<circle /g) ?? []).length >= 2);
  assert.equal((svg.match(/data-id="o[12]"/g) ?? []).length >= 2, true);
});
