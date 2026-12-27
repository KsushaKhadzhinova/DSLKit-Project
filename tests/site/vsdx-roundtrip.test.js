import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { NOTATIONS, TEMPLATES, parseDiagram } from '../../site/js/notations/index.js';
import { importDiagramFile, vsdxToXml } from '../../site/js/utils/diagram-file-import.js';
import { vsdxFile } from '../../site/js/utils/vsdx-file.js';

const svgOf = (markup) => new JSDOM(`<body>${markup}</body>`).window.document.querySelector('svg');
const roundTrip = async (key) => {
  const svg = svgOf(NOTATIONS[key].render(parseDiagram(TEMPLATES[key])));
  const xml = await vsdxToXml(vsdxFile({ title: 'T', svg, width: 1500, height: 600 }));
  return importDiagramFile(xml, { fileName: 'T.vsdx' });
};

test('a diagram exported to Visio is read back with its blocks and with the lines, glued or free', async () => {
  const result = await roundTrip('bpmn');
  assert.equal(result.ok, true);
  for (const label of ['Check order', 'Ship goods', 'Notify customer']) assert.match(result.code, new RegExp(label));
  assert.equal(result.code.match(/->/g).length, 7, 'every line of the diagram comes back, and no line turns into a block');
});

test('a free line whose end is not in a block, or a line without outline, is dropped', async () => {
  const page = (line) => `<PageContents xmlns="x"><Shapes>
    <Shape ID="1" NameU="Block.1"><Cell N="PinX" V="1"/><Cell N="PinY" V="1"/><Cell N="Width" V="1"/><Cell N="Height" V="1"/><Text>A</Text></Shape>
    <Shape ID="2" NameU="Block.2"><Cell N="PinX" V="5"/><Cell N="PinY" V="1"/><Cell N="Width" V="1"/><Cell N="Height" V="1"/><Text>B</Text></Shape>
    ${line}</Shapes></PageContents>`;
  const line = (rows) =>
    `<Shape ID="3" NameU="Connector.3"><Cell N="PinX" V="3"/><Cell N="PinY" V="1"/><Cell N="LocPinX" V="2"/><Cell N="LocPinY" V="0"/><Section N="Geometry">${rows}</Section></Shape>`;
  const row = (x, y) => `<Row T="LineTo"><Cell N="X" V="${x}"/><Cell N="Y" V="${y}"/></Row>`;
  const joined = await importDiagramFile(page(line(`${row(0, 0)}${row(4, 0)}`)), { fileName: 'a.vsdx', format: 'visio' });
  assert.match(joined.code, /->/);
  for (const rows of [`${row(0, 0)}${row(9, 0)}`, row(0, 0), '']) {
    const dropped = await importDiagramFile(page(line(rows)), { fileName: 'a.vsdx', format: 'visio' });
    assert.doesNotMatch(dropped.code ?? '', /->/);
  }
  const bare = await importDiagramFile(page('<Shape ID="3" NameU="Connector.3"/>'), { fileName: 'a.vsdx', format: 'visio' });
  assert.doesNotMatch(bare.code ?? '', /->/);
});
