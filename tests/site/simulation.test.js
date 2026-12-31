import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { parseDiagram } from '../../site/js/notations/index.js';
import { MAX_STEPS, canSimulate, enabledNodes, runSimulation, startSimulation, stepSimulation } from '../../site/js/simulation/engine.js';
import { SPEEDS, createPlayer, delayOf } from '../../site/js/simulation/player.js';
import { renderSimulation } from '../../site/js/components/simulation-view.js';
import { render } from '../../site/js/components/model-panel-view.js';
import { createModelPanel } from '../../site/js/components/model-panel.js';

const lines = (...rows) => rows.join(String.fromCharCode(10));
const model = (...rows) => parseDiagram(lines(...rows));
const ids = (state) => state.trace.map((item) => item.id);

const LINEAR = model('diagram bpmn "x"', 'start s', 'task a "A"', 'end e', 'flow s -> a', 'flow a -> e');
const FORK = model(
  'diagram bpmn "x"',
  'start s',
  'parallel f',
  'task a',
  'task b',
  'parallel j',
  'end e',
  'flow s -> f',
  'flow f -> a',
  'flow f -> b',
  'flow a -> j',
  'flow b -> j',
  'flow j -> e',
);
const CHOICE = model(
  'diagram bpmn "x"',
  'start s',
  'exclusive x',
  'task a',
  'task b',
  'end e',
  'flow s -> x',
  'flow x -> a "yes"',
  'flow x -> b "no"',
  'flow a -> e',
  'flow b -> e',
);
const INCLUSIVE = model(
  'diagram bpmn "x"',
  'start s',
  'inclusive i',
  'task a',
  'task b',
  'end e',
  'flow s -> i',
  'flow i -> a',
  'flow i -> b',
  'flow a -> e',
  'flow b -> e',
);
const LOOP = model('diagram bpmn "x"', 'start s', 'task a', 'task b', 'end e', 'flow s -> a', 'flow a -> b', 'flow b -> a', 'flow b -> e');
const STUCK = model('diagram bpmn "x"', 'start s', 'task a', 'task c', 'parallel j', 'end e', 'flow s -> a', 'flow a -> j', 'flow c -> j', 'flow j -> e');
const POOLS = model('diagram bpmn "x"', 'pool p "P"', 'start s pool=p', 'task a pool=p', 'end e pool=p', 'flow s -> a', 'flow a -> e');
const NET = model('diagram petri "n"', 'place p tokens=2', 'transition t', 'place q', 'arc p -> t weight=2', 'arc t -> q');
const NET_LOOP = model('diagram petri "n"', 'place p tokens=1', 'transition t', 'arc p -> t', 'arc t -> p');
const NET_DEAD = model('diagram petri "n"', 'place p', 'transition t', 'arc p -> t');

test('a linear BPMN process runs from the start to the end', () => {
  const state = runSimulation(LINEAR);
  assert.deepEqual(ids(state), ['s', 'a', 'e']);
  assert.deepEqual(
    state.trace.map((item) => item.action),
    ['start', 'fire', 'end'],
  );
  assert.equal(state.status, 'done');
  assert.equal(state.step, 2);
  assert.equal(state.trace[1].label, 'A');
});

test('the run is deterministic: the same code gives the same trace', () => {
  assert.deepEqual(runSimulation(CHOICE), runSimulation(CHOICE));
  assert.deepEqual(ids(runSimulation(CHOICE)), ['s', 'x', 'a', 'e']);
});

test('a parallel gateway splits the token and waits for both branches', () => {
  const first = startSimulation(FORK);
  const afterSplit = stepSimulation(FORK, first);
  assert.deepEqual(afterSplit.trace.at(-1).gave, ['a', 'b']);
  const afterA = stepSimulation(FORK, afterSplit);
  assert.deepEqual(enabledNodes(FORK, afterA), ['b']);
  assert.deepEqual(ids(runSimulation(FORK)), ['s', 'f', 'a', 'b', 'j', 'e']);
});

test('a chosen node goes first and an unknown choice falls back to the first one', () => {
  const state = stepSimulation(FORK, startSimulation(FORK));
  assert.equal(stepSimulation(FORK, state, { node: 'b' }).last, 'b');
  assert.equal(stepSimulation(FORK, state, { node: 'zzz' }).last, 'a');
});

