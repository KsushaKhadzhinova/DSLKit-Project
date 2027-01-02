import { findCycle, problem } from './common.js';
import { defineGraph, plain } from './graph.js';
import { sizer } from './svg.js';

// Balanced scorecard (ССП): a strategy map of goals in four perspectives and the measures that check the goals.
// A goal is an ellipse, a measure is a rectangle, an influence of one goal on another is an arrow whose thickness is the strength of the influence.
// The model of the report (МБП, lab 4): goals up to 25, up to 3 measures per goal, strengths 0.25 / 0.5 / 1 / 2 / 4.
export const PERSPECTIVES = ['finance', 'customer', 'process', 'learning'];
export const MEASURE_TYPES = ['lead', 'lag'];
export const WEIGHTS = ['0.25', '0.5', '1', '2', '4'];
export const MAX_GOALS = 25;
export const MAX_MEASURES_PER_GOAL = 3;

// The cause runs from the learning up to the finance: a higher level is a larger number.
const LEVEL = { learning: 0, process: 1, customer: 2, finance: 3 };

const arrow = (edge) => ({ end: 'arrow', width: WEIGHTS.includes(edge.attrs.weight) ? 1.5 + Math.log2(Number(edge.attrs.weight) * 4) * 0.75 : 1.5 });

export const bsc = defineGraph({
  notation: 'bsc',
  nodes: { goal: 'goal', measure: 'measure' },
  edges: { influence: 'influence', measuredby: 'measuredby' },
  kinds: {
    goal: {
      shape: 'ellipse',
      size: sizer(150, 64, 'ellipse', 14),
      text: plain,
      dot: 'shape=ellipse, style=filled, fillcolor="#e8efff"',
      mermaid: ['((', '))'],
      plantuml: 'usecase',
    },
    measure: { shape: 'rect', size: sizer(130, 44, 'box', 16), text: plain, dot: 'shape=box', mermaid: ['[', ']'], plantuml: 'rectangle' },
  },
  edgeKinds: {
    influence: { look: arrow, dot: 'arrowhead=normal', mermaid: '-->', plantuml: '-->' },
    measuredby: { look: () => ({ end: 'arrow', dash: true }), dot: 'arrowhead=normal, style=dashed', mermaid: '-.->', plantuml: '..>' },
  },
  validate: (model) => {
    const out = [];
    const byId = new Map(model.nodes.map((node) => [node.id, node]));
    const goals = model.nodes.filter((node) => node.kind === 'goal');
    goals.forEach((node) => {
      if (!PERSPECTIVES.includes(node.attrs.perspective))
        out.push(problem(node.line, 'error', 'bsc-perspective', { id: node.id, list: PERSPECTIVES.join(', ') }));
    });
    const measuresOf = new Map(goals.map((node) => [node.id, 0]));
    model.nodes
      .filter((node) => node.kind === 'measure')
      .forEach((node) => {
        if (!MEASURE_TYPES.includes(node.attrs.type)) out.push(problem(node.line, 'error', 'bsc-measure-type', { id: node.id }));
        if (!model.edges.some((edge) => edge.kind === 'measuredby' && edge.to === node.id))
          out.push(problem(node.line, 'error', 'bsc-measure-goal', { id: node.id }));
      });
    model.edges.forEach((edge) => {
      const [from, to] = [byId.get(edge.from).kind, byId.get(edge.to).kind];
      const [wantFrom, wantTo] = edge.kind === 'influence' ? ['goal', 'goal'] : ['goal', 'measure'];
      if (from !== wantFrom || to !== wantTo) out.push(problem(edge.line, 'error', 'bsc-edge-ends', { kind: edge.kind, from: edge.from, to: edge.to }));
      if (edge.attrs.weight !== undefined && (edge.kind !== 'influence' || !WEIGHTS.includes(edge.attrs.weight)))
        out.push(problem(edge.line, 'error', 'bsc-weight', { from: edge.from, to: edge.to, list: WEIGHTS.join(', ') }));
      if (edge.kind === 'measuredby' && from === 'goal') measuresOf.set(edge.from, measuresOf.get(edge.from) + 1);
      if (edge.kind === 'influence' && from === 'goal' && to === 'goal') {
        const [a, b] = [byId.get(edge.from).attrs.perspective, byId.get(edge.to).attrs.perspective];
        if (a in LEVEL && b in LEVEL && LEVEL[a] > LEVEL[b]) out.push(problem(edge.line, 'warning', 'bsc-direction', { from: edge.from, to: edge.to }));
      }
    });
    goals.forEach((node) => {
      const count = measuresOf.get(node.id);
      if (count === 0) out.push(problem(node.line, 'warning', 'bsc-goal-no-measure', { id: node.id }));
      if (count > MAX_MEASURES_PER_GOAL) out.push(problem(node.line, 'warning', 'bsc-measures-max', { id: node.id, n: count, max: MAX_MEASURES_PER_GOAL }));
    });
    if (goals.length > MAX_GOALS) out.push(problem(goals[MAX_GOALS].line, 'warning', 'bsc-goals-max', { n: goals.length, max: MAX_GOALS }));
    const cycle = findCycle(model.edges.filter((edge) => edge.kind === 'influence' && edge.from !== edge.to));
    if (cycle.length > 0) out.push(problem(cycle[0].line, 'error', 'bsc-cycle', { path: cycle.map((edge) => edge.from).join(' → ') }));
    return out;
  },
});
