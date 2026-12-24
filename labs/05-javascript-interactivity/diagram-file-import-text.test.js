import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseDiagram } from '../../site/js/notations/index.js';
import { unquote } from '../../site/js/notations/common.js';
import { delimiterOf, importDiagramFile } from '../../site/js/utils/diagram-file-import.js';

const run = async (text, options) => {
  const result = await importDiagramFile(text, { lang: 'en', ...options });
  assert.equal(result.ok, true, `${text}: ${JSON.stringify(result)}`);
  const errors = parseDiagram(result.code).problems.filter((item) => item.severity === 'error');
  assert.deepEqual(errors, [], result.code);
  return result;
};
const csv = (text) => run(text, { format: 'csv' });
// The labels as the editor shows them.
const labels = (code) => [...code.matchAll(/^(?:vertex|edge) .*?"((?:[^"\\]|\\.)*)"/gm)].map((hit) => unquote(hit[1]));
// The warnings without the constant note of the CSV reader.
const notes = (result) => result.warnings.filter((item) => !item.startsWith('The table rows'));

test('CSV: a cell in quotes may hold line breaks', async () => {
  for (const [text, label] of [
    ['source,target,label\nA,B,"line1\nline2"\nB,C,x\n', 'line1 line2'],
    ['source,target,label\r\nA,B,"line1\r\nline2"\r\nB,C,x\r\n', 'line1 line2'],
    ['source,target,label\nA,B,"a, ""b""\n\nc"\nB,C,x\n', "a, 'b' c"],
  ]) {
    const result = await csv(text);
    assert.deepEqual(labels(result.code), ['A', 'B', 'C', label, 'x'], text);
    assert.deepEqual(notes(result), []);
  }
});

test('CSV: a quote that is not closed is reported with its line, and no row is lost', async () => {
  for (const [text, line, edges] of [
    ['source,target,label\nA,B,"oops\nB,C,x\n', 2, 2],
    ['source,target,label\nA,B,x\nB,C,"oops\nC,D,"y"\n', 3, 3],
    ['source,target,label\nA,B,"oops\nB,C,"x, y"\nC,D,"\n', 2, 3],
  ]) {
    const result = await csv(text);
    assert.equal(result.code.match(/^edge /gm).length, edges, result.code);
    assert.match(notes(result)[0], new RegExp(`line ${line}\\b`), text);
  }
});

test('CSV: a quote inside a cell is an ordinary character, spaces and text around a quoted cell are kept', async () => {
  const result = await csv('source,target,label\n5" pipe,B, "a,b" \nB,C,"a" b\n');
  assert.deepEqual(labels(result.code), ["5' pipe", 'B', 'C', 'a,b', 'a b']);
  assert.deepEqual(notes(result), []);
});

test('CSV: the delimiter is not taken from a quoted header cell', async () => {
  for (const [head, delimiter] of [
    ['source,target,"label;caption"', ','],
    ['"a;b",target,label', ','],
    ['source;target;"a\tb,c"', ';'],
    ['"a,\nb";target', ';'],
    ['source', ','],
  ])
    assert.equal(delimiterOf(`${head}\nA,B`), delimiter, head);
  const result = await run('source,target,"label;caption"\nA,B,x\n', { fileName: 'a.csv' });
  assert.match(result.code, /^edge A -> B$/m);
  const sniffed = await run('source,target,"label;caption"\nA,B,x\n');
  assert.match(sniffed.code, /^edge A -> B$/m);
});

test('JSON, CSV and DOT keep angle brackets and backslashes of a label', async () => {
  for (const label of ['if (x<y && y>z)', 'C:\\work', 'List<String>', 'a\\nb', 'end\\']) {
    const json = await run(JSON.stringify({ title: label, nodes: [{ id: 'a', label }, { id: 'b' }], edges: [{ from: 'a', to: 'b', label }] }));
    assert.deepEqual(labels(json.code), [label, label], json.code);
    assert.equal(unquote(/^diagram graph "(.*)"$/m.exec(json.code)[1]), label);
    const table = await csv(`source,target,label\n${label},b,${label}\n`);
    assert.deepEqual(labels(table.code), [label, 'b', label], table.code);
  }
  const dot = await run('digraph { a [label="x<y && y>z C:\\\\work"] }');
  assert.deepEqual(labels(dot.code), ['x<y && y>z C:\\work']);
});

test('DOT: the line breaks \\l, \\r and \\n become a space, HTML labels lose their tags', async () => {
  for (const [label, expected] of [
    ['"A\\lB"', 'A B'],
    ['"A\\rB\\l"', 'A B'],
    ['"A\\nB"', 'A B'],
    ['"A\\\\lB"', 'A\\lB'],
    ['"A\\\nB"', 'AB'],
    ['"A\\"q\\""', "A'q'"],
    ['<<b>x</b> &lt; y<br/>z>', 'x < y z'],
  ]) {
    const result = await run(`digraph { a [label=${label}] }`);
    assert.deepEqual(labels(result.code), [expected], label);
  }
});

test('labels longer than 80 characters are cut and listed', async () => {
  const long = 'n'.repeat(100);
  const result = await run(
    JSON.stringify({ title: `t${long}`, nodes: [{ id: 'a', label: `a${long}` }, { id: 'b' }], edges: [{ from: 'a', to: 'b', label: `e${long}` }] }),
  );
  assert.equal(result.warnings.length, 1);
  assert.match(result.warnings[0], /80 characters.*\(3\).*tnnn.*annn.*ennn/);
  assert.deepEqual(
    labels(result.code).map((item) => item.length),
    [80, 80],
  );
  const many = await csv(`source,target\n${Array.from({ length: 8 }, (_, n) => `${n}${long},b`).join('\n')}\n`);
  assert.match(notes(many)[0], /\(8\).*and 3 more/);
  const xmi = await run(`<xmi:XMI><packagedElement xmi:type="uml:Class" xmi:id="1" name="${long}"/></xmi:XMI>`, { format: 'xmi' });
  assert.match(xmi.warnings[1], /80 characters.*\(1\)/);
});

test('nodes that repeat an id are listed', async () => {
  const sources = {
    json: JSON.stringify({ nodes: [{ id: 'a', label: 'one' }, { id: 'a', label: 'two' }, { id: 'b' }], edges: [] }),
    lucid: JSON.stringify({ pages: [{ shapes: [{ id: 'a' }, { id: 'a' }] }] }),
    graphml: '<graphml><graph><node id="a"/><node id="a"/></graph></graphml>',
    gexf: '<gexf><graph><node id="a"/><node id="a"/></graph></gexf>',
  };
  for (const [name, text] of Object.entries(sources)) {
    const result = await run(text);
    assert.equal(result.warnings.length, 1, name);
    assert.match(result.warnings[0], /repeated id.*\(1\): a\./, name);
  }
  // CSV and DOT name a node in every link: that is not a repetition.
  assert.deepEqual(notes(await csv('source,target\na,b\na,c\n')), []);
  assert.deepEqual((await run('digraph { a -> b; a -> c }')).warnings, []);
});
