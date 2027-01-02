import { problem } from './common.js';
import { defineGraph, plain } from './graph.js';
import { isolated, kindMap } from './specs.js';
import { sizer } from './svg.js';

// ArchiMate 3.2 (The Open Group): the three layers of the core, the main elements and the main relationships.
// The notation is experimental: the clauses of the rules are not confirmed against the text of the standard.
const still = (look) => () => look;
const LINE = still({});
const ARROW = still({ end: 'arrow' });
const OPEN = still({ end: 'open' });
const DASHED_OPEN = still({ end: 'open', dash: true });

// The layer of every element and its default colour (business is yellow, application is blue, technology is green).
export const LAYERS = {
  'business-actor': 'business',
  'business-role': 'business',
  'business-process': 'business',
  'business-service': 'business',
  'business-object': 'business',
  'application-component': 'application',
  'application-service': 'application',
  'application-interface': 'application',
  'data-object': 'application',
  node: 'technology',
  'system-software': 'technology',
  'technology-service': 'technology',
  artifact: 'technology',
};
const COLORS = { business: '#fff2b3', application: '#cfe8ff', technology: '#d4f0cf' };
// Passive structure (what is accessed) and behaviour (what is triggered); the rest is active structure.
const PASSIVE = new Set(['business-object', 'data-object', 'artifact']);
const BEHAVIOUR = new Set(['business-process', 'business-service', 'application-service', 'technology-service']);
const ORDER = { business: 0, application: 1, technology: 2 };

const kind = (name, shape, mermaid, plantuml) => ({
  shape,
  size: sizer(140, 56, 'box', 18),
  text: plain,
  dot: `shape=box, style="${shape === 'rounded' ? 'rounded,' : ''}filled", fillcolor="${COLORS[LAYERS[name]]}"`,
  mermaid,
  plantuml,
});

const edgeKind = (look, dot, mermaid, plantuml) => ({ look, dot, mermaid, plantuml });

export const archimate = defineGraph({
  notation: 'archimate',
  nodes: Object.fromEntries(Object.keys(LAYERS).map((word) => [word, word])),
  edges: {
    composition: 'composition',
    aggregation: 'aggregation',
    assignment: 'assignment',
    realization: 'realization',
    serving: 'serving',
    access: 'access',
    influence: 'influence',
    triggering: 'triggering',
    flow: 'flow',
    specialization: 'specialization',
    association: 'association',
  },
  init: (node) => ({ ...node, attrs: { color: COLORS[LAYERS[node.kind]], ...node.attrs } }),
  kinds: {
    'business-actor': kind('business-actor', 'rect', ['[', ']'], 'actor'),
    'business-role': kind('business-role', 'rounded', ['([', '])'], 'rectangle'),
    'business-process': kind('business-process', 'rounded', ['([', '])'], 'usecase'),
    'business-service': kind('business-service', 'rounded', ['([', '])'], 'usecase'),
    'business-object': kind('business-object', 'rect', ['[', ']'], 'rectangle'),
    'application-component': kind('application-component', 'rect', ['[', ']'], 'component'),
    'application-service': kind('application-service', 'rounded', ['([', '])'], 'usecase'),
    'application-interface': kind('application-interface', 'rounded', ['([', '])'], 'interface'),
    'data-object': kind('data-object', 'rect', ['[', ']'], 'rectangle'),
    node: kind('node', 'rect', ['[', ']'], 'node'),
    'system-software': kind('system-software', 'rounded', ['([', '])'], 'rectangle'),
    'technology-service': kind('technology-service', 'rounded', ['([', '])'], 'usecase'),
    artifact: kind('artifact', 'rect', ['[', ']'], 'artifact'),
  },
  edgeKinds: {
    composition: edgeKind(still({ start: 'diamond-filled' }), 'arrowhead=none, arrowtail=diamond, dir=back', '---', '*--'),
    aggregation: edgeKind(still({ start: 'diamond' }), 'arrowhead=none, arrowtail=odiamond, dir=back', '---', 'o--'),
    assignment: edgeKind(ARROW, 'arrowhead=normal, arrowtail=dot, dir=both', '-->', '-->'),
    realization: edgeKind(still({ end: 'triangle', dash: true }), 'style=dashed, arrowhead=empty', '-.->', '..|>'),
    serving: edgeKind(OPEN, 'arrowhead=vee', '-->', '-->'),
    access: edgeKind(DASHED_OPEN, 'style=dashed, arrowhead=vee', '-.->', '..>'),
    influence: edgeKind(DASHED_OPEN, 'style=dashed, arrowhead=vee', '-.->', '..>'),
    triggering: edgeKind(ARROW, 'arrowhead=normal', '-->', '-->'),
    flow: edgeKind(still({ end: 'arrow', dash: true }), 'style=dashed, arrowhead=normal', '-.->', '..>'),
    specialization: edgeKind(still({ end: 'triangle' }), 'arrowhead=empty', '-->', '--|>'),
    association: edgeKind(LINE, 'arrowhead=none', '---', '--'),
  },
  validate: (model) => {
    const out = [];
    const kinds = kindMap(model);
    const layer = (id) => LAYERS[kinds.get(id)];
    model.edges.forEach((edge) => {
      const from = kinds.get(edge.from);
      const to = kinds.get(edge.to);
      const args = { from: edge.from, to: edge.to, kind: edge.kind };
      if ((edge.kind === 'composition' || edge.kind === 'aggregation' || edge.kind === 'specialization') && layer(edge.from) !== layer(edge.to))
        out.push(problem(edge.line, 'warning', 'archimate-same-layer', args));
      if (edge.kind === 'serving' && ORDER[layer(edge.from)] < ORDER[layer(edge.to)])
        out.push(problem(edge.line, 'warning', 'archimate-serving-direction', args));
      if (edge.kind === 'access' && !PASSIVE.has(to)) out.push(problem(edge.line, 'error', 'archimate-access-target', args));
      if ((edge.kind === 'triggering' || edge.kind === 'flow') && !(BEHAVIOUR.has(from) && BEHAVIOUR.has(to)))
        out.push(problem(edge.line, 'warning', 'archimate-behaviour-only', args));
    });
    return [...out, ...isolated(model, [])];
  },
});
