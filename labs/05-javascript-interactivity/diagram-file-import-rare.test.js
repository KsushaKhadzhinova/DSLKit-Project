import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emitModel, importDiagramFile } from '../../site/js/utils/diagram-file-import.js';

const run = async (text, options) => importDiagramFile(text, options);

test('rare shapes of the inputs are read without a crash', async () => {
  const node = (id, kind) => [id, { id, label: '', kind }];
  const mid = emitModel(
    {
      hint: null,
      title: '',
      warnings: [],
      edges: [
        { from: 'a', to: 'b', label: '', directed: true },
        { from: 'b', to: 'c', label: '', directed: true },
      ],
      nodes: new Map([node('a', 'terminal'), node('b', 'terminal'), node('c', 'terminal')]),
    },
    'en',
  );
  assert.match(mid.code, /^process b$/m);
  assert.equal(
    (
      await run(
        '<mxGraphModel><root><object id="v" value="V"><mxCell vertex="1" parent="1"/></object><object id="w"><mxCell vertex="1" parent="1"/></object></root></mxGraphModel>',
      )
    ).ok,
    true,
  );
  assert.equal((await run('<mxfile/>')).reason, 'no-structure');
  const cy = await run(
    JSON.stringify({ elements: { nodes: [{ data: { id: 'p' }, position: { x: 3, y: 4 } }], edges: [{ data: { source: { key: 'p' }, target: 'p' } }] } }),
  );
  assert.match(cy.code, /edge p -> p/);
  assert.equal((await run(JSON.stringify({ nodes: [null, { id: 'x' }], edges: [null] }))).ok, true);
  assert.equal((await run(JSON.stringify({ pages: [{ shapes: [{ id: 's' }] }] }))).ok, true);
  const bounds = await run(
    '<bpmn:definitions xmlns:bpmn="x"><bpmn:startEvent id="a"/><bpmndi:BPMNShape bpmnElement="a"><dc:Bounds x="1" y="2"/></bpmndi:BPMNShape></bpmn:definitions>',
    { format: 'bpmn' },
  );
  assert.match(bounds.code, /^start a pos=100x100$/m);
  const named = await run(
    '<xmi:XMI xmlns:xmi="x"><packagedElement xmi:type="uml:Class" xmi:id="a" name="&lt;i&gt;&lt;/i&gt;"><ownedAttribute association="r" type="a"/></packagedElement></xmi:XMI>',
  );
  assert.match(named.code, /^C --> C$/m);
  assert.equal((await run('<graphml><key id="k"/><graph><node id="1"/></graph></graphml>')).ok, true);
  const page =
    '<PageContents><Shapes><Shape ID="1"><Cell N="PinX">5</Cell><Cell N="PinY" V="1"/><Text>A</Text></Shape><Shape ID="2"/><Shape ID="3"/></Shapes><Connects><Connect FromSheet="3" ToSheet="1"/><Connect FromSheet="3" ToSheet="2" FromCell="EndX"/></Connects></PageContents>';
  assert.equal((await run(page)).ok, true);
  assert.equal((await run('', { fileName: 'a.csv' })).reason, 'no-structure');
  assert.equal((await run('digraph { a [x= ', { format: 'dot' })).ok, true);
});

test('nested tags in a label leave no tag behind after the clean-up', async () => {
  const { cleanLabel } = await import('../../site/js/utils/diagram-file-import.js');
  assert.equal(cleanLabel('a<scr<b>ipt>b'), 'ab');
  assert.equal(cleanLabel('plain'), 'plain');
});

test('draw.io: a file with too many cells is refused with a message (ru, en)', async () => {
  const cells = Array.from(
    { length: 5001 },
    (_, i) => `<mxCell id="c${i + 2}" value="n" vertex="1" parent="1"><mxGeometry x="0" y="0" width="10" height="10" as="geometry"/></mxCell>`,
  ).join('');
  const xml = `<mxfile><diagram><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells}</root></mxGraphModel></diagram></mxfile>`;
  const ru = await importDiagramFile(xml, { fileName: 'a.drawio', lang: 'ru' });
  assert.match(JSON.stringify(ru), /больше 5000 ячеек/);
  const en = await importDiagramFile(xml, { fileName: 'a.drawio', lang: 'en' });
  assert.match(JSON.stringify(en), /more than 5000 cells/);
});

test('draw.io: a compressed bomb is refused at the unpacked-size cap', async () => {
  const inflate = async () => {
    throw Object.assign(new Error('inflate limit'), { code: 'inflate-limit' });
  };
  const xml = '<mxfile><diagram>QUJD</diagram></mxfile>';
  const out = await importDiagramFile(xml, { fileName: 'a.drawio', lang: 'en', inflate });
  assert.match(JSON.stringify(out), /larger than 8 MB/);
});
