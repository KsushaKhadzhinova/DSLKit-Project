import { enabledTransitions, fire, initialMarking } from '../notations/specs.js';

// The token game of a process diagram, a pure model with no page in it: BPMN (tokens run along the sequence flows) and Petri nets (tokens sit in places).
// Deterministic: with no choice given, the first element in the order of the code goes first and an exclusive gateway takes its first outgoing flow,
// so the same code always gives the same trace. The number of steps is limited, so a loop ends with the status "limit" and never hangs.
// The state is never changed in place: every step returns a new one, so the later tasks (calculation, Monte Carlo, comparison) can keep and replay it.
export const MAX_STEPS = 500;
export const SIMULATED = ['bpmn', 'petri'];

const isFlow = (edge) => edge.kind === undefined || edge.kind === 'flow';
const isElement = (node) => node.kind !== 'pool' && node.kind !== 'lane';

// The sequence flows between flow objects, each with a number: the tokens of BPMN are counted per flow.
const flowsOf = (model) => {
  const ids = new Set(model.nodes.filter(isElement).map((node) => node.id));
  return model.edges.filter((edge) => isFlow(edge) && ids.has(edge.from) && ids.has(edge.to));
};
const keyOf = (model, edge) => String(model.edges.indexOf(edge));
const labelOf = (model, id) => model.nodes.find((node) => node.id === id).label;

// Can this model be played: a supported notation and no error in the code.
export const canSimulate = (model) =>
  SIMULATED.includes(model?.notation) && !model.empty && !model.problems.some((item) => item.severity === 'error') && model.nodes.some(isElement);

const entry = (model, state, action, id, extra = {}) => ({ step: state.step, action, id, label: labelOf(model, id), ...extra });

// Where the tokens are now, as the ids of the nodes that hold or wait for them (BPMN: a token on an incoming flow, Petri: a marked place).
const holders = (model, state) =>
  state.notation === 'petri'
    ? model.nodes.filter((node) => node.kind === 'place' && state.marking[node.id] > 0).map((node) => node.id)
    : [
        ...new Set(
          flowsOf(model)
            .filter((edge) => state.marking[keyOf(model, edge)] > 0)
            .map((edge) => edge.to),
        ),
      ];

const withHolders = (model, state) => ({ ...state, holders: holders(model, state) });

// The first state: BPMN puts one token on every flow that leaves a start event; a Petri net begins with its own marking.
export const startSimulation = (model, limit = MAX_STEPS) => {
  const base = { notation: model.notation, step: 0, limit, status: 'ready', last: null, trace: [] };
  if (model.notation === 'petri') return settle(model, withHolders(model, { ...base, marking: initialMarking(model) }));
  const marking = {};
  const trace = [];
  model.nodes
    .filter((node) => node.kind === 'start')
    .forEach((node) => {
      const outs = flowsOf(model).filter((edge) => edge.from === node.id);
      outs.forEach((edge) => (marking[keyOf(model, edge)] = 1));
      trace.push(entry(model, base, 'start', node.id, { gave: outs.map((edge) => edge.to) }));
    });
  return settle(model, withHolders(model, { ...base, marking, trace }));
};

// What can fire now, in the order of the code.
export const enabledNodes = (model, state) => {
  if (state.notation === 'petri') return enabledTransitions(model, state.marking);
  const flows = flowsOf(model);
  const waiting = (id) => flows.filter((edge) => edge.to === id && state.marking[keyOf(model, edge)] > 0);
  return model.nodes
    .filter((node) => {
      if (!isElement(node) || node.kind === 'start') return false;
      const ins = flows.filter((edge) => edge.to === node.id);
      return node.kind === 'parallel' && ins.length > 1 ? waiting(node.id).length === ins.length : waiting(node.id).length > 0;
    })
    .map((node) => node.id);
};

// The status after a step: done (no token left), deadlock (tokens wait but nothing can fire), limit (too many steps) or still ready.
// A Petri net without an enabled transition is a deadlock; a BPMN process with no token left has simply finished.
const settle = (model, state) => {
  const left = Object.values(state.marking).some((count) => count > 0);
  let status = 'ready';
  if (enabledNodes(model, state).length === 0) status = state.notation === 'petri' || left ? 'deadlock' : 'done';
  else if (state.step >= state.limit) status = 'limit';
  return { ...state, status };
};

const bpmnFire = (model, state, id, choices) => {
  const flows = flowsOf(model);
  const node = model.nodes.find((item) => item.id === id);
  const marking = { ...state.marking };
  const ins = flows.filter((edge) => edge.to === id);
  const outs = flows.filter((edge) => edge.from === id);
  const take = node.kind === 'parallel' ? ins : [ins.find((edge) => marking[keyOf(model, edge)] > 0)];
  take.forEach((edge) => (marking[keyOf(model, edge)] -= 1));
  const wanted = choices[id];
  const chosen = outs.filter((edge) => edge.to === wanted);
  // An exclusive gateway sends the token along one flow (the chosen one, else the first); an inclusive gateway along all of them unless a choice narrows it.
  const give = node.kind === 'exclusive' ? (chosen.length > 0 ? chosen : outs.slice(0, 1)) : node.kind === 'inclusive' && chosen.length > 0 ? chosen : outs;
  give.forEach((edge) => (marking[keyOf(model, edge)] = (marking[keyOf(model, edge)] ?? 0) + 1));
  return { marking, gave: give.map((edge) => edge.to), action: node.kind === 'end' ? 'end' : 'fire' };
};

const petriFire = (model, state, id) => ({
  marking: fire(model, state.marking, id),
  gave: model.edges.filter((edge) => edge.from === id).map((edge) => edge.to),
  action: 'fire',
});

// One step: fires the chosen element (`choices.node`), else the first enabled one. The weights of the arcs are those of the notation.
export const stepSimulation = (model, state, choices = {}) => {
  if (state.status !== 'ready') return state;
  const enabled = enabledNodes(model, state);
  const id = enabled.includes(choices.node) ? choices.node : enabled[0];
  const result = state.notation === 'petri' ? petriFire(model, state, id) : bpmnFire(model, state, id, choices);
  const next = { ...state, step: state.step + 1, marking: result.marking, last: id };
  next.trace = [...state.trace, entry(model, next, result.action, id, { gave: result.gave })];
  return settle(model, withHolders(model, next));
};

// Plays to the end (or to the limit) at once: the trace of the whole run.
export const runSimulation = (model, choices = {}, limit = MAX_STEPS) => {
  let state = startSimulation(model, limit);
  while (state.status === 'ready') state = stepSimulation(model, state, choices);
  return state;
};
