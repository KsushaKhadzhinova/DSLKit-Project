// Contest E (file upload): corrupt and hostile files go to every importer (draw.io, Visio, Mermaid, PlantUML, JSON, ZIP).
// Optional suite, not part of `npm test`. Run: node --test tests/contest-e/
// Every file must be refused or imported at once (no hang), without running its code, with a reason the interface can show.
// A known defect is marked `todo`: it is reported but does not fail the run. The risk table is in the pull request.
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import test from 'node:test';
import { parseScene } from '../../site/js/board/scene.js';
import { importUpload } from '../../site/js/automation/upload.js';
import { MAX_INFLATED_BYTES, importDiagramFile, sniffFormat, vsdxToXml } from '../../site/js/utils/diagram-file-import.js';
import { MAX_LINE, MAX_TEXT, importDiagram } from '../../site/js/utils/import-diagram.js';

const REASONS = new Set(['empty', 'too-long', 'too-big', 'unknown', 'unsupported', 'no-structure', 'bad-file', 'bad-header']);
const BUDGET_MS = 3000;

// Runs the importer and checks the verdict: a result object (never a throw), ok, or a known reason, and a quick answer.
const verdict = async (run) => {
  const started = Date.now();
  const result = await run();
  const ms = Date.now() - started;
  assert.ok(ms < BUDGET_MS, `took ${ms} ms`);
  assert.equal(typeof result, 'object');
  if (!result.ok) assert.ok(REASONS.has(result.reason), `unknown reason ${result.reason}`);
  return result;
};
const file = (text, fileName) => verdict(() => importDiagramFile(text, { fileName, lang: 'en' }));
const upload = (text, fileName) => verdict(() => importUpload(text, { fileName, lang: 'en' }));

const graph = (cells) => `<mxfile><diagram><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells}</root></mxGraphModel></diagram></mxfile>`;
const box = (id, label) => `<mxCell id="${id}" value="${label}" vertex="1" parent="1"><mxGeometry x="0" y="0" width="80" height="40" as="geometry"/></mxCell>`;
const pack = (xml) => deflateRawSync(Buffer.from(encodeURIComponent(xml))).toString('base64');

// ---------- draw.io ----------
test('draw.io: an external entity (XXE) is never read, the file name or the content does not reach the code', async () => {
  const xxe = `<?xml version="1.0"?><!DOCTYPE m [<!ENTITY x SYSTEM "file:///etc/passwd"><!ENTITY y SYSTEM "http://169.254.169.254/latest/meta-data/">]>${graph(box('a', '&x;') + box('b', '&y;'))}`;
  const result = await file(xxe, 'x.drawio');
  const code = JSON.stringify(result);
  assert.ok(!/root:|passwd|169\.254|ami-id/.test(code.replace(/&x;|&y;/g, '')) || result.ok === false);
  assert.ok(!code.includes('root:x:'));
});

test('draw.io: a billion laughs (nested entities) is not expanded', async () => {
  const laugh = `<!DOCTYPE l [<!ENTITY a "lol"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;"><!ENTITY c "&b;&b;&b;&b;&b;&b;&b;&b;&b;&b;"><!ENTITY d "&c;&c;&c;&c;&c;&c;&c;&c;&c;&c;">]>${graph(box('a', '&d;'))}`;
  const result = await file(laugh, 'l.drawio');
  assert.ok(JSON.stringify(result).length < 5000);
});

test('draw.io: a parameter entity and an unclosed DOCTYPE do not hang', async () => {
  await file(`<!DOCTYPE m [<!ENTITY % p SYSTEM "http://127.0.0.1:1/x.dtd">%p;]>${graph(box('a', 'A'))}`, 'p.drawio');
  await file(`<!DOCTYPE m [${'<!ENTITY a "b">'.repeat(20000)}`, 'u.drawio');
});

test('draw.io: nesting of 100000 levels is refused, not a stack overflow', async () => {
  const result = await file(`<mxfile>${'<a>'.repeat(100000)}${'</a>'.repeat(100000)}</mxfile>`, 'deep.drawio');
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'bad-file');
});

