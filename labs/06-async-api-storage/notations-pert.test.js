import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NOTATIONS, TEMPLATES, TEMPLATES_RU, formatProblem, generate, parseDiagram, renderNotation } from '../../site/js/notations/index.js';
import { criticalPath, expectedTime } from '../../site/js/notations/pert.js';

const codes = (source) =>
  parseDiagram(source)
    .problems.filter((item) => item.severity !== 'info')
    .map((item) => `${item.severity}:${item.code}`);
const A = 'activity a "A" o=1 m=2 p=3';

test('PERT is registered, its templates are clean in both languages, it draws and exports to three formats', () => {
  assert.ok(NOTATIONS.pert.name.ru && NOTATIONS.pert.name.en && NOTATIONS.pert.short);
  [TEMPLATES.pert, TEMPLATES_RU.pert].forEach((source) => {
    assert.deepEqual(codes(source), []);
    const model = parseDiagram(source);
    assert.equal(model.notation, 'pert');
    assert.match(renderNotation(model), /te = 4/);
    ['graphviz', 'mermaid', 'plantuml'].forEach((format) => assert.ok(generate(model, format).length > 20, format));
  });
});

test('the expected time is (o + 4m + p) / 6, a single duration is taken as it is, an event takes no time', () => {
  const node = (kind, attrs) => ({ kind, attrs });
  assert.equal(expectedTime(node('activity', { o: '2', m: '4', p: '9' })), 4.5);
  assert.equal(expectedTime(node('activity', { duration: '7' })), 7);
  assert.equal(expectedTime(node('activity', { duration: 'x' })), null);
  assert.equal(expectedTime(node('activity', { o: '1', m: '2' })), null);
  assert.equal(expectedTime(node('event', {})), 0);
});

test('every activity needs a number time: one duration or the three estimates in order', () => {
  assert.deepEqual(codes(`diagram pert\n${A}`), ['warning:isolated']);
  assert.deepEqual(codes('diagram pert\nactivity a "A" duration=3'), ['warning:isolated']);
  assert.ok(codes('diagram pert\nactivity a "A"').includes('warning:pert-no-time'));
  assert.ok(codes('diagram pert\nactivity a "A" duration=soon').includes('error:pert-time'));
  assert.ok(codes('diagram pert\nactivity a "A" duration').includes('error:pert-time'));
  assert.ok(codes('diagram pert\nactivity a "A" duration=3 o=1 m=2 p=3').includes('warning:pert-both'));
  assert.ok(codes('diagram pert\nactivity a "A" o=1 m=2').includes('error:pert-estimate-missing'));
  assert.ok(codes('diagram pert\nactivity a "A" o=1 m=two p=3').includes('error:pert-time'));
  assert.ok(codes('diagram pert\nactivity a "A" o=5 m=2 p=3').includes('error:pert-order'));
  assert.ok(codes('diagram pert\nactivity a "A" o=1 m=4 p=3').includes('error:pert-order'));
});

test('a network has one start, one end and no loops; the critical path is told as a hint', () => {
  const chain = `diagram pert\n${A}\nactivity b "B" duration=4\nactivity c "C" duration=1\nprecedes a -> b\nprecedes b -> c`;
  assert.deepEqual(codes(chain), []);
  const model = parseDiagram(chain);
  const hint = model.problems.find((item) => item.code === 'pert-critical');
  assert.equal(hint.severity, 'info');
  assert.match(formatProblem(hint, 'en'), /a → b → c.*7/);
  assert.ok(codes(`${chain}\nactivity d "D" duration=1\nprecedes d -> b`).includes('warning:pert-many-starts'));
  assert.ok(codes(`${chain}\nactivity d "D" duration=1\nprecedes b -> d`).includes('warning:pert-many-ends'));
  assert.ok(codes(`${chain}\nprecedes c -> a`).includes('error:pert-cycle'));
  assert.ok(codes(`${chain}\nactivity lone "Lone" duration=1`).includes('warning:isolated'));
  assert.ok(codes('diagram pert\nactivity a "A" duration=1\nprecedes a -> a').includes('error:strict-self-loop'));
  assert.equal(parseDiagram('diagram pert').problems.length, 0);
});

test('the critical path follows the longest chain and prefers the longer chain on a tie', () => {
  const model = parseDiagram(
    'diagram pert\nevent s\nactivity a "A" duration=2\nactivity b "B" duration=5\nevent e\nprecedes s -> a\nprecedes s -> b\nprecedes a -> e\nprecedes b -> e',
  );
  assert.deepEqual(criticalPath(model), { length: 5, path: ['s', 'b', 'e'] });
  assert.deepEqual(criticalPath({ nodes: [], edges: [] }), { length: 0, path: [] });
});
