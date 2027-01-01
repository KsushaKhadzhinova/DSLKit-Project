import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { render } from '../../site/js/components/model-panel-view.js';
import { formatProblem } from '../../site/js/notations/messages.js';
import { MARKING_LIMIT, precheck } from '../../site/js/notations/precheck.js';
import { RULES } from '../../site/js/notations/rules.js';
import { TEMPLATES } from '../../site/js/notations/templates.js';

const NL = String.fromCharCode(10);
const src = (...lines) => lines.join(NL);
const codes = (result) => result.problems.map((item) => item.code);

test('the templates of BPMN and Petri nets are ready to run', () => {
  assert.deepEqual(
    codes(precheck(TEMPLATES.bpmn)).filter((code) => code !== 'sim-petri-endless'),
    [],
  );
  const net = precheck(TEMPLATES.petri);
  assert.equal(net.errors, 0);
  assert.deepEqual(codes(net), ['sim-petri-endless']);
});

test('other notations are not simulated', () => {
  assert.deepEqual(precheck(TEMPLATES.dag), { notation: 'dag', supported: false, problems: [], errors: 0 });
  assert.equal(precheck('').supported, false);
});

test('BPMN: no start, no end, an unreachable node and a dead end come from the flow rules of the registry', () => {
  const result = precheck(src('diagram bpmn "T"', 'task a "A"', 'task b "B"', 'flow a -> b'));
  assert.deepEqual(codes(result), ['flow-no-start', 'flow-no-end']);
  const lost = precheck(src('diagram bpmn "T"', 'start s "S"', 'task a "A"', 'task b "B"', 'end e "E"', 'flow s -> a', 'flow a -> e'));
  assert.deepEqual(codes(lost), ['flow-unreachable']);
  const dead = precheck(src('diagram bpmn "T"', 'start s "S"', 'task a "A"', 'end e "E"', 'flow s -> a'));
  assert.ok(codes(dead).includes('flow-dead-end'));
  assert.ok(dead.errors > 0);
});

test('BPMN: a loop without an exit is found once and names the way round; a loop with an exit is fine', () => {
  const trapped = precheck(
    src('diagram bpmn "T"', 'start s "S"', 'task a "A"', 'task b "B"', 'end e "E"', 'flow s -> a', 'flow a -> b', 'flow b -> a', 'flow s -> e'),
  );
  const loops = trapped.problems.filter((item) => item.code === 'sim-loop-no-exit');
  assert.equal(loops.length, 1);
  assert.equal(loops[0].params.path, 'a -> b -> a');
  assert.equal(trapped.errors, 1);
  assert.match(formatProblem(loops[0], 'en'), /Loop a -> b -> a has no exit/);
  assert.match(formatProblem(loops[0], 'ru'), /Цикл a -> b -> a без выхода/);
  const twice = precheck(
    src(
      'diagram bpmn "T"',
      'start s "S"',
      'task a "A"',
      'task b "B"',
      'task c "C"',
      'task d "D"',
      'end e "E"',
      'flow s -> a',
      'flow a -> b',
      'flow b -> a',
      'flow s -> c',
      'flow c -> d',
      'flow d -> c',
      'flow s -> e',
    ),
  );
  assert.equal(twice.problems.filter((item) => item.code === 'sim-loop-no-exit').length, 2);
  const open = precheck(
    src(
      'diagram bpmn "T"',
      'start s "S"',
      'task a "A"',
      'exclusive g "G"',
      'end e "E"',
      'flow s -> a',
      'flow a -> g',
      'flow g -> a "again"',
      'flow g -> e "done"',
    ),
  );
  assert.equal(codes(open).includes('sim-loop-no-exit'), false);
});

test('BPMN: message flows and pools do not make a loop', () => {
  const result = precheck(
    src(
      'diagram bpmn "T"',
      'pool p1 "A"',
      'pool p2 "B"',
      'start s "S" in=p1',
      'task a "A" in=p1',
      'end e "E" in=p1',
      'task b "B" in=p2',
      'flow s -> a',
      'flow a -> e',
      'message a -> b',
      'message b -> a',
    ),
  );
  assert.equal(codes(result).includes('sim-loop-no-exit'), false);
});

test('a source that is not read keeps its own errors and skips the walk', () => {
  const result = precheck(src('diagram petri "T"', 'place p "P" tokens=x', 'transition t "T"', 'arc p -> t'));
  assert.deepEqual(codes(result), ['petri-tokens']);
  assert.equal(result.errors, 1);
});

test('Petri: no tokens means no start', () => {
  const result = precheck(src('diagram petri "T"', 'place p "P"', 'transition t "T"', 'arc p -> t'));
  assert.deepEqual(codes(result), ['sim-petri-no-tokens']);
  assert.equal(result.errors, 1);
});

