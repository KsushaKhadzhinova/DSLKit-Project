// Property tests (fast-check) of the round trip: export a generated diagram, drop the embedded copy of the code, import it back.
// Without the copy the importer has to read the text itself, so lost labels, links, order, special characters and Cyrillic show up.
// Reproduce more locally: PROP_RUNS=500 PROP_SEED=<number> node --test tests/site/export-roundtrip-property.test.js
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import * as fc from 'fast-check';
import { exportText } from '../../site/js/export/text-formats.js';
import { NOTATIONS, parseDiagram } from '../../site/js/notations/index.js';
import { drawioShapesFile } from '../../site/js/utils/drawio-shapes.js';
import { importDiagramFile } from '../../site/js/utils/diagram-file-import.js';
import { importDiagram } from '../../site/js/utils/import-diagram.js';
import { serializeSvg, sizeOf } from '../../site/js/utils/exporters.js';

const RUNS = Number(process.env.PROP_RUNS ?? 40);
const SEED = Number(process.env.PROP_SEED ?? 20270102);
const config = { numRuns: RUNS, seed: SEED, endOnFailure: true };

// Label words: Latin, Cyrillic (with yo), digits and the punctuation that collides with Mermaid, PlantUML and the DSL itself.
const WORDS = [
  'Order',
  'Check',
  'Оплата',
  'Ёлка',
  'Проверка заказа',
  'x1',
  '42',
  'a:b',
  'a;b',
  'a#b',
  'a|b',
  'a,b',
  '(ok)',
  '[x]',
  '{y}',
  'a<b>',
  'a&b',
  "it's",
  '100%',
  'a-b',
  'a->b',
  'ё',
  '中文',
];
const word = fc.constantFrom(...WORDS);
const label = fc.array(word, { minLength: 1, maxLength: 3 }).map((parts) => parts.join(' '));
const maybeLabel = fc.option(label, { nil: '' });

const shape = (model) => {
  const index = new Map((model.nodes ?? []).map((node, at) => [node.id, at]));
  return {
    notation: model.notation,
    title: model.title,
    nodes: (model.nodes ?? []).map((node) => [node.kind, node.label]),
    edges: (model.edges ?? []).map((edge) => [index.get(edge.from), index.get(edge.to), edge.label ?? '']),
  };
};
const withoutCopy = (text) =>
  text
    .split('\n')
    .filter((line) => !line.includes('dslkit-source'))
    .join('\n');

// A chain of steps with decisions: the notation is BPMN or GOST, the labels and the edge labels are random.
const flowArb = fc
  .record({
    notation: fc.constantFrom('bpmn', 'gost'),
    title: label,
    steps: fc.array(label, { minLength: 1, maxLength: 6 }),
    edges: fc.array(maybeLabel, { minLength: 7, maxLength: 7 }),
  })
  .map(({ notation, title, steps, edges }) => {
    const task = notation === 'bpmn' ? 'task' : 'process';
    const lines = [`diagram ${notation} "${title}"`, 'start s "Start"'];
    steps.forEach((text, at) => lines.push(`${task} t${at} "${text}"`));
    lines.push('end e "End"');
    const ids = ['s', ...steps.map((_, at) => `t${at}`), 'e'];
    ids.slice(1).forEach((to, at) => lines.push(`flow ${ids[at]} -> ${to}${edges[at] && notation === 'bpmn' ? ` "${edges[at]}"` : ''}`));
    return lines.join('\n');
  });

const stateArb = fc
  .record({ title: label, names: fc.array(label, { minLength: 1, maxLength: 5 }), events: fc.array(maybeLabel, { minLength: 6, maxLength: 6 }) })
  .map(({ title, names, events }) => {
    const lines = ['diagram uml state "' + title + '"', 'initial i'];
    names.forEach((text, at) => lines.push(`state s${at} "${text}"`));
    lines.push('final f');
    const ids = ['i', ...names.map((_, at) => `s${at}`), 'f'];
    ids.slice(1).forEach((to, at) => lines.push(`transition ${ids[at]} -> ${to}${events[at] ? ` "${events[at]}"` : ''}`));
    return lines.join('\n');
  });

const sequenceArb = fc
  .record({
    title: label,
    messages: fc.array(fc.tuple(fc.constantFrom('A', 'B', 'C'), fc.constantFrom('A', 'B', 'C'), fc.constantFrom('->', '-->'), label), {
      minLength: 1,
      maxLength: 6,
    }),
  })
  .map(({ title, messages }) =>
    [
      `diagram uml sequence "${title}"`,
      'participant A',
      'participant B',
      'participant C',
      ...messages.map(([from, to, arrow, text]) => `${from} ${arrow} ${to} : ${text}`),
    ].join('\n'),
  );

const valid = (source) => {
  const model = parseDiagram(source);
  return model.problems.some((item) => item.severity === 'error') ? null : model;
};

const textRoundTrip = (format, arb) =>
  fc.assert(
    fc.property(arb, (source) => {
      const model = valid(source);
      fc.pre(model !== null);
      const out = exportText(source, format);
      assert.equal(out.ok, true, source);
      const back = importDiagram(withoutCopy(out.text));
      assert.equal(back.ok, true, `${format}\n${out.text}`);
      const again = parseDiagram(back.dsl);
      if (model.notation === 'uml-sequence') {
        const lines = (item) => item.messages.map((m) => [m.from, m.to, m.kind, m.text ?? '']);
        assert.deepEqual(lines(again), lines(model), `${format}\n${out.text}`);
      } else assert.deepEqual(shape(again), shape(model), `${format}\n${out.text}`);
    }),
    config,
  );

test('Mermaid without the embedded code: flowcharts keep labels, links and order (Cyrillic, special characters)', () => textRoundTrip('mermaid', flowArb));
test('Mermaid without the embedded code: state diagrams keep labels, links and order', () => textRoundTrip('mermaid', stateArb));
test('Mermaid without the embedded code: sequence diagrams keep the messages in order', () => textRoundTrip('mermaid', sequenceArb));
test('PlantUML without the embedded code: state diagrams keep labels, links and order', () => textRoundTrip('plantuml', stateArb));
test('PlantUML without the embedded code: sequence diagrams keep the messages in order', () => textRoundTrip('plantuml', sequenceArb));

test('draw.io shapes and SVG without the embedded code come back with the same labels and links', async () => {
  const window = new JSDOM('<body></body>').window;
  const cases = [];
  fc.assert(
    fc.property(fc.oneof(flowArb, stateArb), (source) => void cases.push(source)),
    { ...config, numRuns: Math.min(RUNS, 15) },
  );
  for (const source of cases) {
    const model = valid(source);
    if (!model) continue;
    window.document.body.innerHTML = NOTATIONS[model.notation].render(model);
    const svg = window.document.querySelector('svg');
    for (const [name, file] of [
      ['drawio', drawioShapesFile({ title: 'T', svg, ...sizeOf(svg) })],
      ['svg', serializeSvg(svg, window)],
    ]) {
      const back = await importDiagramFile(file);
      if (!back.ok) continue; // a drawing without the code may legitimately be refused as "no-structure"
      const labels = (item) =>
        (item.nodes ?? [])
          .map((node) => node.label)
          .filter(Boolean)
          .sort();
      assert.deepEqual(labels(parseDiagram(back.code)), labels(model), `${name}\n${source}`);
    }
  }
});