test('an exclusive gateway takes the chosen flow, else the first', () => {
  assert.deepEqual(ids(runSimulation(CHOICE, { x: 'b' })), ['s', 'x', 'b', 'e']);
  assert.deepEqual(ids(runSimulation(CHOICE, { x: 'nowhere' })), ['s', 'x', 'a', 'e']);
});

test('an inclusive gateway takes every flow, or only the chosen one', () => {
  assert.deepEqual(ids(runSimulation(INCLUSIVE)), ['s', 'i', 'a', 'b', 'e', 'e']);
  assert.deepEqual(ids(runSimulation(INCLUSIVE, { i: 'b' })), ['s', 'i', 'b', 'e']);
});

test('a loop stops at the step limit', () => {
  const state = runSimulation(LOOP, { b: 'a' }, 20);
  assert.equal(state.status, 'limit');
  assert.equal(state.step, 20);
  assert.equal(MAX_STEPS, 500);
  assert.equal(runSimulation(NET_LOOP).status, 'limit');
});

test('tokens that wait forever are a deadlock, and pools are ignored', () => {
  assert.equal(runSimulation(STUCK).status, 'deadlock');
  assert.deepEqual(ids(runSimulation(POOLS)), ['s', 'a', 'e']);
  assert.equal(stepSimulation(STUCK, runSimulation(STUCK)).step, runSimulation(STUCK).step);
});

test('a BPMN diagram with no start event has nothing to run', () => {
  const none = model('diagram bpmn "x"', 'task a');
  assert.equal(startSimulation(none).status, 'done');
});

test('a Petri net fires transitions by the weights of the arcs', () => {
  const state = runSimulation(NET);
  assert.deepEqual(state.marking, { p: 0, q: 1 });
  assert.equal(state.status, 'deadlock');
  assert.deepEqual(state.holders, ['q']);
  assert.equal(runSimulation(NET_DEAD).status, 'deadlock');
  assert.equal(runSimulation(NET_DEAD).step, 0);
});

test('canSimulate wants BPMN or Petri with no errors', () => {
  assert.equal(canSimulate(LINEAR), true);
  assert.equal(canSimulate(NET), true);
  assert.equal(canSimulate(model('diagram dfd "x"', 'process a')), false);
  assert.equal(canSimulate(model('diagram bpmn "x"', 'flow a -> b')), false);
  assert.equal(canSimulate(model('diagram bpmn "x"', 'pool p')), false);
  assert.equal(canSimulate({ notation: 'bpmn', empty: true, problems: [], nodes: [] }), false);
  assert.equal(canSimulate(null), false);
});

test('the player steps, plays on a timer, pauses, changes speed and resets', () => {
  const timers = [];
  const cleared = [];
  const seen = [];
  const player = createPlayer({
    model: LINEAR,
    onChange: (state, flags) => seen.push([state.step, flags.playing, flags.speed]),
    setTimer: (fn, delay) => {
      timers.push({ fn, delay });
      return timers.length;
    },
    clearTimer: (id) => cleared.push(id),
  });
  assert.equal(player.state().step, 0);
  player.step();
  assert.equal(player.state().step, 1);
  player.play();
  player.play();
  assert.equal(timers.length, 1);
  assert.equal(timers[0].delay, 1000);
  assert.equal(player.playing(), true);
  player.setSpeed(4);
  assert.equal(timers.at(-1).delay, 250);
  assert.deepEqual(cleared, [1]);
  player.setSpeed(3);
  assert.equal(timers.at(-1).delay, 1000);
  timers.at(-1).fn();
  assert.equal(player.state().status, 'done');
  assert.equal(player.playing(), false);
  player.play();
  assert.equal(timers.length, 3);
  player.setSpeed(2);
  player.pause();
  player.pause();
  player.reset();
  assert.equal(player.state().step, 0);
  player.play();
  timers.at(-1).fn();
  assert.equal(player.playing(), true);
  assert.equal(delayOf(0.5), 2000);
  assert.equal(delayOf(7), 1000);
  assert.deepEqual(SPEEDS, [0.5, 1, 2, 4]);
  assert.ok(seen.length > 5);
});

test('the player works with the real timers', () => {
  const player = createPlayer({ model: LINEAR, limit: 1 });
  player.setSpeed(2);
  player.play();
  player.pause();
  assert.equal(player.playing(), false);
});

