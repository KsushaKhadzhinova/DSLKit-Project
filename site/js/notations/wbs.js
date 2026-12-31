import { problem } from './common.js';
import { defineGraph, plain } from './graph.js';
import { LINE, incoming, loopProblems, reachableFrom } from './specs-more.js';
import { sizer } from './svg.js';

// Work breakdown structure: the project is cut into deliverables and the deliverables into work packages, a tree with one root.
// A work package is a leaf: it is not cut further. `effort` is an optional number on a block; the 100% rule says the parts of a block add up to it.
const NUMBER = /^\d+(?:\.\d+)?$/;
const CODE = /^\d+(?:\.\d+)*$/;
const round = (value) => Math.round(value * 100) / 100;

const children = (model, id) => model.edges.filter((edge) => edge.from === id).map((edge) => edge.to);

// The code of a child continues the code of its parent: 1 -> 1.1, 1.1 -> 1.1.2. A root with a code of its own (0 or 1) is the exception: its parts are 1, 2, 3 or 1.1, 1.2.
const continues = (parent, child) => {
  if (!CODE.test(parent) || !CODE.test(child)) return true;
  const rest = child.startsWith(`${parent}.`) ? child.slice(parent.length + 1) : null;
  return rest !== null ? /^\d+$/.test(rest) : /^\d+$/.test(child);
};

export const wbs = defineGraph({
  notation: 'wbs',
  nodes: { project: 'project', deliverable: 'deliverable', work: 'work' },
  edges: { contains: 'contains' },
  kinds: {
    project: {
      shape: 'rounded',
      size: sizer(150, 50, 'box', 18),
      text: plain,
      dot: 'shape=box, style="rounded,filled", fillcolor="#e8efff"',
      mermaid: ['(', ')'],
      plantuml: 'rectangle',
    },
    deliverable: { shape: 'rect', size: sizer(130, 46, 'box', 18), text: plain, dot: 'shape=box', mermaid: ['[', ']'], plantuml: 'rectangle' },
    work: {
      shape: 'rect',
      size: sizer(130, 46, 'box', 18),
      text: plain,
      dot: 'shape=box, style=filled, fillcolor="#f1f5f9"',
      mermaid: ['[', ']'],
      plantuml: 'rectangle',
    },
  },
  edgeKinds: { contains: { look: LINE, dot: 'arrowhead=none', mermaid: '---', plantuml: '--' } },
  validate: (model) => {
    const out = [];
    const into = incoming(model);
    const byId = new Map(model.nodes.map((node) => [node.id, node]));
    const roots = model.nodes.filter((node) => into.get(node.id).length === 0);
    if (model.nodes.length > 0 && roots.length !== 1) out.push(problem(roots[1]?.line ?? 1, 'error', 'wbs-top', { n: roots.length }));
    model.nodes.filter((node) => into.get(node.id).length > 1).forEach((node) => out.push(problem(node.line, 'error', 'wbs-parent', { id: node.id })));
    if (roots.length === 1) {
      const seen = reachableFrom(model, [roots[0].id]);
      model.nodes.filter((node) => !seen.has(node.id)).forEach((node) => out.push(problem(node.line, 'error', 'wbs-unreachable', { id: node.id })));
    }
    model.edges
      .filter((edge) => byId.get(edge.from).kind === 'work')
      .forEach((edge) => out.push(problem(edge.line, 'warning', 'wbs-package-parts', { id: edge.from })));
    model.nodes.forEach((node) => {
      const parts = children(model, node.id);
      if (parts.length === 1) out.push(problem(node.line, 'warning', 'wbs-single-part', { id: node.id }));
      if (parts.length === 0 && node.kind === 'deliverable') out.push(problem(node.line, 'warning', 'wbs-open-leaf', { id: node.id }));
      if (node.attrs.effort !== undefined && !NUMBER.test(String(node.attrs.effort)))
        out.push(problem(node.line, 'error', 'wbs-number', { id: node.id, value: node.attrs.effort === true ? '' : node.attrs.effort }));
      const efforts = parts.map((id) => byId.get(id).attrs.effort);
      if (NUMBER.test(String(node.attrs.effort)) && parts.length > 0 && efforts.every((value) => NUMBER.test(String(value)))) {
        const sum = round(efforts.reduce((total, value) => total + Number(value), 0));
        if (sum !== Number(node.attrs.effort)) out.push(problem(node.line, 'warning', 'wbs-sum', { id: node.id, sum, effort: node.attrs.effort }));
      }
    });
    model.edges
      .filter((edge) => !continues(edge.from, edge.to))
      .forEach((edge) => out.push(problem(edge.line, 'warning', 'wbs-code', { from: edge.from, to: edge.to })));
    return [...out, ...loopProblems(model, 'wbs-cycle')];
  },
});
