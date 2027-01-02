// Contest A (import/export): tests that FAIL on the current code. They are not matched by the `*.test.js` glob of `npm test`,
// so the required checks stay green; the optional workflow `contest.yml` runs them with `node --test tests/contest/`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseDiagram } from '../../site/js/notations/index.js';
import { importDiagram } from '../../site/js/utils/import-diagram.js';
import { exportText } from '../../site/js/export/text-formats.js';

const GOST = (label) => `diagram gost "T"\nstart s "Start"\nprocess p "${label}"\nend e "End"\nflow s -> p\nflow p -> e`;
const stripSource = (text) => text.replace(/.*dslkit-source.*\n?/g, '');

test('A1: a backslash in a Mermaid label survives the import', () => {
  const out = exportText(GOST('a\\b'), 'mermaid');
  assert.equal(out.ok, true);
  const imported = importDiagram(stripSource(out.text));
  assert.equal(imported.ok, true);
  assert.ok(
    parseDiagram(imported.dsl).nodes.some((node) => node.label === 'a\\b'),
    imported.dsl,
  );
});

test('A2: a Mermaid line whose node id is an emoji is reported as skipped, not dropped silently', () => {
  const result = importDiagram('flowchart TD\n😀-->B\nA-->B');
  assert.equal(result.ok, true);
  const kept = result.dsl.includes('😀') || result.skipped.length > 0;
  assert.equal(kept, true, JSON.stringify(result));
});

test('A3: a flowchart exported to PlantUML is not read back as a sequence diagram of bare nodes', () => {
  const out = exportText(GOST('x'), 'plantuml');
  assert.equal(out.ok, true);
  const imported = importDiagram(stripSource(out.text));
  const wrong = imported.ok && /^diagram uml sequence/.test(imported.dsl);
  assert.equal(wrong, false, imported.dsl);
});

test('A4: an undirected Mermaid link (---) is not imported as a directed edge', () => {
  const result = importDiagram('flowchart TD\nA --- B');
  assert.equal(result.ok, true);
  assert.doesNotMatch(result.dsl, /mode directed/, result.dsl);
});

test('A5: a two-way Mermaid arrow (<-->) gives two edges', () => {
  const result = importDiagram('flowchart TD\nA <--> B');
  assert.equal(result.ok, true);
  assert.equal((result.dsl.match(/^edge /gm) ?? []).length, 2, result.dsl);
});
