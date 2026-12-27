import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { NOTATIONS, TEMPLATES, TEMPLATES_RU, parseDiagram } from '../../site/js/notations/index.js';
import { drawioShapesFile } from '../../site/js/utils/drawio-shapes.js';
import { importDiagramFile } from '../../site/js/utils/diagram-file-import.js';
import { drawioFile, serializeSvg, sizeOf } from '../../site/js/utils/exporters.js';
import { embeddedResult, encodeSource, signature } from '../../site/js/utils/embedded-source.js';

const window = new JSDOM('<body></body>').window;
const drawingOf = (source) => {
  window.document.body.innerHTML = NOTATIONS[parseDiagram(source).notation].render(parseDiagram(source));
  return { svg: window.document.querySelector('svg'), window };
};
const MODELS = [
  ...Object.entries(TEMPLATES).map(([key, source]) => [`${key} en`, source]),
  ...Object.entries(TEMPLATES_RU).map(([key, source]) => [`${key} ru`, source]),
];

test('every template (both languages) comes back from its own SVG and draw.io file with the same notation and code', async () => {
  assert.equal(MODELS.length, 76);
  for (const [name, source] of MODELS) {
    const { svg, window } = drawingOf(source);
    const notation = parseDiagram(source).notation;
    const fromSvg = await importDiagramFile(serializeSvg(svg, window, source));
    assert.deepEqual([fromSvg.ok, fromSvg.notation, fromSvg.code], [true, notation, source], `svg ${name}`);
    const shapes = drawioShapesFile({ title: 'T', svg, source, ...sizeOf(svg) });
    const fromShapes = await importDiagramFile(shapes);
    assert.deepEqual([fromShapes.ok, fromShapes.notation, fromShapes.code], [true, notation, source], `drawio ${name}`);
  }
});

test('a draw.io picture file keeps the code too; a file without the code is as before', async () => {
  const { svg, window } = drawingOf(TEMPLATES.bpmn);
  const picture = drawioFile({ title: 'T', svgText: serializeSvg(svg, window), source: TEMPLATES.bpmn, ...sizeOf(svg) });
  assert.equal((await importDiagramFile(picture)).code, TEMPLATES.bpmn);
  assert.equal((await importDiagramFile(drawioFile({ title: 'T', svgText: serializeSvg(svg, window), ...sizeOf(svg) }))).reason, 'no-structure');
  assert.equal((await importDiagramFile(serializeSvg(svg, window))).reason, 'no-structure');
  assert.doesNotMatch(drawioShapesFile({ title: 'T', svg, ...sizeOf(svg) }), /dslkit-source/);
});

test('shapes changed in draw.io win over the stored code', async () => {
  const { svg } = drawingOf(TEMPLATES.bpmn);
  const edited = drawioShapesFile({ title: 'T', svg, source: TEMPLATES.bpmn, ...sizeOf(svg) }).replace('value="Check order"', 'value="Changed label"');
  const result = await importDiagramFile(edited);
  assert.match(result.code, /Changed label/);
  assert.notEqual(result.code, TEMPLATES.bpmn);
});

test('a page without the mxfile wrapper, or a stored code that is damaged, is read from the shapes', async () => {
  const { svg } = drawingOf(TEMPLATES.bpmn);
  const file = drawioShapesFile({ title: 'T', svg, source: TEMPLATES.bpmn, ...sizeOf(svg) });
  const bare = file.slice(file.indexOf('<mxGraphModel'), file.indexOf('</diagram>'));
  assert.match((await importDiagramFile(bare)).code, /Check order/);
  const broken = file.replace(/dslkit-source="[^"]*"/, 'dslkit-source="not base64!"');
  assert.match((await importDiagramFile(broken)).code, /Check order/);
});

test('the stored code must be a diagram', () => {
  assert.equal(embeddedResult(undefined), null);
  assert.equal(embeddedResult(encodeSource('')), null);
  assert.equal(embeddedResult(encodeSource('nonsense')), null);
  assert.equal(embeddedResult('%%%'), null);
  assert.equal(embeddedResult(encodeSource(TEMPLATES.erd)).notation, 'erd');
  assert.notEqual(signature(['a'], 1), signature(['a'], 2));
  assert.equal(signature(['b', 'a'], 1), signature(['a', 'b'], 1));
});

test('labels edited in an exported SVG are not silently overwritten: the import warns, in both languages', async () => {
  const { svg, window } = drawingOf(TEMPLATES.bpmn);
  const file = serializeSvg(svg, window, TEMPLATES.bpmn);
  assert.deepEqual((await importDiagramFile(file)).warnings, []);
  const edited = file.replace('Check order', 'Check the order twice');
  const ru = await importDiagramFile(edited, { lang: 'ru' });
  assert.equal(ru.code, TEMPLATES.bpmn);
  assert.match(ru.warnings[0], /Подписи в SVG изменены/);
  assert.match((await importDiagramFile(edited, { lang: 'en' })).warnings[0], /labels in the SVG were changed/);
});
