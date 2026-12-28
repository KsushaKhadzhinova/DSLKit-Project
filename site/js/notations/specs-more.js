import { findCycle, problem } from './common.js';
import { defineGraph, plain } from './graph.js';
import { degrees, isolated, kindMap } from './specs.js';
import { fixed, sizer } from './svg.js';

const still = (look) => () => look;
const LINE = still({});
export const ARROW = still({ end: 'arrow' });

const incoming = (model) => {
  const into = new Map(model.nodes.map((node) => [node.id, []]));
  model.edges.forEach((edge) => into.get(edge.to).push(edge));
  return into;
};

// Nodes that nothing leads to, and the nodes that can be reached from them.
const reachableFrom = (model, startIds) => {
  const seen = new Set(startIds);
  const queue = [...seen];
  while (queue.length > 0) {
    const id = queue.shift();
    model.edges
      .filter((edge) => edge.from === id)
      .forEach((edge) => {
        if (!seen.has(edge.to)) {
          seen.add(edge.to);
          queue.push(edge.to);
        }
      });
  }
  return seen;
};

const loopProblems = (model, code) => {
  const cycle = findCycle(model.edges);
  return cycle.length > 0 ? [problem(cycle[0].line, 'error', code, { path: cycle.map((edge) => edge.from).join(' → ') })] : [];
};

// ---------- Mind map ----------
export const mindmap = defineGraph({
  notation: 'mindmap',
  nodes: { root: 'root', topic: 'topic' },
  edges: { branch: 'branch' },
  kinds: {
    root: {
      shape: 'ellipse',
      size: sizer(140, 64, 'ellipse', 14),
      text: plain,
      dot: 'shape=ellipse, style=filled, fillcolor="#e8efff"',
      mermaid: ['((', '))'],
      plantuml: 'usecase',
    },
    topic: { shape: 'pill', size: sizer(100, 36, 'box', 18), text: plain, dot: 'shape=box, style=rounded', mermaid: ['([', '])'], plantuml: 'rectangle' },
  },
  edgeKinds: { branch: { look: LINE, dot: 'arrowhead=none', mermaid: '---', plantuml: '--' } },
  validate: (model) => {
    const out = [];
    const roots = model.nodes.filter((node) => node.kind === 'root');
    if (model.nodes.length > 0 && roots.length !== 1) out.push(problem(roots[1]?.line ?? 1, 'error', 'mm-root', { n: roots.length }));
    const into = incoming(model);
    model.nodes
      .filter((node) => node.kind === 'topic' && into.get(node.id).length > 1)
      .forEach((node) => out.push(problem(node.line, 'error', 'mm-parent', { id: node.id })));
    if (roots.length === 1) {
      const seen = reachableFrom(model, [roots[0].id]);
      model.nodes.filter((node) => !seen.has(node.id)).forEach((node) => out.push(problem(node.line, 'error', 'mm-unreachable', { id: node.id })));
    }
    return [...out, ...loopProblems(model, 'mm-cycle')];
  },
});

// ---------- Organisation chart ----------
export const orgchart = defineGraph({
  notation: 'orgchart',
  nodes: { unit: 'unit', person: 'person' },
  edges: { leads: 'leads' },
  kinds: {
    unit: { shape: 'rect', size: sizer(130, 46, 'box', 18), text: plain, dot: 'shape=box, style=bold', mermaid: ['[', ']'], plantuml: 'rectangle' },
    person: { shape: 'rounded', size: sizer(120, 46, 'box', 16), text: plain, dot: 'shape=box, style=rounded', mermaid: ['(', ')'], plantuml: 'card' },
  },
  edgeKinds: { leads: { look: LINE, dot: 'arrowhead=none', mermaid: '---', plantuml: '--' } },
  validate: (model) => {
    const out = [];
    const into = incoming(model);
    model.nodes.filter((node) => into.get(node.id).length > 1).forEach((node) => out.push(problem(node.line, 'warning', 'org-many-bosses', { id: node.id })));
    const tops = model.nodes.filter((node) => into.get(node.id).length === 0 && model.edges.some((edge) => edge.from === node.id));
    if (tops.length > 1) out.push(problem(tops[1].line, 'warning', 'org-many-tops', { n: tops.length }));
    return [...out, ...loopProblems(model, 'org-cycle'), ...isolated(model, [])];
  },
});

