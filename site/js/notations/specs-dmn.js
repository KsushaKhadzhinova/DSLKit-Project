import { findCycle, problem } from './common.js';
import { defineGraph, plain } from './graph.js';
import { isolated, kindMap } from './specs.js';
import { sizer } from './svg.js';

const still = (look) => () => look;

// Allowed ends of a requirement: [edge kind, kinds of the source, kinds of the target, problem code].
const ENDS = [
  ['info', ['input', 'decision'], ['decision'], 'dmn-info-ends'],
  ['knowledge', ['bkm'], ['decision', 'bkm'], 'dmn-knowledge-ends'],
  ['authority', ['input', 'decision', 'source'], ['decision', 'bkm', 'source'], 'dmn-authority-ends'],
];

const requirement = (look, dot, mermaid, plantuml) => ({ look: still(look), dot, mermaid, plantuml });

// ---------- DMN: decision requirements diagram (DRD) ----------
export const dmn = defineGraph({
  notation: 'dmn',
  nodes: { decision: 'decision', input: 'input', bkm: 'bkm', source: 'source' },
  edges: { info: 'info', knowledge: 'knowledge', authority: 'authority' },
  kinds: {
    decision: { shape: 'rect', size: sizer(140, 56, 'box', 18), text: plain, dot: 'shape=box', mermaid: ['[', ']'], plantuml: 'rectangle' },
    input: { shape: 'pill', size: sizer(130, 44, 'box', 18), text: plain, dot: 'shape=box, style=rounded', mermaid: ['([', '])'], plantuml: 'rectangle' },
    bkm: {
      shape: 'bkm',
      size: sizer(140, 52, 'box', 18),
      text: plain,
      dot: 'shape=box, style=filled, fillcolor="#f1f5f9"',
      mermaid: ['[/', '\\]'],
      plantuml: 'rectangle',
    },
    source: { shape: 'document', size: sizer(130, 56, 'box', 16), text: plain, dot: 'shape=note', mermaid: ['>', ']'], plantuml: 'file' },
  },
  edgeKinds: {
    info: requirement({ end: 'arrow' }, 'arrowhead=normal', '-->', '-->'),
    knowledge: requirement({ end: 'open', dash: true }, 'style=dashed, arrowhead=vee', '-.->', '..>'),
    authority: requirement({ end: 'dot', dash: true }, 'style=dashed, arrowhead=odot', '-.->', '..>'),
  },
  validate: (model) => {
    const out = [];
    const kinds = kindMap(model);
    model.edges.forEach((edge) => {
      const [, from, to, code] = ENDS.find(([kind]) => kind === edge.kind);
      if (!from.includes(kinds.get(edge.from)) || !to.includes(kinds.get(edge.to)))
        out.push(problem(edge.line, 'error', code, { from: edge.from, to: edge.to }));
    });
    model.nodes
      .filter((node) => node.kind === 'input' && model.edges.some((edge) => edge.to === node.id))
      .forEach((node) => out.push(problem(node.line, 'error', 'dmn-input-in', { id: node.id })));
    const cycle = findCycle(model.edges);
    if (cycle.length > 0) out.push(problem(cycle[0].line, 'error', 'dmn-cycle', { path: cycle.map((edge) => edge.from).join(' → ') }));
    if (model.nodes.length > 0 && !model.nodes.some((node) => node.kind === 'decision')) out.push(problem(1, 'warning', 'dmn-no-decision'));
    model.nodes
      .filter((node) => node.kind === 'decision' && !model.edges.some((edge) => edge.to === node.id && edge.kind === 'info'))
      .forEach((node) => out.push(problem(node.line, 'info', 'dmn-no-input', { id: node.id })));
    return [...out, ...isolated(model, [])];
  },
});