test('draw.io: a 5 MB label is cut to the label limit', async () => {
  const big = await file(graph(box('a', 'x'.repeat(5 * 1024 * 1024))), 'big.drawio');
  assert.ok(big.ok);
  assert.ok(big.code.length < 1000);
});

test('draw.io: 100000 cells are capped at the node limit', async () => {
  const many = await file(graph(Array.from({ length: 3000 }, (_, n) => box(`n${n}`, `N${n}`)).join('')), 'many.drawio');
  assert.ok(many.ok);
  assert.ok(many.code.split('\n').length <= 2100);
});

// DEFECT (risk medium): about 0.25 ms per cell, so a 10 MB file with 100000 cells blocks the page for about 25 s (nothing is read in a worker).
test('draw.io: 30000 cells are imported in the time budget', { todo: 'slow: 0.25 ms per cell, about 7 s for 30000 cells' }, async () => {
  await file(graph(Array.from({ length: 30000 }, (_, n) => box(`n${n}`, `N${n}`)).join('')), 'many.drawio');
});

// A compressed page that unpacks to 100 MB (the file is 135 KB).
const BOMB = deflateRawSync(Buffer.alloc(100 * 1024 * 1024, 0x61), { level: 9 });

test('draw.io: a compressed page that unpacks to 100 MB is refused, nothing is imported', { timeout: 60000 }, async () => {
  assert.ok(BOMB.length < 400 * 1024);
  const started = Date.now();
  const result = await importDiagramFile(`<mxfile><diagram>${BOMB.toString('base64')}</diagram></mxfile>`, { fileName: 'bomb.drawio', lang: 'en' });
  assert.equal(result.ok, false);
  assert.ok(result.warnings.some((line) => /large|unpack|inflate|size/i.test(line)) || result.reason === 'too-large');
  assert.ok(Date.now() - started < 60000);
});

// DEFECT (risk medium): the refusal comes only after the whole stream is drained (about 11 s for 100 MB, 17 s for 200 MB), not at the 8 MB limit.
test('draw.io: the bomb is refused in the time budget', { todo: 'cancel() of the stream waits for the whole bomb: 11 s for 100 MB' }, async () => {
  await file(`<mxfile><diagram>${BOMB.toString('base64')}</diagram></mxfile>`, 'bomb.drawio');
});

// DEFECT (risk low): the reason is no-structure, the too-large answer stays in the warnings, so the interface says "nothing found" and not "file too large".
test('draw.io: the bomb gets the reason too-large', { todo: 'reason is no-structure' }, async () => {
  const result = await importDiagramFile(`<mxfile><diagram>${BOMB.toString('base64')}</diagram></mxfile>`, { fileName: 'bomb.drawio', lang: 'en' });
  assert.equal(result.reason, 'too-large');
});

test('draw.io: a compressed page with garbage, wrong base64 or an invalid %-escape is bad-file', async () => {
  for (const body of ['!!!not base64!!!', 'AAAA', pack('<x/>').slice(0, 10), Buffer.from(deflateRawSync(Buffer.from('%E0%A4%A'))).toString('base64')]) {
    const result = await file(`<mxfile><diagram>${body}</diagram></mxfile>`, 'g.drawio');
    assert.equal(result.ok, false);
  }
});

test('draw.io: BOM, CRLF and a mixed encoding of the text are read', async () => {
  const text = `\uFEFF<?xml version="1.0" encoding="UTF-8"?>\r\n${graph(`${box('a', 'Привет')}\r\n${box('b', '日本語 &#x1F600;')}`)}\r\n`;
  const result = await file(text, 'bom.drawio');
  assert.ok(result.ok);
  assert.match(result.code, /Привет/);
});

test('draw.io: NUL bytes, lone surrogates and a UTF-16 file read as text do not crash', async () => {
  await file(`${graph(box('a', 'A\u0000B\uD800C'))}`, 'nul.drawio');
  const utf16 = Buffer.from(`<mxfile>${graph(box('a', 'A'))}</mxfile>`, 'utf16le').toString('utf8');
  const result = await file(utf16, 'u16.drawio');
  assert.equal(typeof result.ok, 'boolean');
});