const dom = () => {
  const { document } = new JSDOM('<body></body>').window;
  return document;
};

test('the simulation view steps, plays, shows the trace and marks the canvas', () => {
  const root = dom();
  const marks = [];
  const timers = [];
  const code = lines('diagram bpmn "x"', 'start s', 'task a "A"', 'end e', 'flow s -> a', 'flow a -> e');
  const { section, player } = renderSimulation({
    root,
    lang: 'en',
    code,
    highlight: (holders, last) => marks.push([holders, last]),
    setTimer: (fn) => timers.push(fn) && timers.length,
    clearTimer: () => {},
  });
  root.body.append(section);
  const [step, play, reset] = [...section.querySelectorAll('button')];
  assert.equal(section.querySelector('[role=status]').textContent, 'Ready for a step. Steps: 0.');
  assert.equal(section.querySelectorAll('li').length, 1);
  step.click();
  assert.deepEqual(marks.at(-1), [['e'], 'a']);
  play.click();
  assert.equal(play.textContent, 'Pause');
  play.click();
  assert.equal(play.textContent, 'Play');
  play.click();
  timers.at(-1)();
  assert.equal(section.querySelector('[role=status]').textContent, 'The process is finished. Steps: 2.');
  assert.equal(play.disabled, true);
  assert.equal(section.querySelectorAll('li').length, 3);
  reset.click();
  assert.equal(player.state().step, 0);
  const select = section.querySelector('select');
  select.value = '4';
  select.dispatchEvent(new root.defaultView.Event('change'));
});

test('the view says why it cannot run, in both languages, and stops the previous player', () => {
  const root = dom();
  const first = renderSimulation({ root, lang: 'ru', code: lines('diagram bpmn "x"', 'start s', 'task a', 'end e', 'flow s -> a', 'flow a -> e') });
  first.section.querySelectorAll('button')[1].click();
  const marks = [];
  const second = renderSimulation({ root, lang: 'ru', code: 'diagram dfd "x"', highlight: (...args) => marks.push(args) });
  assert.equal(first.player.playing(), false);
  assert.equal(second.player, null);
  assert.equal(second.section, null);
  assert.deepEqual(marks, [[[], null]]);
  const broken = renderSimulation({ root, lang: 'ru', code: 'diagram bpmn "x"\nflow a -> b' });
  assert.match(broken.section.textContent, /нет ошибок/);
  const lone = renderSimulation({ root, lang: 'en', code: 'diagram dfd "x"' });
  assert.equal(lone.player, null);
  assert.match(renderSimulation({ root, lang: 'en', code: 'diagram bpmn "x"\nflow a -> b' }).section.textContent, /no errors/);
});

test('a deadlock and the limit are told to the reader', () => {
  const root = dom();
  const stuck = renderSimulation({ root, lang: 'en', code: lines('diagram petri "n"', 'place p', 'transition t', 'arc p -> t') });
  assert.match(stuck.section.textContent, /Deadlock/);
  const loop = renderSimulation({ root, lang: 'en', code: lines('diagram petri "n"', 'place p tokens=1', 'transition t', 'arc p -> t', 'arc t -> p') });
  assert.equal(loop.player.state().status, 'ready');
});

test('the model tab draws the simulation under the metrics, and the shell passes the highlight on', async () => {
  const root = dom();
  const body = root.createElement('div');
  const code = lines('diagram bpmn "x"', 'start s', 'task a', 'end e', 'flow s -> a', 'flow a -> e');
  await render({ root, lang: 'en', body, code });
  assert.equal(body.querySelectorAll('section').length, 3);
  const marks = [];
  const panel = createModelPanel({ root, lang: 'en', getCode: () => code, highlight: (holders) => marks.push(holders) });
  assert.equal(await panel.refresh(), true);
  assert.deepEqual(marks.at(-1), ['a']);
});

test('two drawings at once leave one set of sections: the newest wins', async () => {
  const root = dom();
  const body = root.createElement('div');
  const code = lines('diagram bpmn "x"', 'start s', 'task a', 'end e', 'flow s -> a', 'flow a -> e');
  await Promise.all([render({ root, lang: 'en', body, code }), render({ root, lang: 'en', body, code })]);
  assert.equal(body.querySelectorAll('.simulation').length, 1);
});
