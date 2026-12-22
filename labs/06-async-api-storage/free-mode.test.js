import test from 'node:test';
import assert from 'node:assert/strict';
import { FREE_LINE, isFreeSource, withMode, applyFreeMode, strictCount } from '../../site/js/notations/free-mode.js';
import { parseDiagram } from '../../site/js/notations/index.js';

test('a text without the line is strict, with the line it is free', () => {
  assert.equal(isFreeSource('diagram flowchart "A"\na -> b'), false);
  assert.equal(isFreeSource(`diagram flowchart "A"\n${FREE_LINE}`), true);
  assert.equal(isFreeSource('  //  DSLKit-Mode:  free  '), true);
});

test('switching to free and back leaves the text as it was', () => {
  const text = 'diagram flowchart "A"\nnode a "A"';
  const free = withMode(text, true);
  assert.equal(free, `${text}\n${FREE_LINE}`);
  assert.equal(withMode(free, true), free);
  assert.equal(withMode(`${text}\n\n\n`, true), free);
  assert.equal(withMode(free, false), text);
  assert.equal(withMode(text, false), text);
});

test('the line is a comment: the parser reads the same model with or without it', () => {
  const text = 'diagram uml class "A"\nclass A\nclass B\ninherit A -> B';
  const a = parseDiagram(text);
  const b = parseDiagram(withMode(text, true));
  assert.deepEqual(b.problems, a.problems);
  assert.equal(b.title, a.title);
  assert.equal(b.problems.length, a.problems.length);
});

test('free mode keeps syntax errors and turns rules into soft hints', () => {
  const list = [
    { code: 'syntax', severity: 'error', line: 2 },
    { code: 'strict-self-loop', severity: 'error', line: 3 },
    { code: 'flow-no-start', severity: 'warning', line: 1 },
    { code: 'note', severity: 'info', line: 1 },
  ];
  const out = applyFreeMode(list);
  assert.deepEqual(
    out.map((p) => p.severity),
    ['error', 'info', 'info', 'info'],
  );
  assert.equal(out[1].soft, true);
  assert.equal(out[3].soft, undefined);
  assert.equal(strictCount(list), 2);
});
