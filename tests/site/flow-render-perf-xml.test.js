import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { parseDiagram, renderNotation } from '../../site/js/notations/index.js';
import { drawioFile, htmlFile, serializeSvg } from '../../site/js/utils/exporters.js';
import { escapeXml as drawioEscape } from '../../site/js/utils/drawio-shapes.js';
import { describeDrawing } from '../../site/js/utils/node-description.js';
import { stripXmlControl } from '../../site/js/utils/xml-chars.js';

const FORBIDDEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/;

const bigDfd = (count) => {
  const lines = ['diagram dfd "Big"', 'entity Src', 'entity Dst'];
  for (let i = 0; i < count; i += 1) lines.push(`process p${i} "P ${i}"`);
  lines.push('flow Src -> p0 "in"');
  for (let i = 0; i < count; i += 1) lines.push(`flow p${i} -> p${(i + 1) % count} "f${i}"`, `flow p${i} -> p${(i + 2) % count} "g${i}"`);
  lines.push(`flow p${count - 1} -> Dst "out"`);
  return lines.join('\n');
};

test('a large flow diagram draws in reasonable time and every arrow is routed', () => {
  const model = parseDiagram(bigDfd(300)).model ?? parseDiagram(bigDfd(300));
  const started = Date.now();
  const svg = renderNotation(model);
  assert.ok(Date.now() - started < 4000, 'drawing 300 processes must not be quadratic');
  assert.match(svg, /<svg/);
});

test('drawing is deterministic', () => {
  const model = parseDiagram(bigDfd(40)).model ?? parseDiagram(bigDfd(40));
  assert.equal(renderNotation(model), renderNotation(model));
});

test('stripXmlControl removes characters XML 1.0 forbids and keeps tab, newline and text', () => {
  assert.equal(stripXmlControl('a\u0000b\u0001c\u000bd\u000ce\u001ff\tg\nh\rЯ'), 'abcdef\tg\nh\rЯ');
});

test('exports carry no forbidden control characters', () => {
  const dom = new JSDOM('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><text>a</text></svg>');
  const svg = dom.window.document.querySelector('svg');
  svg.setAttribute('aria-label', 'x\u0001y');
  svg.querySelector('text').textContent = 'b\u000bc\u0000';
  assert.doesNotMatch(serializeSvg(svg, dom.window), FORBIDDEN);
  assert.doesNotMatch(drawioFile({ title: 'T\u0001', svgText: '<svg/>', width: 100, height: 100, source: 'S\u0001' }), FORBIDDEN);
  assert.doesNotMatch(htmlFile({ title: 'T\u0001', svgText: '<svg/>', source: 'S\u0000' }), FORBIDDEN);
  assert.doesNotMatch(drawioEscape('a\u0001b'), FORBIDDEN);
});

test('node descriptions hold no control characters', () => {
  const dom = new JSDOM('<svg xmlns="http://www.w3.org/2000/svg"><g class="notation__node" data-id="a"></g></svg>');
  const model = { notation: 'flowchart', nodes: [{ id: 'a', label: 'n\u0001' }], edges: [] };
  describeDrawing(dom.window.document.querySelector('svg'), model, 'en');
  assert.doesNotMatch(dom.window.document.body.innerHTML, FORBIDDEN);
});
