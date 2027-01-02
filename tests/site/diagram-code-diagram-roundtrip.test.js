import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SUPPORTED_NOTATIONS, exportText } from '../../site/js/export/text-formats.js';
import { TEMPLATES, TEMPLATES_RU, parseDiagram } from '../../site/js/notations/index.js';
import { importDiagram } from '../../site/js/utils/import-diagram.js';

// GC5: diagram -> code (Mermaid, PlantUML) -> diagram. DDL and ORM (Sequelize/Prisma) are one-way exports: the project has no importer for them,
// so they cannot be part of a round trip; their generators are covered by their own tests.
const KEYS = Object.keys(TEMPLATES).filter((key) => SUPPORTED_NOTATIONS.includes(parseDiagram(TEMPLATES[key]).notation));
const whole = (model) => JSON.parse(JSON.stringify(model, (key, value) => (key === 'problems' ? undefined : value)));
const withoutStored = (text) =>
  text
    .split('\n')
    .filter((line) => !/dslkit/.test(line))
    .join('\n');
const sorted = (list) => [...list].sort();

test('every supported notation has a template in both languages', () => {
  assert.equal(KEYS.length, 9);
  KEYS.forEach((key) => assert.ok(TEMPLATES_RU[key], key));
});

for (const [language, templates] of [
  ['en', TEMPLATES],
  ['ru', TEMPLATES_RU],
]) {
  for (const format of ['mermaid', 'plantuml']) {
    test(`${language} ${format}: the whole model of each notation comes back unchanged from its own file`, () => {
      KEYS.forEach((key) => {
        const out = exportText(templates[key], format);
        assert.equal(out.ok, true, key);
        const back = importDiagram(out.text);
        assert.equal(back.ok, true, key);
        assert.deepEqual(whole(parseDiagram(back.dsl)), whole(parseDiagram(templates[key])), `${language} ${format} ${key}`);
      });
    });
  }
}

test('the text without the stored code still gives a diagram with the same labels; PlantUML class, ER and flowcharts are refused, not guessed', () => {
  for (const format of ['mermaid', 'plantuml']) {
    KEYS.forEach((key) => {
      const model = parseDiagram(TEMPLATES[key]);
      const text = withoutStored(exportText(TEMPLATES[key], format).text);
      const back = importDiagram(text);
      // PlantUML class and ER are refused; PlantUML flowcharts (blocks joined by arrows) are refused too. Mermaid class and ER come back (below).
      const refused =
        (format === 'plantuml' && (key === 'uml-class' || key === 'erd')) || (format === 'plantuml' && model.nodes && !['uml-state'].includes(key));
      if (refused) {
        assert.deepEqual([back.ok, back.reason], [false, 'unsupported'], `${format} ${key}`);
        return;
      }
      assert.equal(back.ok, true, `${format} ${key}`);
      const after = parseDiagram(back.dsl);
      assert.deepEqual(
        after.problems.filter((item) => item.severity === 'error'),
        [],
        `${format} ${key}`,
      );
      if (model.nodes) {
        // A loss found by this test: the initial and final pseudo-states of a state diagram get new names (`i`, `f` become `start`, `end`); they carry no text.
        const labels = (item) =>
          sorted(
            (item.nodes ?? item.vertices)
              .filter((node) => !['initial', 'final'].includes(node.kind) && !['start', 'end'].includes(node.id))
              .map((node) => node.label),
          );
        // A loss found by this test: a Mermaid flowchart without its stored code is a plain graph (no notation, no kinds): the labels and the number of arrows stay.
        assert.deepEqual(labels(after), labels(model), `${format} ${key}`);
        assert.equal(after.edges.length, model.edges.length, `${format} ${key}`);
        assert.deepEqual(sorted(after.edges.map((edge) => edge.label)), sorted(model.edges.map((edge) => edge.label)), `${format} ${key}`);
      }
    });
  }
});

test('a sequence diagram without the stored code keeps participants and the text of every message; PlantUML keeps the title, Mermaid drops it', () => {
  const model = parseDiagram(TEMPLATES['uml-sequence']);
  const texts = sorted(model.messages.map((item) => item.text));
  const labels = sorted(model.participants.map((item) => item.label));
  for (const format of ['mermaid', 'plantuml']) {
    const after = parseDiagram(importDiagram(withoutStored(exportText(TEMPLATES['uml-sequence'], format).text)).dsl);
    assert.deepEqual(sorted(after.messages.map((item) => item.text)), texts, format);
    assert.deepEqual(sorted(after.participants.map((item) => item.label)), labels, format);
    assert.equal(after.title, format === 'plantuml' ? model.title : 'Imported sequence', format);
  }
});

test('a state diagram without the stored code keeps the states and the transition labels; Mermaid drops the title', () => {
  const model = parseDiagram(TEMPLATES['uml-state']);
  for (const format of ['mermaid', 'plantuml']) {
    const after = parseDiagram(importDiagram(withoutStored(exportText(TEMPLATES['uml-state'], format).text)).dsl);
    const states = (item) => sorted(item.nodes.filter((node) => node.kind === 'state').map((node) => node.label));
    assert.deepEqual(states(after), states(model), format);
    assert.deepEqual(sorted(after.edges.map((edge) => edge.label)), sorted(model.edges.map((edge) => edge.label)), format);
    assert.equal(after.title, format === 'plantuml' ? model.title : 'Imported state diagram', format);
  }
});