test('Petri: a transition that never fires, a deadlock and an isolated element', () => {
  const result = precheck(
    src(
      'diagram petri "T"',
      'place a "A" tokens=1',
      'place b "B"',
      'place c "C"',
      'place z "Z"',
      'transition t "T"',
      'transition u "U"',
      'arc a -> t',
      'arc t -> b',
      'arc c -> u',
      'arc u -> b',
    ),
  );
  assert.deepEqual(codes(result).sort(), ['isolated', 'sim-petri-dead-transition', 'sim-petri-deadlock']);
  const dead = result.problems.find((item) => item.code === 'sim-petri-dead-transition');
  assert.equal(dead.params.id, 'u');
  const lock = result.problems.find((item) => item.code === 'sim-petri-deadlock');
  assert.equal(lock.params.marking, '{b=1}');
  assert.equal(result.errors, 0);
});

test('Petri: an endless net gets a hint, an unbounded one stops at the limit', () => {
  const unbounded = precheck(src('diagram petri "T"', 'place p "P" tokens=1', 'transition t "T"', 'arc p -> t', 'arc t -> p weight=2'));
  assert.deepEqual(codes(unbounded), ['sim-petri-limit']);
  assert.equal(unbounded.problems[0].params.limit, MARKING_LIMIT);
  assert.match(formatProblem(unbounded.problems[0], 'ru'), /Разметок больше 2000/);
});

test('every new rule is in the registry with both languages', () => {
  ['sim-loop-no-exit', 'sim-petri-no-tokens', 'sim-petri-dead-transition', 'sim-petri-deadlock', 'sim-petri-endless', 'sim-petri-limit'].forEach((id) => {
    const rule = RULES.get(id);
    assert.ok(rule.message.ru && rule.message.en && rule.fix.ru && rule.fix.en);
  });
});

const page = () => new JSDOM('<!doctype html><html><body></body></html>').window.document;
const draw = (code, lang = 'en', showLine) => {
  const root = page();
  const body = root.createElement('div');
  root.body.append(body);
  render({ root, lang, body, code, showLine });
  return { root, body };
};

test('the panel shows the check above the run button; a clean model can be run', () => {
  const { root, body } = draw(TEMPLATES.bpmn);
  assert.match(body.querySelector('.model-panel__check').textContent, /No remarks/);
  const run = body.querySelector('.model-panel__check > button');
  assert.equal(run.disabled, false);
  assert.equal(body.firstElementChild.className.includes('model-panel__check'), true);
  let heard = null;
  root.addEventListener('dslkit:simulate', (event) => (heard = event.detail));
  run.click();
  assert.deepEqual(heard, { notation: 'bpmn' });
});

test('errors list the rule, the fix and a jump to the line, and block the run', () => {
  const jumps = [];
  const { body } = draw(
    src('diagram bpmn "T"', 'start s "S"', 'task a "A"', 'task b "B"', 'end e "E"', 'flow s -> a', 'flow a -> b', 'flow b -> a', 'flow s -> e'),
    'ru',
    (line) => jumps.push(line),
  );
  const issue = body.querySelector('.model-panel__issue--error');
  assert.match(issue.textContent, /Цикл a -> b -> a без выхода/);
  assert.match(issue.textContent, /Как исправить/);
  issue.querySelector('button').click();
  assert.deepEqual(jumps, [7]);
  assert.equal(body.querySelector('.model-panel__check > button').disabled, true);
  assert.match(body.querySelector('[role=status]').textContent, /Запуск закрыт: исправьте ошибки \(1\)/);
});

test('warnings do not block the run, and a notation without a run says so', () => {
  const warned = draw(src('diagram petri "T"', 'place a "A" tokens=1', 'transition t "T"', 'arc a -> t'));
  assert.ok(warned.body.querySelector('.model-panel__issue--warning'));
  assert.equal(warned.body.querySelector('.model-panel__check > button').disabled, false);
  const other = draw(TEMPLATES.dag, 'ru');
  assert.match(other.body.querySelector('.model-panel__check').textContent, /есть для BPMN и сетей Петри/);
  assert.equal(other.body.querySelector('.model-panel__check > button'), null);
  const defaults = new JSDOM('<!doctype html><body></body>').window.document;
  const body = defaults.createElement('div');
  render({ root: defaults, lang: 'en', body, code: TEMPLATES.bpmn });
  body.querySelector('.model-panel__check').querySelector('button').click();
  const bad = draw(TEMPLATES.petri.replace('tokens=2', ''));
  bad.body.querySelector('.model-panel__issue button').click();
});
