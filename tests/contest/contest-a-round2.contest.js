// Contest A, round 2 (draw.io / Visio import, text round trips, export escaping): tests that FAIL on the current code.
// They are not matched by the `*.test.js` glob of `npm test`; the optional workflow `contest-a-round2.yml` runs them with `node --test tests/contest/contest-a-round2.contest.js`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { importDiagram } from '../../site/js/utils/import-diagram.js';
import { importDiagramFile, vsdxToXml } from '../../site/js/utils/diagram-file-import.js';
import { exportText } from '../../site/js/export/text-formats.js';
import { escapeXml } from '../../site/js/utils/drawio-shapes.js';
import { zipFiles } from '../../site/js/utils/zip-writer.js';

const GOST = 'diagram gost "T"\nstart s "Start"\nprocess p "Work"\nend e "End"\nflow s -> p\nflow p -> e';
const drawio = (cells, pages = 1) =>
  `<mxfile>${Array.from({ length: pages }, (_, n) => `<diagram name="P${n + 1}"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells(n + 1)}</root></mxGraphModel></diagram>`).join('')}</mxfile>`;
const box = (id, value, style = '') =>
  `<mxCell id="${id}" value="${value}" style="${style}" vertex="1" parent="1"><mxGeometry x="0" y="0" width="80" height="40" as="geometry"/></mxCell>`;

test('B1: a draw.io file with two pages does not lose the second page silently', async () => {
  const file = drawio((n) => `${box(`a${n}`, `Page${n}A`)}${box(`b${n}`, `Page${n}B`)}`, 2);
  const result = await importDiagramFile(file, { format: 'drawio' });
  assert.equal(result.ok, true);
  const kept = result.code.includes('Page2A') || result.warnings.length > 0;
  assert.equal(kept, true, JSON.stringify(result));
});

test('B2: a plain (not html=1) draw.io label with < and > keeps its text', async () => {
  const result = await importDiagramFile(drawio(() => box('a', 'a &lt; b and c &gt; d')), { format: 'drawio' });
  assert.equal(result.ok, true);
  assert.match(result.code, /a < b and c > d/, result.code);
});

test('B3: a draw.io line with arrows on both ends gives two edges', async () => {
  const file = drawio(() => `${box('a', 'A')}${box('b', 'B')}<mxCell id="e" edge="1" source="a" target="b" style="startArrow=classic;endArrow=classic" parent="1"/>`);
  const result = await importDiagramFile(file, { format: 'drawio' });
  assert.equal(result.ok, true);
  assert.equal((result.code.match(/^edge /gm) ?? []).length, 2, result.code);
});

test('B4: a Mermaid file edited after the export is read as edited, not as the stored code', () => {
  const out = exportText(GOST, 'mermaid');
  assert.equal(out.ok, true);
  const edited = out.text.replace('"Work"', '"EDITED"');
  assert.ok(edited.includes('EDITED'));
  const imported = importDiagram(edited);
  assert.equal(imported.ok, true);
  assert.ok(imported.dsl.includes('EDITED'), imported.dsl);
});

test('B5: a large diagram exported to Mermaid imports back (the stored code is read before the size limit)', () => {
  const steps = Array.from({ length: 4000 }, (_, i) => `process p${i} "Step number ${i}"`).join('\n');
  const flows = Array.from({ length: 4000 }, (_, i) => `flow ${i ? `p${i - 1}` : 's'} -> p${i}`).join('\n');
  const out = exportText(`diagram gost "T"\nstart s "Start"\n${steps}\nend e "End"\n${flows}\nflow p3999 -> e`, 'mermaid');
  assert.equal(out.ok, true);
  const imported = importDiagram(out.text);
  assert.equal(imported.ok, true, JSON.stringify(imported));
});

test('B6: escapeXml removes characters that XML 1.0 forbids (draw.io and Visio exports stay well formed)', () => {
  // eslint-disable-next-line no-control-regex
  assert.doesNotMatch(escapeXml('a\u0001b\u000Bc'), /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/);
});

test('B7: escapeXml keeps a tab and a lone carriage return of an attribute value', () => {
  // An XML parser turns a raw tab or CR in an attribute into a space; they must be written as character references.
  assert.doesNotMatch(escapeXml('a\tb\rc'), /[\t\r]/);
});

test('B8: a .vsdx with pages listed as page10, page2, page1 reads page1 first', async () => {
  const page = (text) => `<PageContents><Shapes><Shape ID="1" NameU="Process"><Text>${text}</Text></Shape></Shapes></PageContents>`;
  const bytes = zipFiles([
    { name: 'visio/pages/page10.xml', data: page('TENTH') },
    { name: 'visio/pages/page2.xml', data: page('SECOND') },
    { name: 'visio/pages/page1.xml', data: page('FIRST') },
  ]);
  assert.match(await vsdxToXml(bytes), /FIRST/);
});

test('B9: a Mermaid class export keeps a generic attribute type (List<int>) readable', () => {
  const out = exportText('diagram uml class "c"\nclass A {\n  items: List<int>\n}\nclass B\nA --> B', 'mermaid');
  assert.equal(out.ok, true);
  assert.doesNotMatch(out.text, /List_int_/, out.text);
});
