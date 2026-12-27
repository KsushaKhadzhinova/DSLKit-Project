import { findCycle } from './common.js';
import { parseDiagram } from './index.js';
import { ruleProblem } from './rules.js';
import { enabledTransitions, fire, initialMarking } from './specs.js';

// The check before a simulation. It is built on the registry of the notation rules: the start, the end, the unreachable nodes and the dead ends
// of a BPMN process are the flow rules the parser already reports; the loop without an exit and the Petri net checks are rules of the registry too.
export const SIMULATED = ['bpmn', 'petri'];
export const MARKING_LIMIT = 2000;

// The registered rules that stop or warn a run, by notation.
const REUSED = {
  bpmn: ['flow-no-start', 'flow-no-end', 'flow-unreachable', 'flow-dead-end'],
  petri: ['isolated'],
};

const flowEdges = (model) => {
  const ids = new Set(model.nodes.filter((node) => node.kind !== 'pool' && node.kind !== 'lane').map((node) => node.id));
  return model.edges.filter((edge) => edge.kind !== 'message' && ids.has(edge.from) && ids.has(edge.to));
};

const closure = (seeds, edges, forward) => {
  const seen = new Set(seeds);
  const queue = [...seeds];
  while (queue.length > 0) {
    const id = queue.shift();
    edges
      .filter((edge) => (forward ? edge.from : edge.to) === id)
      .forEach((edge) => {
        const next = forward ? edge.to : edge.from;
        if (!seen.has(next)) {
          seen.add(next);
          queue.push(next);
        }
      });
  }
  return seen;
};

// A loop that is reached from a start and from which no end can be reached: the run goes round it for ever.
const loopsWithoutExit = (model) => {
  const edges = flowEdges(model);
  const reached = closure(
    model.nodes.filter((node) => node.kind === 'start').map((node) => node.id),
    edges,
    true,
  );
  const canExit = closure(
    model.nodes.filter((node) => node.kind === 'end').map((node) => node.id),
    edges,
    false,
  );
  let trapped = edges.filter((edge) => reached.has(edge.from) && !canExit.has(edge.from) && !canExit.has(edge.to));
  const out = [];
  for (let cycle = findCycle(trapped); cycle.length > 0; cycle = findCycle(trapped)) {
    const members = new Set(cycle.map((edge) => edge.from));
    const path = [...cycle.map((edge) => edge.from), cycle[0].from].join(' -> ');
    out.push(ruleProblem('sim-loop-no-exit', cycle[0].line, { path }));
    trapped = trapped.filter((edge) => !members.has(edge.from) && !members.has(edge.to));
  }
  return out;
};

const keyOf = (marking) => JSON.stringify(Object.entries(marking));
const show = (marking) =>
  `{${Object.entries(marking)
    .filter(([, count]) => count > 0)
    .map(([id, count]) => `${id}=${count}`)
    .join(', ')}}`;

// The token game, every reachable marking up to the limit: which transitions ever fire and which markings are dead.
const petriProblems = (model) => {
  const start = initialMarking(model);
  const places = model.nodes.filter((node) => node.kind === 'place');
  if (!places.some((node) => node.tokens > 0)) return [ruleProblem('sim-petri-no-tokens', 1)];
  const seen = new Set([keyOf(start)]);
  const queue = [start];
  const fired = new Set();
  const deadlocks = [];
  let limited = false;
  while (queue.length > 0 && !limited) {
    const marking = queue.shift();
    const enabled = enabledTransitions(model, marking);
    if (enabled.length === 0) deadlocks.push(marking);
    enabled.forEach((id) => {
      fired.add(id);
      const next = fire(model, marking, id);
      const key = keyOf(next);
      if (!seen.has(key)) {
        seen.add(key);
        queue.push(next);
      }
    });
    limited = seen.size > MARKING_LIMIT;
  }
  const dead = limited ? [] : model.nodes.filter((node) => node.kind === 'transition' && !fired.has(node.id));
  return [
    ...dead.map((node) => ruleProblem('sim-petri-dead-transition', node.line, { id: node.id })),
    ...deadlocks.slice(0, 3).map((marking) => ruleProblem('sim-petri-deadlock', 1, { marking: show(marking) })),
    ...(limited ? [ruleProblem('sim-petri-limit', 1, { limit: MARKING_LIMIT })] : []),
    ...(!limited && deadlocks.length === 0 ? [ruleProblem('sim-petri-endless', 1)] : []),
  ];
};

const EXTRA = { bpmn: loopsWithoutExit, petri: petriProblems };

// Reads the source and returns what a run needs to know: { notation, supported, problems, errors }. A problem is { line, severity, code, params }, the text and the fix come from the registry.
export const precheck = (source, mode) => {
  const model = parseDiagram(source, mode);
  const notation = model.notation ?? null;
  if (!SIMULATED.includes(notation)) return { notation, supported: false, problems: [], errors: 0 };
  const own = model.problems.filter((item) => REUSED[notation].includes(item.code));
  const unread = model.problems.filter((item) => item.severity === 'error' && !REUSED[notation].includes(item.code));
  // A source that cannot be read gives no flow to walk: its own errors come first and the walk is skipped.
  const extra = unread.length > 0 ? [] : EXTRA[notation](model);
  const problems = [...own, ...unread, ...extra].sort((a, b) => a.line - b.line);
  return { notation, supported: true, problems, errors: problems.filter((item) => item.severity === 'error').length };
};
