import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inflateRawSync } from 'node:zlib';
import { JSDOM } from 'jsdom';
import { NOTATIONS, TEMPLATES, parseDiagram } from '../../site/js/notations/index.js';
import { vsdxFile } from '../../site/js/utils/vsdx-file.js';

const svgOf = (markup) => new JSDOM(`<body>${markup}</body>`).window.document.querySelector('svg');
const fromTemplate = (key) => vsdxFile({ title: 'T & <U>', svg: svgOf(NOTATIONS[key].render(parseDiagram(TEMPLATES[key]))), width: 1500, height: 600 });
// The archive stores its files without compression: read them by the headers.
const unzip = (bytes) => {
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  const files = {};
  let at = 0;
  while (view.getUint32(at, true) === 0x04034b50) {
    const size = view.getUint32(at + 18, true);
    const nameLength = view.getUint16(at + 26, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 30, at + 30 + nameLength));
    const body = bytes.subarray(at + 30 + nameLength, at + 30 + nameLength + size);
    files[name] = new TextDecoder().decode(view.getUint16(at + 8, true) === 8 ? inflateRawSync(body) : body);
    at += 30 + nameLength + size;
  }
  return files;
};
const count = (text, pattern) => (text.match(pattern) ?? []).length;

test('the package has the parts that Visio needs and every part is well formed XML', () => {
  const files = unzip(fromTemplate('bpmn'));
  assert.deepEqual(Object.keys(files), [
    '[Content_Types].xml',
    '_rels/.rels',
    'visio/document.xml',
    'visio/_rels/document.xml.rels',
    'visio/pages/pages.xml',
    'visio/pages/_rels/pages.xml.rels',
    'visio/pages/page1.xml',
  ]);
  for (const [name, text] of Object.entries(files)) {
    const document = new JSDOM(text, { contentType: 'text/xml' }).window.document;
    assert.equal(document.querySelector('parsererror'), null, name);
  }
  assert.match(files['visio/pages/pages.xml'], /Name="T &amp; &lt;U&gt;"/);
});

test('blocks become shapes with text and lines become connectors that are glued to the blocks', () => {
  const page = unzip(fromTemplate('bpmn'))['visio/pages/page1.xml'];
  assert.equal(count(page, /NameU="Block\.\d+"/g), 7);
  assert.equal(count(page, /NameU="Connector\.\d+"/g), 7);
  assert.match(page, /<Text>Check order<\/Text>/);
  assert.match(page, /T="Ellipse"/);
  assert.match(page, /<Connect FromSheet="\d+" FromCell="BeginX" ToSheet="\d+" ToCell="PinX"\/>/);
  assert.match(page, /EndArrow" V="4"/);
});

test('bent and curved lines, dashes, markers and captions are carried, unknown things fall back', () => {
  for (const key of ['dfd', 'erd', 'uml-class']) assert.ok(fromTemplate(key), key);
  const svg = svgOf(`<svg xmlns="http://www.w3.org/2000/svg">
    <g class="notation__node" data-cx="50" data-cy="30"><rect x="10" y="10" width="80" height="40" fill="#ffeecc" stroke="#123456"/><text x="50" y="35" fill="#111111">A</text></g>
    <g class="notation__node" data-cx="250" data-cy="30"><polygon points="230,30 250,10 270,30 250,50" fill="none"/><text x="250" y="30">D</text></g>
    <g class="notation__node" data-cx="150" data-cy="130"><circle cx="150" cy="130" r="10"/></g>
    <g class="notation__node" data-cx="300" data-cy="200"><polygon points="1,2,3"/></g>
    <g class="notation__node" data-cx="400" data-cy="260"></g>
    <path class="notation__edge" d="M90 30 L230 30" marker-end="url(#m-diamond)" marker-start="url(#m-unknown)" stroke="#ff0000" stroke-dasharray="4"/><text>yes</text>
    <path class="notation__edge" d="M50 50 L50 130 L150 130" marker-end="url(#m-arrow)"/>
    <path class="notation__edge" d="M500 500 L600 500"/>
    <path class="notation__edge" d="M0 0"/>
    <path class="notation__edge" d="M5 5 L5 5"/>
  </svg>`);
  const page = unzip(vsdxFile({ title: '', svg, width: 100, height: 100 }))['visio/pages/page1.xml'];
  assert.equal(count(page, /NameU="Block\./g), 5);
  assert.match(page, /<Text>yes<\/Text>/);
  assert.match(page, /LinePattern" V="2"/);
  assert.match(page, /BeginArrow" V="4"/);
  assert.match(page, /EndArrow" V="10"/);
  assert.match(page, /FillForegnd" V="#ffeecc"/);
  assert.match(page, /T="LineTo" IX="4"/);
  assert.equal(count(page, /<Connect /g), 2, 'only the glued ends are tied');
  assert.match(unzip(vsdxFile({ title: '', svg, width: 1, height: 1 }))['visio/pages/pages.xml'], /Name="Diagram"/);
});

test('a drawing without blocks gives no file and a diagram without lines has no glue', () => {
  assert.equal(vsdxFile({ title: 'x', svg: svgOf('<svg><rect width="5" height="5"/></svg>'), width: 5, height: 5 }), null);
  const lone = svgOf('<svg><g class="notation__node" data-cx="5" data-cy="5"><rect x="0" y="0" width="10" height="10"/></g></svg>');
  assert.doesNotMatch(unzip(vsdxFile({ title: 'x', svg: lone, width: 10, height: 10 }))['visio/pages/page1.xml'], /<Connects>/);
});
