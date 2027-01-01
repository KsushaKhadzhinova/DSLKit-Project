import { runSimulation, MAX_STEPS } from './engine.js';
import { weightOf } from '../notations/specs.js';

// The calculation over a run of the token model: cycle time, waiting, load of the resources and the cost of one pass. Pure functions, no page.
// The attributes of an element: `duration` (time units, default 0), `cost` (money units per execution, default 0), `resource` (the name of the
// resource that does the work) and `capacity` (how many executions of that resource may overlap, default 1; the largest value among its elements counts).
// Time and cost are plain numbers, the units are the author's own (minutes, hours, euros): the calculation never converts them.
const NUMBER = /^\d+(\.\d+)?$/;
const ATTRS = ['duration', 'cost', 'capacity'];

const round = (value) => Math.round(value * 1e6) / 1e6;
const isSet = (value) => value !== undefined && value !== true;
const valid = (value) => NUMBER.test(String(value));
const numberOf = (value) => (isSet(value) && valid(value) ? Number(value) : 0);

// The elements whose numeric attributes could not be read: they count as 0 and are reported, so a typo never silently changes a result.
export const ignoredAttrs = (model) =>
  model.nodes.flatMap((node) => ATTRS.filter((name) => isSet(node.attrs[name]) && !valid(node.attrs[name])).map((attr) => ({ id: node.id, attr })));

const capacities = (model) => {
  const result = new Map();
  model.nodes
    .filter((node) => typeof node.attrs.resource === 'string')
    .forEach((node) => {
      const own = Math.max(1, Math.floor(numberOf(node.attrs.capacity)));
      result.set(node.attrs.resource, Math.max(result.get(node.attrs.resource) ?? 1, own));
    });
  return result;
};

// The tokens that wait in a holder (a node in BPMN, a place in a Petri net) are kept as the moments of their arrival.
const held = (store, key) => store.get(key) ?? [];
const takeEarliest = (store, key, count) => {
  const queue = held(store, key)
    .slice()
    .sort((a, b) => a - b);
  store.set(key, queue.slice(count));
  return queue.slice(0, count);
};
const give = (store, key, time, count = 1) => store.set(key, [...held(store, key), ...Array(count).fill(time)]);

// What a step consumes: BPMN takes one token (a parallel join one per incoming flow), a Petri transition the weight of every incoming arc.
const consume = (model, store, node) => {
  if (model.notation === 'petri') return model.edges.filter((edge) => edge.to === node.id).flatMap((edge) => takeEarliest(store, edge.from, weightOf(edge)));
  const flows = model.edges.filter((edge) => edge.to === node.id && (edge.kind === undefined || edge.kind === 'flow'));
  return takeEarliest(store, node.id, node.kind === 'parallel' && flows.length > 1 ? flows.length : 1);
};
const produce = (model, store, node, entry, time) => {
  if (model.notation === 'petri') model.edges.filter((edge) => edge.from === node.id).forEach((edge) => give(store, edge.to, time, weightOf(edge)));
  else entry.gave.forEach((target) => give(store, target, time));
};

// Replays the trace of a finished run on a clock. A step starts when its tokens are all there and a unit of its resource is free.
export const calculateTrace = (model, state) => {
  const store = new Map();
  const slots = new Map([...capacities(model)].map(([name, size]) => [name, Array(size).fill(0)]));
  const busy = new Map([...slots.keys()].map((name) => [name, 0]));
  const elements = new Map();
  let cycle = 0;
  let waitTotal = 0;
  let costTotal = 0;
  if (model.notation === 'petri') model.nodes.filter((node) => node.kind === 'place').forEach((node) => give(store, node.id, 0, node.tokens));
  state.trace.forEach((entry) => {
    if (entry.action === 'start') return entry.gave.forEach((target) => give(store, target, 0));
    const node = model.nodes.find((item) => item.id === entry.id);
    const arrivals = consume(model, store, node);
    const ready = Math.max(0, ...arrivals);
    const duration = numberOf(node.attrs.duration);
    const slot = slots.get(node.attrs.resource);
    const free = slot ? Math.min(...slot) : 0;
    const begin = Math.max(ready, free);
    const finish = begin + duration;
    if (slot) {
      slot[slot.indexOf(free)] = finish;
      busy.set(node.attrs.resource, busy.get(node.attrs.resource) + duration);
    }
    const wait = begin - Math.min(begin, ...arrivals);
    const cost = numberOf(node.attrs.cost);
    const row = elements.get(node.id) ?? { id: node.id, label: node.label, count: 0, duration: 0, wait: 0, cost: 0 };
    elements.set(node.id, { ...row, count: row.count + 1, duration: row.duration + duration, wait: row.wait + wait, cost: row.cost + cost });
    produce(model, store, node, entry, finish);
    cycle = Math.max(cycle, finish);
    waitTotal += wait;
    costTotal += cost;
  });
  return {
    status: state.status,
    steps: state.step,
    cycleTime: round(cycle),
    waitTime: round(waitTotal),
    cost: round(costTotal),
    elements: [...elements.values()].map((row) => ({ ...row, duration: round(row.duration), wait: round(row.wait), cost: round(row.cost) })),
    resources: [...slots.entries()].map(([name, list]) => ({
      name,
      capacity: list.length,
      busy: round(busy.get(name)),
      load: cycle > 0 ? round(busy.get(name) / (list.length * cycle)) : 0,
    })),
    ignored: ignoredAttrs(model),
  };
};

// The calculation of one pass: the run with the first-choice rule (the same trace as the player), then the clock.
export const calculate = (model, choices = {}, limit = MAX_STEPS) => calculateTrace(model, runSimulation(model, choices, limit));
