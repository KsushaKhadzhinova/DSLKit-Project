import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HANDLERS, MAX_LINES, MAX_SOURCE, TOOL_LIST, callTool } from './tools.js';
import { killWorker, setComputeTimeout } from '../render-api.js';
import { TEMPLATES } from '../../site/js/notations/index.js';

const text = (result) => result.content[0].text;
const SEQ = 'diagram uml sequence "T"\nparticipant A\nparticipant B\nA -> B : hi';

test('every tool has a name, a description and a closed schema, and a handler', () => {
  TOOL_LIST.forEach((tool) => {
    assert.ok(tool.description.length > 20);
    assert.equal(tool.inputSchema.additionalProperties, false);
    assert.equal(typeof HANDLERS[tool.name], 'function');
  });
  assert.equal(TOOL_LIST.length, Object.keys(HANDLERS).length);
});

test('list_notations lists all notations in both languages', async () => {
  const en = JSON.parse(text(await callTool('list_notations', {})));
  const ru = JSON.parse(text(await callTool('list_notations', { lang: 'ru' })));
  assert.equal(en.length, Object.keys(TEMPLATES).length);
  assert.notEqual(en[0].name, ru[0].name);
});

test('get_template returns the template, and refuses an unknown or non-string key', async () => {
  assert.match(text(await callTool('get_template', { notation: 'idef0' })), /^diagram idef0/);
  assert.match(text(await callTool('get_template', { notation: 'idef0', lang: 'ru' })), /^diagram idef0/);
  const bad = await callTool('get_template', { notation: 'nope' });
  assert.equal(bad.isError, true);
  assert.equal((await callTool('get_template', { notation: 5 })).isError, true);
});

test('every template validates without errors (the tool works for each notation)', async () => {
  for (const key of Object.keys(TEMPLATES)) {
    const result = JSON.parse(text(await callTool('validate', { source: TEMPLATES[key] })));
    assert.equal(result.valid, true, key);
  }
});

test('parse reports the notation, counts and problems', async () => {
  const good = JSON.parse(text(await callTool('parse', { source: SEQ })));
  assert.equal(good.notation, 'uml-sequence');
  assert.equal(good.valid, true);
  const bare = JSON.parse(text(await callTool('parse', { source: 'diagram nonsense' })));
  assert.equal(bare.notation, null);
  assert.equal(bare.nodes, 0);
  assert.equal(bare.links, 0);
  const cls = JSON.parse(text(await callTool('parse', { source: TEMPLATES['uml-class'] })));
  assert.ok(cls.nodes > 0);
  assert.ok(cls.links > 0);
  const flow = JSON.parse(text(await callTool('parse', { source: TEMPLATES.gost })));
  assert.ok(flow.nodes > 0);
  assert.ok(flow.links > 0);
});

test('validate finds errors, and strictness softens them', async () => {
  const source = 'diagram uml sequence "T"\nA -> B : hi';
  const strict = JSON.parse(text(await callTool('validate', { source })));
  assert.equal(strict.valid, false);
  const relaxed = JSON.parse(text(await callTool('validate', { source, strictness: 'relaxed' })));
  assert.equal(relaxed.valid, true);
  assert.match(text(await callTool('validate', { source, strictness: 'weird' })), /strictness must be one of/);
});

test('render returns SVG, and refuses a text with no known notation', async () => {
  const done = await callTool('render', { source: SEQ, lang: 'ru' });
  assert.match(text(done), /^<svg /);
  assert.equal(done.structuredContent.notation, 'uml-sequence');
  const failed = await callTool('render', { source: 'diagram nonsense' });
  assert.equal(failed.isError, true);
});

test('explain_rule explains a known code and refuses an unknown one', async () => {
  const problems = JSON.parse(text(await callTool('validate', { source: 'diagram uml sequence "T"\nA -> B : hi' }))).problems;
  const code = problems[0].code;
  const info = JSON.parse(text(await callTool('explain_rule', { code, lang: 'ru' })));
  assert.equal(info.id, code);
  assert.match(info.source, /^Источник/);
  assert.equal((await callTool('explain_rule', { code: 'no-such-rule' })).isError, true);
  assert.equal((await callTool('explain_rule', { code: 7 })).isError, true);
});

