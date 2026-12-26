import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { importUpload } from '../../site/js/automation/upload.js';
import { createAccountStore } from '../../site/js/storage/accounts.js';
import { parseDiagram, renderNotation } from '../../site/js/notations/index.js';
import { importDiagramFile } from '../../site/js/utils/diagram-file-import.js';
import { importDiagram } from '../../site/js/utils/import-diagram.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

// Broken and hostile files: a clear refusal, no crash, nothing executed, no pollution of Object.prototype, quick answers.
const nest = (n, open, close) => open.repeat(n) + close.repeat(n);
const REASONS = ['empty', 'too-long', 'too-big', 'unknown', 'unsupported', 'no-structure', 'bad-file', 'too-large', 'nothing-found', 'unknown-notation'];
const bytes = String.fromCharCode(...Array.from({ length: 4000 }, (_, i) => (i * 7) % 256));

const CORPUS = {
  empty: ['', 'a.txt'],
  blank: ['  \r\n\t\n', 'a.dsl'],
  'truncated json': ['{"nodes":[{"id":"a"', 'a.json'],
  'truncated drawio': ['<mxfile><diagram><mxGraphModel><root><mxCell id="0"', 'a.drawio'],
  'truncated svg': ['<svg xmlns="http://www.w3.org/2000/svg"><g class="node"><title>a</ti', 'a.svg'],
  'prose in a drawio file': ['this is a letter, not a diagram', 'a.drawio'],
  'json array': ['[1,2,3]', 'a.json'],
  'json null': ['null', 'a.json'],
  'json string': ['"text"', 'a.json'],
  'json number': ['42', 'a.json'],
  'several MB of lines': ['graph TD\n' + 'A-->B\n'.repeat(900000), 'a.mmd'],
  'one line of 20 MB': ['graph TD\nA-->' + 'B'.repeat(5e6), 'a.mmd'],
  'a 5 MB json': [JSON.stringify({ nodes: Array.from({ length: 120000 }, (_, i) => ({ id: `n${i}`, label: `Node ${i}` })), edges: [] }), 'a.json'],
  'binary bytes': [bytes, 'a.dsl'],
  'png bytes as json': ['\u0089PNG\r\n\u001a\n\u0000\u0000\u0000\rIHDR', 'a.json'],
  'invalid utf-8 (replacement characters)': ['diagram graph\nvertex a "���"\n', 'a.dsl'],
  'null bytes': ['diagram graph\u0000\nvertex a\u0000', 'a.dsl'],
  'deep json': [nest(100000, '[', ']'), 'a.json'],
  'deep xml': ['<a>'.repeat(100000) + '</a>'.repeat(100000), 'a.xml'],
  'deep drawio': [
    `<mxfile><diagram><mxGraphModel><root>${'<mxCell id="1">'.repeat(50000)}${'</mxCell>'.repeat(50000)}</root></mxGraphModel></diagram></mxfile>`,
    'a.drawio',
  ],
  'script tags and javascript: in labels': [
    'diagram graph\nvertex a "<script>alert(1)</script>"\nvertex b "<img src=x onerror=alert(1)>"\nedge a -> b "javascript:alert(1)"',
    'a.dsl',
  ],
  'prototype keys in json': [
    '{"__proto__":{"polluted":"yes"},"nodes":[{"id":"__proto__","label":"x"},{"id":"constructor"}],"edges":[{"source":"__proto__","target":"constructor"}]}',
    'a.json',
  ],
  'prototype keys in code': [
    'diagram graph\nvertex __proto__ "p"\nvertex constructor "c"\nedge __proto__ -> constructor\nedge toString -> hasOwnProperty',
    'a.dsl',
  ],
  'external entity (XXE)': [
    '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a SYSTEM "file:///etc/passwd">]><graphml><graph><node id="&a;"/></graph></graphml>',
    'a.graphml',
  ],
  'entity expansion (billion laughs)': [
    '<?xml version="1.0"?><!DOCTYPE l [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;"><!ENTITY c "&b;&b;&b;&b;&b;&b;&b;&b;&b;&b;">]><graphml><graph><node id="&c;"/></graph></graphml>',
    'a.graphml',
  ],
  'script inside svg': ['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><g class="node"><title>a</title><text>x</text></g></svg>', 'a.svg'],
  'spreadsheet formula in csv': ['a,b\n=cmd|calc!A1,@SUM(1)\n', 'a.csv'],
  'broken dot': ['digraph { a -> ', 'a.dot'],
};

for (const [name, [text, fileName]] of Object.entries(CORPUS)) {
  test(`a hostile or broken file is handled: ${name}`, async () => {
    const started = Date.now();
    const upload = await importUpload(text, { fileName });
    const menu = importDiagram(text);
    const file = await importDiagramFile(text, { fileName });
    assert.ok(Date.now() - started < 15000, 'answered quickly');
    for (const answer of [upload, menu, file]) {
      assert.equal(typeof answer.ok, 'boolean');
      if (!answer.ok) assert.ok(REASONS.includes(answer.reason), `a known reason, got ${answer.reason}`);
    }
    // Nothing is polluted and what is accepted is drawn without live markup.
    assert.equal({}.polluted, undefined);
    assert.equal(Object.prototype.polluted, undefined);
    for (const dsl of [upload.dsl, menu.dsl, file.code].filter((item) => typeof item === 'string')) {
      const svg = renderNotation(parseDiagram(dsl));
      const document = new JSDOM(svg, { contentType: 'image/svg+xml' }).window.document;
      assert.equal(document.querySelectorAll('script, img, iframe, foreignObject, a').length, 0, 'no live element in the drawing');
      const attributes = [...document.querySelectorAll('*')].flatMap((element) => element.getAttributeNames());
      assert.deepEqual(
        attributes.filter((attribute) => attribute.toLowerCase().startsWith('on') || attribute.toLowerCase().endsWith('href')),
        [],
        'no handler or link attribute in the drawing',
      );
    }
  });
}

test('the refusals carry the reason the person needs to read', async () => {
  assert.equal((await importUpload('', { fileName: 'a.txt' })).reason, 'empty');
  assert.equal((await importUpload('{"nodes":[{"id":"a"', { fileName: 'a.json' })).reason, 'bad-file');
  assert.equal((await importUpload('[1,2,3]', { fileName: 'a.json' })).reason, 'no-structure');
  assert.equal(importDiagram('graph TD\n' + 'A-->B\n'.repeat(900000)).reason, 'too-long');
});

test('a label with markup stays text in the drawing and in the code', async () => {
  const result = await importUpload('diagram graph\nvertex a "<script>alert(1)</script>"', { fileName: 'a.dsl' });
  assert.equal(result.ok, true);
  const svg = renderNotation(parseDiagram(result.dsl));
  assert.match(svg, /&lt;script&gt;/);
});

test('a damaged or hostile account file is refused without touching the stored accounts', () => {
  const storage = createStorage(createMemoryBackend());
  const store = createAccountStore({ storage, now: () => 1 });
  const hostile = [
    null,
    undefined,
    [],
    'text',
    42,
    {},
    { format: 'dslkit-account', version: 1 },
    { format: 'dslkit-account', version: 1, account: null },
    { format: 'dslkit-account', version: 1, account: JSON.parse('{"__proto__":{"admin":true},"id":"u0000000000000000"}') },
    { format: 'dslkit-account', version: 2, account: {} },
  ];
  for (const record of hostile) assert.deepEqual(store.importAccount(record), { ok: false, error: 'invalid-file' });
  assert.equal(storage.get('accounts', null), null);
  assert.equal({}.admin, undefined);
});
