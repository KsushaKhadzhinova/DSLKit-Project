import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NOTATIONS, NOTATION_KEYS, TEMPLATES, parseDiagram } from '../../site/js/notations/index.js';
import { ROUND_TRIP, SUPPORTED_NOTATIONS, TEXT_FORMATS, exportText } from '../../site/js/export/text-formats.js';
import { importDiagram } from '../../site/js/utils/import-diagram.js';

// The structural reader is tested on the text without the line that carries the code.
const bare = (text) => text.replace(/^.*dslkit-source: .*\n/m, '');

const FORMATS = Object.keys(TEXT_FORMATS);

test('the formats have the file extensions .puml and .mmd', () => {
  assert.equal(TEXT_FORMATS.plantuml.extension, 'puml');
  assert.equal(TEXT_FORMATS.mermaid.extension, 'mmd');
});

test('every supported notation exports to both languages from its own template', () => {
  for (const key of SUPPORTED_NOTATIONS) {
    for (const format of FORMATS) {
      const result = exportText(TEMPLATES[key], format);
      assert.equal(result.ok, true, `${key} ${format}`);
      assert.equal(result.notation, key);
      assert.equal(result.extension, TEXT_FORMATS[format].extension);
      assert.ok(result.text.endsWith('\n'));
      assert.ok(
        format === 'plantuml' ? result.text.startsWith('@startuml') : /^(flowchart|sequenceDiagram|classDiagram|erDiagram|stateDiagram)/.test(result.text),
        `${key} ${format}`,
      );
    }
  }
});

test('every other notation is refused with the reason "notation", never with a guessed file', () => {
  for (const key of NOTATION_KEYS.filter((item) => !SUPPORTED_NOTATIONS.includes(item))) {
    for (const format of FORMATS) assert.deepEqual(exportText(TEMPLATES[key], format), { ok: false, reason: 'notation', notation: key }, `${key} ${format}`);
  }
});

test('an unknown format, an empty code and a code with errors are refused', () => {
  assert.deepEqual(exportText(TEMPLATES.gost, 'pdf'), { ok: false, reason: 'format' });
  assert.deepEqual(exportText('', 'mermaid'), { ok: false, reason: 'empty' });
  assert.deepEqual(exportText('diagram uml sequence "Empty"', 'plantuml'), { ok: false, reason: 'empty' });
  assert.deepEqual(exportText('diagram nothing "x"', 'plantuml'), { ok: false, reason: 'empty' });
  const broken = `${TEMPLATES['uml-sequence']}\nghost -> nobody : lost`;
  assert.equal(
    parseDiagram(broken).problems.some((item) => item.severity === 'error'),
    true,
  );
  assert.deepEqual(exportText(broken, 'mermaid'), { ok: false, reason: 'errors', notation: 'uml-sequence' });
});

test('IDEF1X and IDEF1 are refused: dependent entities and categories have no counterpart in the languages', () => {
  for (const key of ['idef1x', 'idef1']) assert.deepEqual(exportText(TEMPLATES[key], 'mermaid'), { ok: false, reason: 'notation', notation: key });
});

test('the Mermaid text of a flowchart keeps every node and link, and the importer reads it back', () => {
  for (const key of ROUND_TRIP.mermaid.filter((item) => !['uml-sequence', 'uml-state'].includes(item))) {
    const model = parseDiagram(TEMPLATES[key]);
    const result = importDiagram(bare(exportText(TEMPLATES[key], 'mermaid').text));
    assert.equal(result.ok, true, key);
    assert.equal(result.kind, 'flowchart');
    const back = parseDiagram(result.dsl);
    assert.deepEqual(
      back.problems.filter((item) => item.severity === 'error'),
      [],
      key,
    );
    const items = back.vertices ?? back.nodes;
    assert.equal(items.length, model.nodes.length, `${key} nodes`);
    assert.equal(back.edges.length, model.edges.length, `${key} edges`);
    assert.deepEqual(items.map((vertex) => vertex.label ?? vertex.id).sort(), model.nodes.map((node) => node.label).sort(), `${key} labels`);
  }
});