test('convert gives Mermaid and PlantUML, and refuses what it cannot map', async () => {
  assert.match(text(await callTool('convert', { source: SEQ, format: 'mermaid' })), /sequenceDiagram/);
  assert.match(text(await callTool('convert', { source: SEQ, format: 'plantuml' })), /@startuml/);
  const refused = await callTool('convert', { source: TEMPLATES.gantt, format: 'mermaid' });
  assert.match(text(refused), /notation \(gantt\)/);
  assert.match(text(await callTool('convert', { source: '', format: 'mermaid' })), /^Not converted: empty$/);
  assert.match(text(await callTool('convert', { source: SEQ, format: 'docx' })), /format/);
  const colored = TEMPLATES.gost.replace('start s "Start"', 'start s "Start" color=#123456');
  const kept = await callTool('convert', { source: colored, format: 'plantuml' });
  assert.equal(kept.structuredContent.colorIgnored, false);
  assert.equal(kept.structuredContent.notation, 'gost');
});

test('size limits and bad input are refused before any parsing', async () => {
  assert.match(text(await callTool('validate', { source: 'x'.repeat(MAX_SOURCE + 1) })), /longer than/);
  assert.match(text(await callTool('validate', { source: '\n'.repeat(MAX_LINES + 1) })), /lines/);
  assert.match(text(await callTool('validate', {})), /source is required/);
  assert.match(text(await callTool('validate', null)), /source is required/);
  assert.match(text(await callTool('validate', 'text')), /source is required/);
  assert.match(text(await callTool('validate', [])), /source is required/);
  assert.match(text(await callTool('validate', { source: 5 })), /source must be a string/);
  assert.match(text(await callTool('validate', { source: SEQ, extra: 1 })), /extra is not a known parameter/);
  assert.match(text(await callTool('get_template', { notation: 'nope' })), /notation must be one of/);
  assert.match(text(await callTool('explain_rule', { code: 'x'.repeat(101) })), /code is longer than 100/);
  assert.match(text(await callTool('nope', {})), /Unknown tool/);
});

test('a job that is cut off by the time limit is reported as an error result, not thrown', async () => {
  await killWorker();
  await killWorker();
  setComputeTimeout(1);
  try {
    const result = await callTool('validate', { source: SEQ });
    assert.equal(result.isError, true);
    assert.match(text(result), /too long/);
  } finally {
    setComputeTimeout(5000);
    await killWorker();
  }
});

test('parse counts elements and links of every notation the same way as the Model tab', async () => {
  for (const [key, source] of Object.entries(TEMPLATES)) {
    const result = JSON.parse(text(await callTool('parse', { source })));
    assert.ok(Number.isInteger(result.nodes) && result.nodes > 0, key);
    assert.ok(Number.isInteger(result.links), key);
  }
  const idef0 = JSON.parse(text(await callTool('parse', { source: TEMPLATES.idef0 })));
  assert.deepEqual([idef0.nodes, idef0.links], [3, 2]);
  const timing = JSON.parse(text(await callTool('parse', { source: TEMPLATES['uml-timing'] })));
  assert.equal(timing.nodes, 2);
});

test('export gives the SVG, Mermaid or PlantUML text with a file name, and refuses what it cannot', async () => {
  const svg = await callTool('export', { source: SEQ, format: 'svg', lang: 'ru' });
  assert.match(text(svg), /^<svg/);
  assert.equal(svg.structuredContent.fileName, 'diagram.svg');
  const mermaid = await callTool('export', { source: SEQ, format: 'mermaid' });
  assert.match(text(mermaid), /sequenceDiagram/);
  assert.equal(mermaid.structuredContent.fileName, 'diagram.mmd');
  assert.equal((await callTool('export', { source: SEQ, format: 'plantuml' })).structuredContent.fileName, 'diagram.puml');
  const refused = await callTool('export', { source: TEMPLATES.gantt, format: 'mermaid' });
  assert.equal(refused.isError, true);
  assert.match(text(refused), /^Not exported: notation \(/);
  assert.match(text(await callTool('export', { source: '', format: 'mermaid' })), /^Not exported: empty$/);
  const bare = await callTool('export', { source: 'diagram nonsense', format: 'svg' });
  assert.equal(bare.isError, true);
  assert.match(text(bare), /no known notation/);
  assert.equal((await callTool('export', { source: SEQ, format: 'png' })).isError, true);
});

test('editor_link opens the diagram in the editor, and refuses a code too long for a link', async () => {
  const en = text(await callTool('editor_link', { source: SEQ }));
  assert.match(en, /^https:\/\/dslkit\.app\/en\/app\/editor\.html#s=/);
  assert.match(text(await callTool('editor_link', { source: SEQ, lang: 'ru' })), /^https:\/\/dslkit\.app\/app\/editor\.html#s=/);
  const long = await callTool('editor_link', { source: `diagram uml sequence "T"\n${`participant ${'A'.repeat(30)}\n`.repeat(200)}` });
  assert.equal(long.isError, true);
  assert.match(text(long), /too long/);
});