// ---------- Node tree (IDEF0) ----------
const NODE_NUMBER = /^A\d+$/;
const MIN_CHILDREN = 3;
const MAX_CHILDREN = 6;
export const nodetree = defineGraph({
  notation: 'nodetree',
  nodes: { context: 'context', node: 'node' },
  edges: { decomposes: 'decomposes' },
  kinds: {
    context: { shape: 'rounded', size: sizer(150, 50, 'box', 18), text: plain, dot: 'shape=box, style=rounded', mermaid: ['(', ')'], plantuml: 'rectangle' },
    node: { shape: 'rect', size: sizer(130, 46, 'box', 18), text: plain, dot: 'shape=box', mermaid: ['[', ']'], plantuml: 'rectangle' },
  },
  edgeKinds: { decomposes: { look: LINE, dot: 'arrowhead=none', mermaid: '---', plantuml: '--' } },
  validate: (model) => {
    const out = [];
    const into = incoming(model);
    const roots = model.nodes.filter((node) => into.get(node.id).length === 0);
    if (model.nodes.length > 0 && roots.length !== 1) out.push(problem(roots[1]?.line ?? 1, 'error', 'nt-top', { n: roots.length }));
    model.nodes
      .filter((node) => node.kind === 'context' && into.get(node.id).length > 0)
      .forEach((node) => out.push(problem(node.line, 'error', 'nt-context', { id: node.id })));
    model.nodes.filter((node) => into.get(node.id).length > 1).forEach((node) => out.push(problem(node.line, 'error', 'nt-parent', { id: node.id })));
    if (roots.length === 1) {
      const seen = reachableFrom(model, [roots[0].id]);
      model.nodes.filter((node) => !seen.has(node.id)).forEach((node) => out.push(problem(node.line, 'error', 'nt-unreachable', { id: node.id })));
    }
    model.nodes
      .filter((node) => node.kind === 'node')
      .forEach((node) => {
        const children = model.edges.filter((edge) => edge.from === node.id);
        if (children.length > 0 && (children.length < MIN_CHILDREN || children.length > MAX_CHILDREN))
          out.push(problem(node.line, 'warning', 'nt-children', { id: node.id, n: children.length }));
      });
    model.edges.forEach((edge) => {
      if (!NODE_NUMBER.test(edge.from) || !NODE_NUMBER.test(edge.to)) return;
      const prefix = edge.from === 'A0' ? 'A' : edge.from;
      const last = edge.to.slice(prefix.length);
      if (!edge.to.startsWith(prefix) || !/^[1-6]$/.test(last)) out.push(problem(edge.line, 'warning', 'nt-number', { from: edge.from, to: edge.to }));
    });
    return [...out, ...loopProblems(model, 'nt-cycle')];
  },
});