test('sequence diagrams come back from both languages with the same participants and messages', () => {
  const model = parseDiagram(TEMPLATES['uml-sequence']);
  for (const format of FORMATS) {
    const result = importDiagram(bare(exportText(TEMPLATES['uml-sequence'], format).text));
    assert.equal(result.ok, true, format);
    assert.equal(result.kind, 'sequence');
    const back = parseDiagram(result.dsl);
    assert.deepEqual(
      back.problems.filter((item) => item.severity === 'error'),
      [],
      format,
    );
    assert.deepEqual(
      back.participants.map((item) => item.label),
      model.participants.map((item) => item.label),
      format,
    );
    assert.deepEqual(
      back.messages.map((item) => [item.kind, item.text]),
      model.messages.map((item) => [item.kind, item.text]),
      format,
    );
  }
});

test('state diagrams come back from both languages with the same states and transitions', () => {
  const model = parseDiagram(TEMPLATES['uml-state']);
  for (const format of FORMATS) {
    const result = importDiagram(bare(exportText(TEMPLATES['uml-state'], format).text));
    assert.equal(result.ok, true, format);
    assert.equal(result.kind, 'state');
    const back = parseDiagram(result.dsl);
    assert.deepEqual(
      back.problems.filter((item) => item.severity === 'error'),
      [],
      format,
    );
    const states = (nodes) =>
      nodes
        .filter((node) => node.kind === 'state')
        .map((node) => node.label)
        .sort();
    assert.deepEqual(states(back.nodes), states(model.nodes), format);
    assert.equal(back.nodes.length, model.nodes.length, format);
    assert.equal(back.edges.length, model.edges.length, format);
  }
});

test('the round trip table lists only exported notations; the importer refuses a class diagram instead of guessing', () => {
  for (const keys of Object.values(ROUND_TRIP)) keys.forEach((key) => assert.ok(SUPPORTED_NOTATIONS.includes(key), key));
  for (const format of FORMATS) {
    assert.equal(ROUND_TRIP[format].includes('uml-class'), false);
    assert.deepEqual(importDiagram(bare(exportText(TEMPLATES['uml-class'], format).text)), {
      ok: false,
      reason: 'unsupported',
      name: format === 'mermaid' ? 'classDiagram' : 'class',
    });
  }
});

test('a Markdown file with a fenced mermaid block is imported from the block (UI-04)', () => {
  const md = '# Notes\n\nText.\n\n```mermaid\nflowchart LR\n  a["A"] --> b["B"]\n```\n\nMore.';
  const result = importDiagram(md);
  assert.equal(result.ok, true);
  assert.equal(result.kind, 'flowchart');
});

assert.equal(importDiagram('# Only text').ok, false);

test('GOST flows keep their arrowheads in Mermaid and PlantUML (D44)', () => {
  const source = 'diagram gost\nstart s\nprocess a\nend e\nflow s -> a\nflow a -> e';
  assert.match(exportText(source, 'mermaid').text, /n0 --> n1/);
  assert.match(exportText(source, 'plantuml').text, /n1 --> n2/);
});

test('BPMN keeps the type of a gateway and of an event in the text (D06)', () => {
  const source = (gateway) =>
    `diagram bpmn\nstart s\n${gateway} g\ntask a\nintermediate m\nend e\nflow s -> g\nflow g -> a "x"\nflow g -> m "y"\nflow a -> e\nflow m -> e`;
  const shapes = ['exclusive', 'inclusive', 'parallel'].map((gateway) => exportText(source(gateway), 'mermaid').text.split('\n')[2]);
  assert.equal(new Set(shapes).size, 3);
  const puml = ['exclusive', 'inclusive', 'parallel'].map((gateway) =>
    exportText(source(gateway), 'plantuml')
      .text.split('\n')
      .find((line) => line.includes(' as n1')),
  );
  assert.equal(new Set(puml).size, 3);
  const text = exportText(source('exclusive'), 'plantuml').text;
  assert.match(text, /circle "s"/);
  assert.match(text, /interface "m"/);
  assert.match(text, /usecase "e"/);
  assert.match(exportText(source('exclusive'), 'mermaid').text, /n4\(\["e"\]\)/);
});

