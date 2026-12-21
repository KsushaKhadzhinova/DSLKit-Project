import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TEMPLATES, parseDiagram } from '../../site/js/notations/index.js';
import { linksOf, reverseLink, setLinkLabel } from '../../site/js/utils/link-properties.js';

test('the links of a block are read from the lines of the code', () => {
  const code = 'diagram x "T"\nflow a -> b "go"\nflow b -> c\nA --|> B\nA -> B : call\npath a -> c\nnot a link';
  assert.deepEqual(linksOf(code, 'b'), [
    { line: 2, from: 'a', to: 'b', kind: 'flow', label: 'go', directed: true },
    { line: 3, from: 'b', to: 'c', kind: 'flow', label: '', directed: true },
  ]);
  assert.deepEqual(linksOf(code, 'A'), [
    { line: 4, from: 'A', to: 'B', kind: '', label: '', directed: true },
    { line: 5, from: 'A', to: 'B', kind: '', label: 'call', directed: true },
  ]);
  assert.deepEqual(linksOf(code, 'zz'), []);
  assert.deepEqual(linksOf('diagram graph "G"\nedge a -- b', 'a'), [{ line: 2, from: 'a', to: 'b', kind: 'edge', label: '', directed: false }]);
});

test('a label is written into its own line only, with quotes or after a colon', () => {
  const code = 'diagram x "T"\nflow a -> b "go" weight=2\nflow b -> c\nA -> B : call\nA --> B : x';
  assert.equal(setLinkLabel(code, 2, 'run "now"').split('\n')[1], 'flow a -> b "run \\"now\\"" weight=2');
  assert.equal(setLinkLabel(code, 3, '  two   words ').split('\n')[2], 'flow b -> c "two words"');
  assert.equal(setLinkLabel(code, 4, 'reply').split('\n')[3], 'A -> B : reply');
  assert.equal(setLinkLabel(code, 2, '').split('\n')[1], 'flow a -> b weight=2');
  assert.equal(setLinkLabel(code, 1, 'x'), null);
  assert.equal(setLinkLabel(code, 99, 'x'), null);
  const escaped = setLinkLabel(code, 3, 'back\\slash');
  assert.equal(linksOf(escaped, 'c')[0].label, 'back\\slash');
  assert.equal(reverseLink(escaped, 3).split('\n')[2], 'flow c -> b "back\\\\slash"');
});

test('a directed link is reversed, an undirected or unknown one is not', () => {
  const code = 'diagram x "T"\nflow a -> b "go"\nedge a -- b\nA --|> B : is';
  assert.equal(reverseLink(code, 2).split('\n')[1], 'flow b -> a "go"');
  assert.equal(reverseLink(code, 4).split('\n')[3], 'B --|> A : is');
  assert.equal(reverseLink(code, 3), null);
  assert.equal(reverseLink(code, 1), null);
  assert.equal(reverseLink(code, 50), null);
});

test('a label written to a link of a template is read by the notation', () => {
  const code = setLinkLabel(TEMPLATES.dfd, linksOf(TEMPLATES.dfd, 'Customer')[0].line, 'NEWLABEL');
  assert.ok(parseDiagram(code).edges.some((edge) => edge.label === 'NEWLABEL'));
});

test('lines that only look like links are not listed', () => {
  const lines = ['-> a', 'x y z a -> b', 'a ->', 'Bad a -> b', '"q" -> b', 'a -> "q"', 'a -> :x', 'plain text'];
  lines.forEach((line) => assert.deepEqual(linksOf(`diagram x "T"\n${line}`, 'a'), [], line));
  assert.equal(setLinkLabel('diagram x "T"\nBad a -> b', 2, 'x'), null);
});

test('a label with an open quote or a colon next to the target is read as the notation writes it', () => {
  const open = linksOf('diagram x "T"\nflow a -> b "open', 'a');
  assert.equal(open[0].label, '');
  assert.equal(linksOf('diagram x "T"\nA -> B: call', 'A')[0].label, 'call');
  assert.equal(linksOf('diagram x "T"\nflow a -> b weight=2', 'a')[0].label, '');
  assert.equal(setLinkLabel('diagram x "T"\nA -> B: call', 2, 'ok').split('\n')[1], 'A -> B : ok');
  assert.equal(linksOf('diagram x "T"\n  flow a -> b "q\\"x"', 'a')[0].label, 'q"x');
});
