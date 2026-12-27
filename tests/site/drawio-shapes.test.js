import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { NOTATIONS, TEMPLATES, parseDiagram } from '../../site/js/notations/index.js';
import { drawioShapesFile } from '../../site/js/utils/drawio-shapes.js';

const svgOf = (markup) => new JSDOM(`<body>${markup}</body>`).window.document.querySelector('svg');
const fromTemplate = (key) => drawioShapesFile({ title: 'T', svg: svgOf(NOTATIONS[key].render(parseDiagram(TEMPLATES[key]))), width: 500, height: 300 });
const count = (text, pattern) => (text.match(pattern) ?? []).length;

test('a BPMN drawing becomes shapes and connectors with the right kinds', () => {
  const file = fromTemplate('bpmn');
  assert.match(file, /^<\?xml/);
  assert.match(file, /<diagram id="dslkit-1" name="T">/);
  assert.equal(count(file, /vertex="1"/g), 7);
  assert.equal(count(file, /edge="1"/g), 7);
  assert.match(file, /style="ellipse;/);
  assert.match(file, /style="rhombus;/);
  assert.match(file, /style="rounded=1;/);
  assert.match(file, /value="Check order"/);
  assert.match(file, /source="n\d+" target="n\d+"/);
  assert.match(file, /verticalLabelPosition=bottom/);
});

test('straight lines made of H and V commands and curved ones keep their ends and bends', () => {
  const dfd = fromTemplate('dfd');
  assert.equal(count(dfd, /edge="1"/g), 6);
  assert.match(dfd, /<mxPoint x="\d+" y="\d+" as="sourcePoint"\/>/);
  const erd = fromTemplate('erd');
  assert.match(erd, /<Array as="points">/);
  assert.match(erd, /endArrow=ERmany|startArrow=ERmany|ERone/);
});

test('markers, dashes and captions of a line are carried; unknown things fall back to sensible defaults', () => {
  const svg = svgOf(`<svg xmlns="http://www.w3.org/2000/svg">
    <g class="notation__node" data-cx="50" data-cy="30"><rect x="10" y="10" width="80" height="40" fill="#ffeecc" stroke="#123456"/><text x="50" y="35" fill="#111111">A &amp; B</text></g>
    <g class="notation__node" data-cx="250" data-cy="30"><polygon points="230,30 250,10 270,30 250,50" fill="none"/><text x="250" y="30">D</text></g>
    <g class="notation__node" data-cx="150" data-cy="130"><circle cx="150" cy="130" r="10"/><path d="M0 0"/><line x1="0" y1="0" x2="1" y2="1"/></g>
    <g class="notation__node" data-cx="300" data-cy="200"><polygon/><path/><ellipse cx="5" cy="5" rx="0" ry="0"/><ellipse cx="1" cy="1"/></g>
    <g class="notation__node" data-cx="400" data-cy="260"><polygon points="380,280 400,240 420,280"/></g>
    <g class="notation__node" data-cx="60" data-cy="260"><path d="M10 250H70V270Z"/><text x="40" y="262">P</text></g>
    <path class="notation__edge" d="M90 30L230 30" stroke-dasharray="6 4" marker-end="url(#m-open)" marker-start="url(#m-diamond-filled)"/><text>to D</text>
    <path class="notation__edge" d="M50 50Q60 90 150 120" marker-end="url(#m-weird)"/>
    <path class="notation__edge" d="M500 500L510 510" marker-end="url(foo)"/>
    <path class="notation__edge" d="M5 5"/><path class="notation__edge" d="M1 1Q2 2 3 3C4 4 5 5 6 6 7 7 8 8"/>
    <path class="notation__edge" marker-end="url(#m-arrow)"/>
  </svg>`);
  const file = drawioShapesFile({ title: '', svg, width: 400, height: 300 });
  assert.match(file, /name="Diagram"/);
  assert.match(file, /value="A &amp; B"/);
  assert.match(file, /fillColor=#ffeecc;strokeColor=#123456;fontColor=#111111/);
  assert.match(file, /style="rhombus;/);
  assert.match(file, /style="ellipse;/);
  assert.match(file, /dashed=1;endArrow=open;endFill=0;startArrow=diamond;startFill=1/);
  assert.match(file, /value="to D"/);
  assert.match(file, /endArrow=classic;endFill=1;startArrow=none/);
  assert.match(file, /endArrow=none;startArrow=none/);
  assert.equal(count(file, /edge="1"/g), 4);
  assert.match(file, /width="80" height="40"/);
});

test('a drawing without blocks has no shapes to export', () => {
  assert.equal(
    drawioShapesFile({ title: 'x', svg: svgOf('<svg xmlns="http://www.w3.org/2000/svg"><rect width="5" height="5"/></svg>'), width: 5, height: 5 }),
    null,
  );
});