// ---------- C4 model: context, containers, components, code, dynamic and deployment ----------
// One notation covers the six kinds of C4 diagrams: the level is the set of elements that are drawn.
// A `boundary` holds the elements that name it in `in=`; a `deploy` node runs containers (`runs`); a `step` is a numbered call of a dynamic diagram.
const LOWER_LEVEL = ['container', 'component', 'code'];
const WHOLE = ['person', 'system', 'external', 'container', 'component', 'database'];
const stepNumber = (edge) => (/^[1-9]\d*$/.test(String(edge.attrs.n)) ? Number(edge.attrs.n) : null);
export const c4 = defineGraph({
  notation: 'c4',
  nodes: {
    person: 'person',
    system: 'system',
    external: 'external',
    container: 'container',
    component: 'component',
    database: 'database',
    code: 'code',
    boundary: 'boundary',
    deploy: 'deploy',
  },
  edges: { uses: 'uses', step: 'step', runs: 'runs' },
  frame: { host: 'boundary', by: 'in' },
  kinds: {
    person: { shape: 'actor', size: fixed(70, 84, 'actor', 12), text: plain, dot: 'shape=box', mermaid: ['([', '])'], plantuml: 'actor' },
    system: {
      shape: 'rounded',
      size: sizer(150, 64, 'box', 20),
      text: plain,
      dot: 'shape=box, style="rounded,filled", fillcolor="#e8efff"',
      mermaid: ['[', ']'],
      plantuml: 'rectangle',
    },
    external: {
      shape: 'rect',
      size: sizer(150, 64, 'box', 20),
      text: plain,
      dot: 'shape=box, style=filled, fillcolor="#f1f5f9"',
      mermaid: ['[', ']'],
      plantuml: 'rectangle',
    },
    container: { shape: 'rounded', size: sizer(140, 56, 'box', 18), text: plain, dot: 'shape=box, style=rounded', mermaid: ['[', ']'], plantuml: 'component' },
    component: { shape: 'rect', size: sizer(130, 52, 'box', 18), text: plain, dot: 'shape=component', mermaid: ['[', ']'], plantuml: 'component' },
    database: { shape: 'cylinder', size: sizer(120, 60, 'box', 16), text: plain, dot: 'shape=cylinder', mermaid: ['[(', ')]'], plantuml: 'database' },
    code: { shape: 'rect', size: sizer(120, 44, 'box', 16), text: plain, dot: 'shape=box, style=dashed', mermaid: ['[[', ']]'], plantuml: 'class' },
    boundary: { shape: 'frame', size: sizer(150, 64, 'box', 20), text: plain, dot: 'shape=box, style=dashed', mermaid: ['[', ']'], plantuml: 'rectangle' },
    deploy: { shape: 'box3d', size: sizer(150, 64, 'box', 20), text: plain, dot: 'shape=box3d', mermaid: ['[[', ']]'], plantuml: 'node' },
  },
  edgeKinds: {
    uses: { look: ARROW, dot: 'arrowhead=normal', mermaid: '-->', plantuml: '-->' },
    step: { look: ARROW, dot: 'arrowhead=normal, style=bold', mermaid: '==>', plantuml: '-->' },
    runs: { look: LINE, dot: 'arrowhead=none, style=dashed', mermaid: '-.-', plantuml: '..' },
  },
  // A step is drawn with its number in front of the text: «2. asks to draw».
  edgeLabel: (edge) => (edge.kind === 'step' && stepNumber(edge) !== null ? `${edge.attrs.n}. ${edge.label}` : edge.label),
  validate: (model) => {
    const out = [];
    const kinds = kindMap(model);
    model.edges.forEach((edge) => {
      if (edge.label === '' && edge.kind !== 'runs') out.push(problem(edge.line, 'warning', 'c4-unlabelled', { from: edge.from, to: edge.to }));
      if (kinds.get(edge.from) === 'database' && edge.kind !== 'runs') out.push(problem(edge.line, 'warning', 'c4-database-source', { id: edge.from }));
      if (edge.kind === 'runs' && (kinds.get(edge.from) !== 'deploy' || !WHOLE.includes(kinds.get(edge.to)) || kinds.get(edge.to) === 'person'))
        out.push(problem(edge.line, 'warning', 'c4-runs-target', { from: edge.from, to: edge.to }));
    });
    // Dynamic diagram: the steps are numbered 1, 2, 3 ... in the order of the calls, every number once.
    const steps = model.edges.filter((edge) => edge.kind === 'step');
    const seen = new Set();
    steps.forEach((edge) => {
      const number = stepNumber(edge);
      if (number === null) out.push(problem(edge.line, 'warning', 'c4-step-number', { from: edge.from, to: edge.to }));
      else if (seen.has(number)) out.push(problem(edge.line, 'warning', 'c4-step-duplicate', { n: number }));
      else seen.add(number);
    });
    // A node of the deployment that runs nothing says nothing about the deployment.
    model.nodes
      .filter((node) => node.kind === 'deploy' && !model.edges.some((edge) => edge.kind === 'runs' && edge.from === node.id))
      .forEach((node) => out.push(problem(node.line, 'warning', 'c4-deploy-empty', { id: node.id })));
    // The levels are separate diagrams: a system is drawn either as one box or opened into its containers, components or code.
    const lower = model.nodes.find((node) => LOWER_LEVEL.includes(node.kind));
    if (lower && model.nodes.some((node) => node.kind === 'system')) out.push(problem(lower.line, 'warning', 'c4-level-mix', { id: lower.id }));
    return [...out, ...isolated(model, ['boundary'])];
  },
});

// ---------- Network diagram ----------
export const network = defineGraph({
  notation: 'network',
  nodes: { cloud: 'cloud', router: 'router', switch: 'switch', server: 'server', client: 'client', database: 'database' },
  edges: { link: 'link' },
  kinds: {
    cloud: { shape: 'ellipse', size: sizer(110, 56, 'ellipse', 14), text: plain, dot: 'shape=ellipse, style=dashed', mermaid: ['((', '))'], plantuml: 'cloud' },
    router: { shape: 'hexagon', size: sizer(100, 48, 'box', 14), text: plain, dot: 'shape=hexagon', mermaid: ['{{', '}}'], plantuml: 'node' },
    switch: { shape: 'rect', size: sizer(100, 40, 'box', 14), text: plain, dot: 'shape=box, style=bold', mermaid: ['[', ']'], plantuml: 'rectangle' },
    server: { shape: 'box3d', size: sizer(110, 50, 'box', 14), text: plain, dot: 'shape=box3d', mermaid: ['[', ']'], plantuml: 'node' },
    client: { shape: 'rounded', size: sizer(100, 44, 'box', 14), text: plain, dot: 'shape=box, style=rounded', mermaid: ['(', ')'], plantuml: 'agent' },
    database: { shape: 'cylinder', size: sizer(100, 56, 'box', 14), text: plain, dot: 'shape=cylinder', mermaid: ['[(', ')]'], plantuml: 'database' },
  },
  edgeKinds: { link: { look: LINE, dot: 'arrowhead=none', mermaid: '---', plantuml: '--' } },
  validate: (model) => {
    const out = [];
    const kinds = kindMap(model);
    model.edges.forEach((edge) => {
      if (kinds.get(edge.from) === 'client' && kinds.get(edge.to) === 'client')
        out.push(problem(edge.line, 'warning', 'net-client-client', { from: edge.from, to: edge.to }));
    });
    return [...out, ...isolated(model, [])];
  },
});