test('a choice pseudostate is declared, not left as an unnamed state (D38)', () => {
  const source = 'diagram uml state\ninitial i\nstate a\nchoice c\nstate f\ntransition i -> a\ntransition a -> c "go"\ntransition c -> f "[x]"';
  for (const format of FORMATS) assert.match(exportText(source, format).text, /state n2 <<choice>>/);
});

test('different ids that clean to the same text stay different in the exports (DV-57)', () => {
  const classes = 'diagram uml class\nclass Order-Item\nclass Order_Item\nOrder-Item --|> Order_Item';
  const sequence = 'diagram uml sequence\nparticipant a-b\nparticipant a_b\na-b -> a_b: hi';
  const timing = 'diagram uml timing\nlifeline a-b "One" states X, Y\nlifeline a_b "Two" states X, Y\nat 0 a-b X\nat 0 a_b Y';
  for (const [source, pattern] of [
    [classes, /Order_Item_2/],
    [sequence, /pa_b_2/],
  ])
    for (const format of FORMATS) assert.match(exportText(source, format).text, pattern);
  // The timing diagram has no text export of its own in the menu, but its PlantUML generator keeps the names apart as well.
  assert.match(NOTATIONS['uml-timing'].generators.plantuml(parseDiagram(timing)), /a_b_2/);
});

test('Mermaid flowchart links of other forms never become broken vertices (DV-64)', () => {
  const result = importDiagram('flowchart LR\nA --o B\nC <--> D\nE ~~~ F\nG --> H');
  assert.deepEqual(result.skipped, ['~~~']);
  assert.doesNotMatch(result.dsl, /--o|<|~~~/);
  assert.match(result.dsl, /edge A -> B\nedge C -> D/);
  assert.match(result.dsl, /edge G -> H/);
});

test('a repeated id gets one name in the export', () => {
  const model = parseDiagram('diagram uml sequence\nparticipant a\nparticipant b\na -> b: x');
  model.participants.push({ ...model.participants[0] });
  assert.match(NOTATIONS['uml-sequence'].generators.mermaid(model), /participant pa as a/);
  assert.doesNotMatch(NOTATIONS['uml-sequence'].generators.mermaid(model), /pa_2/);
});

test('the file carries the code: every exported notation, class and ER diagrams included, comes back exactly from both formats', () => {
  for (const key of SUPPORTED_NOTATIONS) {
    for (const format of FORMATS) {
      const text = exportText(TEMPLATES[key], format).text;
      assert.match(text, /dslkit-source: [A-Za-z0-9+/=]+\n/, `${key} ${format}`);
      assert.deepEqual(importDiagram(text), { ok: true, kind: 'dsl', dsl: TEMPLATES[key], skipped: [] }, `${key} ${format}`);
    }
  }
  assert.equal(exportText(TEMPLATES.bpmn, 'mermaid').notationLost, true);
  assert.equal(exportText(TEMPLATES['uml-state'], 'plantuml').notationLost, false);
});

test('a damaged line with the code is ignored, a long line without the code is still refused', () => {
  const text = exportText(TEMPLATES['uml-sequence'], 'mermaid').text.replace(/dslkit-source: \S+/, 'dslkit-source: AAAA');
  assert.equal(importDiagram(text).kind, 'sequence');
  assert.equal(importDiagram(`sequenceDiagram\n${'a'.repeat(2500)}`).reason, 'too-long');
});
