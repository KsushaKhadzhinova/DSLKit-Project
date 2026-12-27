import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeRule } from '../../site/js/notations/rules.js';
import { formatProblem, parseDiagram } from '../../site/js/notations/index.js';

const found = (source, code) => parseDiagram(source).problems.filter((item) => item.code === code);
const DFD = (body) => `diagram dfd "T"\nentity e "Client"\nprocess p "Accept order"\nprocess q "Check order"\n${body}`;

test('links of one kind in both directions are hinted once per pair', () => {
  const list = found(DFD('flow p -> q "x"\nflow q -> p "x"\nflow q -> p "y"'), 'typical-two-way');
  assert.equal(list.length, 1);
  assert.equal(list[0].severity, 'info');
  assert.match(formatProblem(list[0], 'en'), /p → q.*q → p/);
  assert.equal(found(DFD('flow p -> q "x"\nflow q -> p "y"'), 'typical-two-way').length, 0);
  assert.equal(found(DFD('flow p -> q "x"'), 'typical-two-way').length, 0);
});

test('a long name is hinted', () => {
  const long = 'a'.repeat(41);
  const list = found(`diagram dfd "T"\nprocess p "${long}"\nprocess q "${'b'.repeat(40)}"`, 'typical-long-label');
  assert.equal(list.length, 1);
  assert.match(formatProblem(list[0], 'ru'), /41/);
});

test('more than seven outgoing links are hinted', () => {
  const body = (n) => Array.from({ length: n }, (_, i) => `process t${i} "Task number ${i}"\nflow p -> t${i} "go"`).join('\n');
  assert.equal(found(DFD(body(8)), 'typical-fan-out').length, 1);
  assert.equal(found(DFD(body(7)), 'typical-fan-out').length, 0);
});

test('each typical mistake is bound to a registered rule with its source and fix', () => {
  ['typical-two-way', 'typical-long-label', 'typical-fan-out'].forEach((code) => {
    const rule = describeRule(code, 'en');
    assert.equal(rule.level, 'hint');
    assert.match(rule.fix, /How to fix/);
    assert.equal(describeRule(code, 'ru').rule.startsWith('Правило'), true);
  });
});

test('a Petri net may send arcs both ways', () => {
  assert.equal(found('diagram petri\nplace p\ntransition t\narc p -> t\narc t -> p', 'typical-two-way').length, 0);
});
