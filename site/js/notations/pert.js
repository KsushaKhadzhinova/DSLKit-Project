import { findCycle, problem } from './common.js';
import { defineGraph } from './graph.js';
import { degrees, isolated } from './specs.js';
import { sizer } from './svg.js';

// PERT network (program evaluation and review technique): activities with time estimates and the order they follow each other in.
// An activity has either one time (`duration`) or the three estimates of PERT (`o` optimistic, `m` most likely, `p` pessimistic);
// the expected time is te = (o + 4m + p) / 6. The longest chain of expected times is the critical path.
const NUMBER = /^\d+(?:\.\d+)?$/;
const numberOf = (value) => (NUMBER.test(String(value)) ? Number(value) : null);
const round = (value) => Math.round(value * 100) / 100;
const ESTIMATES = ['o', 'm', 'p'];

// The expected time of an activity, or null when the estimates are missing or are not numbers.
export const expectedTime = (node) => {
  if (node.kind === 'event') return 0;
  const { duration } = node.attrs;
  if (duration !== undefined) return numberOf(duration);
  const [o, m, p] = ESTIMATES.map((name) => numberOf(node.attrs[name]));
  return o === null || m === null || p === null ? null : round((o + 4 * m + p) / 6);
};

// What the block says: the label and the expected time under it.
const shown = (node) => (node.kind === 'event' || node.te === null ? node.label : `${node.label}\nte = ${node.te}`);
// The size of a block is taken from what it shows.
const sized = (size) => (node) => size({ ...node, label: shown(node) });
const ARROW = () => ({ end: 'arrow' });

const checkTimes = (node) => {
  const out = [];
  const bad = (name, value) => out.push(problem(node.line, 'error', 'pert-time', { id: node.id, name, value: value === true ? '' : value }));
  const { duration } = node.attrs;
  const given = ESTIMATES.filter((name) => node.attrs[name] !== undefined);
  if (duration !== undefined && numberOf(duration) === null) bad('duration', duration);
  if (duration !== undefined && given.length > 0) out.push(problem(node.line, 'warning', 'pert-both', { id: node.id }));
  if (duration === undefined && given.length === 0) out.push(problem(node.line, 'warning', 'pert-no-time', { id: node.id }));
  if (duration === undefined && given.length > 0) {
    ESTIMATES.filter((name) => node.attrs[name] === undefined).forEach((name) =>
      out.push(problem(node.line, 'error', 'pert-estimate-missing', { id: node.id, name })),
    );
    given.filter((name) => numberOf(node.attrs[name]) === null).forEach((name) => bad(name, node.attrs[name]));
    const [o, m, p] = ESTIMATES.map((name) => numberOf(node.attrs[name]));
    if (given.length === 3 && o !== null && m !== null && p !== null && !(o <= m && m <= p))
      out.push(problem(node.line, 'error', 'pert-order', { id: node.id }));
  }
  return out;
};

// The longest chain of expected times through a diagram without loops: its activities and its length.
export const criticalPath = (model) => {
  const into = new Map(model.nodes.map((node) => [node.id, []]));
  model.edges.forEach((edge) => into.get(edge.to).push(edge.from));
  const byId = new Map(model.nodes.map((node) => [node.id, node]));
  const best = new Map();
  const finish = (id) => {
    if (best.has(id)) return best.get(id);
    const before = into
      .get(id)
      .map(finish)
      .sort((a, b) => b.length - a.length)[0] ?? { length: 0, path: [] };
    const result = { length: round(before.length + (byId.get(id).te ?? 0)), path: [...before.path, id] };
    best.set(id, result);
    return result;
  };
  return model.nodes.map((node) => finish(node.id)).sort((a, b) => b.length - a.length || b.path.length - a.path.length)[0] ?? { length: 0, path: [] };
};

export const pert = defineGraph({
  notation: 'pert',
  nodes: { event: 'event', activity: 'activity' },
  edges: { precedes: 'precedes' },
  init: (node) => ({ ...node, te: expectedTime(node) }),
  kinds: {
    event: {
      shape: 'ellipse',
      size: sized(sizer(90, 50, 'ellipse', 14)),
      text: shown,
      dot: 'shape=ellipse, style=filled, fillcolor="#e8efff"',
      mermaid: ['((', '))'],
      plantuml: 'usecase',
    },
    activity: { shape: 'rect', size: sized(sizer(130, 56, 'box', 18)), text: shown, dot: 'shape=box', mermaid: ['[', ']'], plantuml: 'rectangle' },
  },
  edgeKinds: { precedes: { look: ARROW, dot: 'arrowhead=normal', mermaid: '-->', plantuml: '-->' } },
  validate: (model) => {
    const out = [];
    model.nodes.filter((node) => node.kind === 'activity').forEach((node) => out.push(...checkTimes(node)));
    const count = degrees(model);
    const starts = model.nodes.filter((node) => count.get(node.id).in === 0 && count.get(node.id).out > 0);
    const ends = model.nodes.filter((node) => count.get(node.id).out === 0 && count.get(node.id).in > 0);
    if (starts.length > 1) out.push(problem(starts[1].line, 'warning', 'pert-many-starts', { n: starts.length }));
    if (ends.length > 1) out.push(problem(ends[1].line, 'warning', 'pert-many-ends', { n: ends.length }));
    const cycle = findCycle(model.edges);
    if (cycle.length > 0) return [...out, problem(cycle[0].line, 'error', 'pert-cycle', { path: cycle.map((edge) => edge.from).join(' → ') })];
    const critical = criticalPath(model);
    if (model.edges.length > 0) out.push(problem(1, 'info', 'pert-critical', { path: critical.path.join(' → '), length: critical.length }));
    return [...out, ...isolated(model, [])];
  },
});