// ---------- Decision tree ----------
export const decision = defineGraph({
  notation: 'decision',
  nodes: { question: 'question', chance: 'chance', outcome: 'outcome' },
  edges: { answer: 'answer' },
  kinds: {
    question: { shape: 'diamond', size: sizer(130, 70, 'diamond', 14), text: plain, dot: 'shape=diamond', mermaid: ['{', '}'], plantuml: 'usecase' },
    chance: { shape: 'ellipse', size: sizer(110, 60, 'ellipse', 14), text: plain, dot: 'shape=ellipse', mermaid: ['((', '))'], plantuml: 'usecase' },
    outcome: {
      shape: 'pill',
      size: sizer(110, 40, 'box', 18),
      text: plain,
      dot: 'shape=box, style="rounded,filled", fillcolor="#e8efff"',
      mermaid: ['([', '])'],
      plantuml: 'rectangle',
    },
  },
  edgeKinds: { answer: { look: ARROW, dot: 'arrowhead=normal', mermaid: '-->', plantuml: '-->' } },
  validate: (model) => {
    const out = [];
    const into = incoming(model);
    const kinds = kindMap(model);
    const degree = degrees(model);
    model.edges.forEach((edge) => {
      if (kinds.get(edge.from) === 'outcome') out.push(problem(edge.line, 'error', 'dt-outcome-out', { id: edge.from }));
      else if (edge.label === '') out.push(problem(edge.line, 'error', 'dt-answer-label', { from: edge.from, to: edge.to }));
    });
    model.nodes.forEach((node) => {
      if ((node.kind === 'question' || node.kind === 'chance') && degree.get(node.id).out === 1)
        out.push(problem(node.line, 'warning', 'dt-branches', { id: node.id }));
      if (into.get(node.id).length > 1) out.push(problem(node.line, 'error', 'dt-many-parents', { id: node.id }));
    });
    const roots = model.nodes.filter((node) => into.get(node.id).length === 0 && degree.get(node.id).out > 0);
    if (roots.length > 1) out.push(problem(roots[1].line, 'warning', 'dt-roots', { n: roots.length }));
    return [...out, ...loopProblems(model, 'dt-cycle'), ...isolated(model, [])];
  },
});

// ---------- Event-driven process chain (eEPC) ----------
const connector = (shape, mermaid) => ({
  shape,
  size: fixed(44, 44, 'diamond', 6),
  text: plain,
  dot: 'shape=diamond, width=0.5, height=0.5',
  mermaid,
  plantuml: 'rectangle',
});
export const epc = defineGraph({
  notation: 'epc',
  nodes: { event: 'event', function: 'function', and: 'and', or: 'or', xor: 'xor' },
  edges: { flow: 'flow' },
  kinds: {
    event: {
      shape: 'hexagon',
      size: sizer(130, 50, 'box', 16),
      text: plain,
      dot: 'shape=hexagon, style=filled, fillcolor="#fde7ee"',
      mermaid: ['{{', '}}'],
      plantuml: 'hexagon',
    },
    function: {
      shape: 'rounded',
      size: sizer(130, 56, 'box', 16),
      text: plain,
      dot: 'shape=box, style="rounded,filled", fillcolor="#e1f5e8"',
      mermaid: ['(', ')'],
      plantuml: 'rectangle',
    },
    and: connector('diamond-plus', ['{', '}']),
    or: connector('diamond', ['{', '}']),
    xor: connector('diamond-x', ['{', '}']),
  },
  edgeKinds: { flow: { look: ARROW, dot: 'arrowhead=normal', mermaid: '-->', plantuml: '-->' } },
  validate: (model) => {
    const out = [];
    const kinds = kindMap(model);
    const degree = degrees(model);
    model.edges.forEach((edge) => {
      const ends = [kinds.get(edge.from), kinds.get(edge.to)];
      if (ends[0] === ends[1] && ['event', 'function'].includes(ends[0]))
        out.push(problem(edge.line, 'error', 'epc-alternate', { from: edge.from, to: edge.to, kind: ends[0] }));
    });
    model.nodes.forEach((node) => {
      const count = degree.get(node.id);
      if (count.in === 0 && count.out > 0 && node.kind !== 'event') out.push(problem(node.line, 'error', 'epc-start', { id: node.id }));
      if (count.out === 0 && count.in > 0 && node.kind !== 'event') out.push(problem(node.line, 'warning', 'epc-end', { id: node.id }));
    });
    return [...out, ...isolated(model, [])];
  },
});