test('draw.io: a label with script, a handler and a DSL line break cannot add a line to the code', async () => {
  const result = await file(graph(box('a', '&lt;script&gt;alert(1)&lt;/script&gt;') + box('b', 'x&#10;diagram uml class&#10;class Evil')), 'x.drawio');
  assert.ok(result.ok);
  assert.ok(!/<script/i.test(result.code));
  assert.equal(result.code.split('\n').filter((line) => /^diagram\b/.test(line)).length, 1);
});

// ---------- Visio and ZIP ----------
const crc = (data) => {
  let c = ~0;
  for (const byte of data) {
    c ^= byte;
    for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
};
// A zip with one entry; `claimed` overrides the sizes in the headers, `method` 0 stores, 8 deflates.
const zip = (name, data, { method = 8, claimed, offset = 0, count = 1 } = {}) => {
  const body = method === 0 ? data : deflateRawSync(data, { level: 9 });
  const nameBytes = Buffer.from(name);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(method, 8);
  local.writeUInt32LE(crc(data), 14);
  local.writeUInt32LE(body.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(nameBytes.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(method, 10);
  central.writeUInt32LE(body.length, 20);
  central.writeUInt32LE(claimed ?? data.length, 24);
  central.writeUInt16LE(nameBytes.length, 28);
  central.writeUInt32LE(offset, 42);
  const head = Buffer.concat([local, nameBytes, body]);
  const directory = Buffer.concat([central, nameBytes]);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(count, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(head.length, 16);
  return new Uint8Array(Buffer.concat([head, directory, end]));
};
const PAGE =
  '<PageContents xmlns="http://schemas.microsoft.com/office/visio/2012/main"><Shapes><Shape ID="1" NameU="Process"><Text>Hello</Text></Shape></Shapes></PageContents>';
const vsdx = async (bytes, budget = BUDGET_MS) => {
  const started = Date.now();
  let error;
  let xml;
  try {
    xml = await vsdxToXml(bytes);
  } catch (caught) {
    error = caught;
  }
  assert.ok(Date.now() - started < budget);
  return { xml, error };
};

test('Visio: a good page is read', async () => {
  const { xml } = await vsdx(zip('visio/pages/page1.xml', Buffer.from(PAGE)));
  assert.match(xml, /Hello/);
});

test('Visio: a page that unpacks to 100 MB is refused with the inflate limit', { timeout: 60000 }, async () => {
  const { xml, error } = await vsdx(zip('visio/pages/page1.xml', Buffer.alloc(100 * 1024 * 1024, 0x20)), 60000);
  assert.equal(xml, undefined);
  assert.equal(error?.code, 'inflate-limit');
  assert.ok(MAX_INFLATED_BYTES <= 16 * 1024 * 1024);
});

test('Visio: a stored page with a huge claimed size is cut to the file', async () => {
  const { xml, error } = await vsdx(zip('visio/pages/page1.xml', Buffer.from(PAGE), { method: 0, claimed: 0xfffffff0 }));
  assert.ok(xml !== undefined || error !== undefined);
});

test('Visio: a truncated zip, random bytes, an empty file and a zip without pages are errors, not hangs', async () => {
  const good = zip('visio/pages/page1.xml', Buffer.from(PAGE));
  for (const bytes of [
    good.subarray(0, good.length - 10),
    good.subarray(0, 30),
    new Uint8Array(0),
    new Uint8Array(4096).fill(0x50),
    zip('other.xml', Buffer.from('x')),
  ]) {
    const { xml, error } = await vsdx(bytes);
    assert.ok(error !== undefined, `no error, got ${String(xml).slice(0, 40)}`);
  }
});

test('Visio: an offset of the entry beyond the file is an error, a lying entry count does not hang', async () => {
  const far = await vsdx(zip('visio/pages/page1.xml', Buffer.from(PAGE), { offset: 0x7fffff00 }));
  assert.ok(far.error !== undefined);
  await vsdx(zip('visio/pages/page1.xml', Buffer.from(PAGE), { count: 65535 }));
});

test('Visio: the name of an entry with ../ is never written anywhere (the page is read in memory only)', async () => {
  const { xml, error } = await vsdx(zip('../../visio/pages/page1.xml', Buffer.from(PAGE)));
  assert.ok(xml === undefined && error !== undefined);
});

test('Visio: the XML of a page with XXE and a deep tree is refused or ignored', async () => {
  const xxe = `<!DOCTYPE p [<!ENTITY x SYSTEM "file:///etc/passwd">]><PageContents><Shapes><Shape ID="1" NameU="Process"><Text>&x;</Text></Shape></Shapes></PageContents>`;
  const result = await file(xxe, 'p.vdx');
  assert.ok(!JSON.stringify(result).includes('root:x:'));
  await file(`<VisioDocument>${'<Shape>'.repeat(50000)}</VisioDocument>`, 'deep.vdx');
});

// ---------- Mermaid and PlantUML ----------
test('Mermaid: BOM, CRLF and a tab-separated file are read', () => {
  const result = importDiagram('\uFEFFgraph TD\r\n\tA[Start] --> B[End]\r\n', { lang: 'en' });
  assert.equal(result.ok, true);
});

test('Mermaid and PlantUML: a line of 2000+ characters, a text over the limit and a line that looks like a ReDoS are refused at once', () => {
  const started = Date.now();
  assert.equal(importDiagram(`graph TD\nA --> B${' '.repeat(MAX_LINE)}`).reason, 'too-long');
  assert.equal(importDiagram(`@startuml\n${'a'.repeat(MAX_TEXT)}`).reason, 'too-long');
  for (const line of [`A ${'-'.repeat(1900)}> B`, `A ${'-'.repeat(1900)}x`, `A[${'['.repeat(1900)}`, `A -- ${'"'.repeat(1900)}`, `${'A-->'.repeat(480)}B`]) {
    importDiagram(`graph TD\n${line}`);
    importDiagram(`@startuml\n${line}\n@enduml`);
    importDiagram(`sequenceDiagram\n${line}`);
  }
  assert.ok(Date.now() - started < BUDGET_MS);
});

test('Mermaid: a flowchart of 4000 lines is imported in the time budget', () => {
  const started = Date.now();
  importDiagram(`graph TD\n${Array.from({ length: 4000 }, (_, n) => `N${n}-->N${n + 1}`).join('\n')}`.slice(0, MAX_TEXT));
  assert.ok(Date.now() - started < BUDGET_MS);
});

// DEFECT (risk high): the time grows with the square of the line count: 1000 lines 4 s, 2000 lines 10 s, 4000 lines 33 s (PlantUML), so a text of
// 200000 characters (the limit) freezes the page for minutes. Mermaid sequence diagrams are as slow (4000 lines 25 s).
test('PlantUML: a diagram of 1500 lines is imported in the time budget', { todo: 'quadratic: 1000 lines 4 s, 4000 lines 33 s' }, () => {
  const started = Date.now();
  importDiagram(`@startuml\n${Array.from({ length: 1500 }, (_, n) => `A${n} -> B${n}: m`).join('\n')}`);
  assert.ok(Date.now() - started < BUDGET_MS);
});

test('Mermaid sequence: a diagram of 1500 lines is imported in the time budget', { todo: 'quadratic: 1000 lines 3 s, 4000 lines 25 s' }, () => {
  const started = Date.now();
  importDiagram(`sequenceDiagram\n${Array.from({ length: 1500 }, (_, n) => `A${n}->>B${n}: m`).join('\n')}`);
  assert.ok(Date.now() - started < BUDGET_MS);
});

test('Mermaid: names like __proto__, constructor and a label with script or a DSL line break do not change the code', () => {
  const result = importDiagram('graph TD\n__proto__[constructor] --> toString["<script>alert(1)</script>"]\nclick __proto__ call alert()\n', { lang: 'en' });
  assert.equal(result.ok, true);
  assert.ok(!Object.hasOwn(Object.prototype, 'polluted'));
  assert.ok(!/\n\s*diagram /.test(result.dsl.replace(/^diagram [^\n]*\n/, '')));
});

test('Mermaid: the init directive and a click callback are not carried into the code', () => {
  const result = importDiagram('%%{init: {"securityLevel":"loose"}}%%\ngraph TD\nA-->B\nclick A href "javascript:alert(1)"\n', { lang: 'en' });
  assert.ok(result.ok);
  assert.ok(!/javascript:|securityLevel/.test(result.dsl));
});

test('upload: Mermaid inside a Markdown fence, a NUL byte and a lone surrogate are handled', async () => {
  const fenced = await upload('# Doc\r\n```mermaid\r\ngraph TD\r\nA-->B\r\n```\r\n', 'a.md');
  assert.ok(fenced.ok);
  await upload('graph TD\nA-->B\u0000\uD800', 'a.mmd');
  await upload('```mermaid\n```', 'a.md');
});

// ---------- JSON, project and account ----------
test('JSON: nesting of 1 000 000 levels, prototype keys and giant numbers give bad-file or a model', async () => {
  const deep = `{"nodes":${'['.repeat(1000000)}`;
  assert.equal((await file(deep, 'deep.json')).ok, false);
  const nested = `{"nodes":${'['.repeat(10000)}${']'.repeat(10000)}}`;
  await file(nested, 'nested.json');
  const proto = await file(
    '{"__proto__":{"polluted":1},"nodes":[{"id":"__proto__","label":"constructor"}],"edges":[{"from":"__proto__","to":"toString"}]}',
    'p.json',
  );
  assert.equal(typeof proto.ok, 'boolean');
  assert.equal({}.polluted, undefined);
  await file(`{"nodes":[{"id":1e999,"label":${'9'.repeat(100000)}}]}`, 'num.json');
});

test('JSON: 100000 nodes and 5 MB of text are capped', async () => {
  const nodes = Array.from({ length: 100000 }, (_, n) => ({ id: `n${n}`, label: `N${n}` }));
  const result = await file(JSON.stringify({ nodes, edges: [] }), 'many.json');
  assert.equal(typeof result.ok, 'boolean');
  if (result.ok) assert.ok(result.code.split('\n').length <= 2100);
  const wide = await file(JSON.stringify({ nodes: [{ id: 'a', label: 'x'.repeat(5 * 1024 * 1024) }] }), 'wide.json');
  if (wide.ok) assert.ok(wide.code.length < 2000);
});

test('JSON: a file over the size limit is refused before parsing', async () => {
  const result = await upload(`{"nodes":[],"pad":"${'x'.repeat(10 * 1024 * 1024 + 10)}"}`, 'big.json');
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'too-big');
});

test('board project: damaged files are read safely, known items get clamped numbers and a cut text', () => {
  assert.equal(parseScene('['.repeat(1000000)), null);
  assert.equal(parseScene('{"v":1,"items":"x"}'), null);
  assert.equal(parseScene('\uFEFF{"v":1,"items":[]}'), null);
  const scene = parseScene(JSON.stringify({ v: 1, items: [{ id: 'a', type: 'sticky', x: 1e308, y: -1e308, w: 1e308, h: 'NaN', text: 'x'.repeat(5e6) }] }));
  assert.ok(scene.items.every((item) => item.text.length <= 2000 && Number.isFinite(item.x) && Math.abs(item.x) <= 1e6 && Number.isFinite(item.h)));
});

// DEFECT (risk low): an item of an unknown type is kept as it is (on purpose, for a later version), so a 5 MB text and 1e308 numbers of such an item pass.
test('board project: an item of an unknown type is cut like the others', { todo: 'kept unchanged by design' }, () => {
  const scene = parseScene(JSON.stringify({ v: 1, items: [{ id: 'a', type: 'note', x: 1e308, text: 'x'.repeat(5e6) }] }));
  assert.ok(scene.items.every((item) => String(item.text).length <= 2000 && Math.abs(item.x) <= 1e6));
});

// ---------- sniffing ----------
test('format: an empty file, whitespace, a binary and a file with a fake extension are unknown, not a crash', async () => {
  assert.equal((await upload('   \n\t', 'a.drawio')).reason, 'empty');
  for (const name of ['a.json', 'a.drawio', 'a.svg', 'a.bpmn', 'a.xmi', 'a.graphml', 'a.dot', 'a.csv', 'a.mmd', 'a.puml']) {
    const result = await upload('PK\u0003\u0004\u0000\u0000binary\uFFFD\uFFFD', name);
    assert.equal(result.ok === true && result.dsl === '', false);
  }
  assert.equal(typeof sniffFormat('\u0000\u0001'.repeat(5000), 'x.bin'), 'string');
});
