import { problem, textWidth, wrap } from './common.js';
import { checkFlow, defineGraph, plain } from './graph.js';
import { fixed, sizer } from './svg.js';
import { extraProblems, flowModel } from './bpmn-extras.js';
import { hasContainers, poolProblems, renderPools, sequenceOnly, withoutContainers } from './bpmn-pools.js';

const still = (look) => () => look;
const ARROW = still({ end: 'arrow' });
const DASHED = still({ end: 'arrow', dash: true });
const LINE = still({});
const longest = (lines) => Math.max(...lines.map((line) => textWidth(line)));

// A circle that grows with its label.
const roundSize =
  (min, wrapAt, extra = 0) =>
  (node) => {
    const lines = wrap(node.label, wrapAt);
    // The text block is a rectangle inscribed in the circle, so the diameter is its diagonal plus a margin.
    const d = Math.ceil(Math.max(min, Math.hypot(longest(lines), (lines.length + extra) * 15) + 16));
    return { lines, outline: 'ellipse', w: d, h: d };
  };

// A symbol whose width is 1.5 times its height, as the GOST flowchart symbols are drawn.
const ratioSize = (a, wrapAt, outline) => (node) => {
  const lines = wrap(node.label, wrapAt);
  const h = Math.ceil(Math.max(a, lines.length * 18 + 16, (longest(lines) + 28) / 1.5));
  return { lines, outline, w: h * 1.5, h };
};

export const degrees = (model) => {
  const count = new Map(model.nodes.map((node) => [node.id, { in: 0, out: 0 }]));
  model.edges.forEach((edge) => {
    count.get(edge.from).out += 1;
    count.get(edge.to).in += 1;
  });
  return count;
};

export const isolated = (model, skip) => {
  const count = degrees(model);
  return model.nodes
    .filter((node) => !skip.includes(node.kind) && count.get(node.id).in + count.get(node.id).out === 0)
    .map((node) => problem(node.line, 'warning', 'isolated', { id: node.id }));
};

export const kindMap = (model) => new Map(model.nodes.map((node) => [node.id, node.kind]));

// Warns about every element of a kind whose label repeats that of an earlier element of the same kind.
const duplicates = (model, kind, code) => {
  const seen = new Map();
  return model.nodes
    .filter((node) => node.kind === kind)
    .flatMap((node) => {
      const key = node.label.trim().toLowerCase();
      const first = seen.get(key);
      seen.set(key, first ?? node.id);
      return first === undefined ? [] : [problem(node.line, 'warning', code, { id: node.id, other: first })];
    });
};

// ---------- DFD (Yourdon / Gane-Sarson) ----------
const PROCESS_NUMBER = /^\d+(?:\.\d+)*$/;
const STORE_NUMBER = /^D\d+$/;
export const dfd = defineGraph({
  notation: 'dfd',
  flow: { direction: 'LR', attached: () => false },
  nodes: { entity: 'entity', process: 'process', store: 'store' },
  edges: { flow: 'flow' },
  kinds: {
    entity: { shape: 'rect', size: sizer(110, 50, 'box', 16), text: plain, dot: 'shape=box, peripheries=2', mermaid: ['[', ']'], plantuml: 'rectangle' },
    process: { shape: 'bubble', size: roundSize(104, 12, 1), text: plain, dot: 'shape=circle', mermaid: ['((', '))'], plantuml: 'usecase' },
    store: {
      shape: 'store',
      size: (node) => {
        const base = sizer(130, 44, 'box', 18)(node);
        return { ...base, w: base.w + 34 };
      },
      text: plain,
      dot: 'shape=cds',
      mermaid: ['[(', ')]'],
      plantuml: 'database',
    },
  },
  edgeKinds: { flow: { look: ARROW, dot: 'arrowhead=normal', mermaid: '-->', plantuml: '-->' } },
  validate: (model) => {
    const out = [];
    const kinds = kindMap(model);
    model.edges.forEach((edge) => {
      if (kinds.get(edge.from) === 'store' && kinds.get(edge.to) === 'store')
        out.push(problem(edge.line, 'error', 'dfd-store-store', { from: edge.from, to: edge.to }));
      else if (kinds.get(edge.from) !== 'process' && kinds.get(edge.to) !== 'process')
        out.push(problem(edge.line, 'error', 'dfd-no-process', { from: edge.from, to: edge.to }));
      if (edge.label === '') out.push(problem(edge.line, 'warning', 'dfd-unlabelled', { from: edge.from, to: edge.to }));
    });
    model.nodes
      .filter((node) => (node.kind === 'process' && !PROCESS_NUMBER.test(node.id)) || (node.kind === 'store' && !STORE_NUMBER.test(node.id)))
      .forEach((node) => out.push(problem(node.line, 'info', node.kind === 'process' ? 'dfd-process-number' : 'dfd-store-number', { id: node.id })));
    const count = degrees(model);
    model.nodes
      .filter((node) => node.kind === 'process')
      .forEach((node) => {
        const { in: ins, out: outs } = count.get(node.id);
        if (ins === 0 && outs > 0) out.push(problem(node.line, 'error', 'dfd-miracle', { id: node.id }));
        if (outs === 0 && ins > 0) out.push(problem(node.line, 'error', 'dfd-black-hole', { id: node.id }));
      });
    out.push(...duplicates(model, 'process', 'dfd-dup-process'));
    return [...out, ...isolated(model, [])];
  },
});

// ---------- BPMN ----------
const BPMN_FLOW = {
  multiStart: true,
  quietMultiStart: true,
  start: ['start'],
  end: ['end'],
  requireEnd: true,
  deadEnd: 'error',
  gateways: ['exclusive', 'inclusive', 'parallel'],
  labelled: ['exclusive', 'inclusive'],
};
const bpmnGraph = defineGraph({
  notation: 'bpmn',
  nodes: {
    pool: 'pool',
    lane: 'lane',
    start: 'start',
    end: 'end',
    intermediate: 'intermediate',
    task: 'task',
    exclusive: 'exclusive',
    inclusive: 'inclusive',
    parallel: 'parallel',
    dataobject: 'dataobject',
    subprocess: 'subprocess',
    boundary: 'boundary',
  },
  edges: { flow: 'flow', message: 'message', association: 'association' },
  kinds: {
    pool: { shape: 'rect', size: sizer(120, 60, 'box', 18), text: plain, dot: 'shape=box, style=bold', mermaid: ['[', ']'], plantuml: 'rectangle' },
    lane: { shape: 'rect', size: sizer(120, 50, 'box', 18), text: plain, dot: 'shape=box', mermaid: ['[', ']'], plantuml: 'rectangle' },
    start: { shape: 'event-start', size: fixed(36, 36, 'ellipse', 14), text: plain, dot: 'shape=circle', mermaid: ['((', '))'], plantuml: 'circle' },
    intermediate: {
      shape: 'event-middle',
      size: fixed(36, 36, 'ellipse', 14),
      text: plain,
      dot: 'shape=doublecircle',
      mermaid: ['(((', ')))'],
      plantuml: 'interface',
    },
    end: { shape: 'event-end', size: fixed(36, 36, 'ellipse', 14), text: plain, dot: 'shape=circle, penwidth=3', mermaid: ['([', '])'], plantuml: 'usecase' },
    task: { shape: 'rounded', size: sizer(110, 50, 'box', 16), text: plain, dot: 'shape=box, style=rounded', mermaid: ['(', ')'], plantuml: 'rectangle' },
    dataobject: { shape: 'document', size: sizer(90, 56, 'box', 16), text: plain, dot: 'shape=note', mermaid: ['[/', '/]'], plantuml: 'file' },
    subprocess: {
      shape: 'predefined',
      size: sizer(130, 60, 'box', 16),
      text: plain,
      dot: 'shape=box, style="rounded,bold"',
      mermaid: ['[[', ']]'],
      plantuml: 'rectangle',
    },
    boundary: {
      shape: 'event-middle',
      size: fixed(36, 36, 'ellipse', 14),
      text: plain,
      dot: 'shape=doublecircle, style=dashed',
      mermaid: ['(((', ')))'],
      plantuml: 'interface',
    },
    exclusive: { shape: 'diamond-x', size: fixed(44, 44, 'diamond', 14), text: plain, dot: 'shape=diamond', mermaid: ['{', '}'], plantuml: 'diamond' },
    inclusive: {
      shape: 'diamond-o',
      size: fixed(44, 44, 'diamond', 14),
      text: plain,
      dot: 'shape=diamond, style=dashed',
      mermaid: ['{{', '}}'],
      plantuml: 'hexagon',
    },
    parallel: {
      shape: 'diamond-plus',
      size: fixed(44, 44, 'diamond', 14),
      text: plain,
      dot: 'shape=diamond, peripheries=2',
      mermaid: ['[/', '\\]'],
      plantuml: 'node',
    },
  },
  edgeKinds: {
    flow: { look: ARROW, dot: 'arrowhead=normal', mermaid: '-->', plantuml: '-->' },
    message: { look: still({ end: 'open', dash: true }), dot: 'style=dashed, arrowhead=onormal', mermaid: '-.->', plantuml: '..>' },
    association: { look: still({ dash: true }), dot: 'style=dotted, arrowhead=none', mermaid: '-.-', plantuml: '..' },
  },
  validate: (whole) => {
    const model = sequenceOnly(withoutContainers(whole));
    const count = degrees(model);
    const split = model.nodes
      .filter((node) => node.kind === 'task' && count.get(node.id).out > 1)
      .map((node) => problem(node.line, 'warning', 'bpmn-implicit-split', { id: node.id }));
    const middle = model.nodes
      .filter((node) => node.kind === 'intermediate' && (count.get(node.id).in === 0 || count.get(node.id).out === 0))
      .map((node) => problem(node.line, 'warning', 'bpmn-intermediate-flow', { id: node.id }));
    return [...checkFlow(flowModel(model), BPMN_FLOW), ...split, ...middle, ...poolProblems(whole), ...extraProblems(whole)];
  },
});

// Pools and lanes are drawn as swim lanes; the text exports do not know them and get the flow objects only.
const forFlow = (make) => (model) => make(withoutContainers(model));
export const bpmn = {
  ...bpmnGraph,
  render: (model) => (hasContainers(model) ? renderPools(model, bpmnGraph.spec) : bpmnGraph.render(model)),
  generators: Object.fromEntries(Object.entries(bpmnGraph.generators).map(([format, make]) => [format, forFlow(make)])),
};

// ---------- Petri nets ----------
const count = (value) => (/^\d+$/.test(String(value ?? 0)) ? Number(value ?? 0) : 0);
export const weightOf = (edge) => (/^[1-9]\d*$/.test(String(edge.attrs.weight ?? 1)) ? Number(edge.attrs.weight ?? 1) : 1);

export const petri = defineGraph({
  notation: 'petri',
  nodes: { place: 'place', transition: 'transition' },
  edges: { arc: 'arc' },
  init: (node) => ({ ...node, tokens: count(node.attrs.tokens) }),
  edgeLabel: (edge) => (weightOf(edge) > 1 ? String(weightOf(edge)) : edge.label),
  kinds: {
    place: {
      shape: 'place',
      size: fixed(44, 44, 'ellipse', 14),
      text: (node) => (node.tokens > 0 ? `${node.label} (${node.tokens})` : node.label),
      dot: 'shape=circle',
      mermaid: ['((', '))'],
      plantuml: 'circle',
    },
    transition: {
      shape: 'bar',
      size: fixed(12, 48, 'box', 14),
      text: plain,
      dot: 'shape=box, style=filled, fillcolor="#1e293b", fontcolor=white',
      mermaid: ['[', ']'],
      plantuml: 'rectangle',
    },
  },
  edgeKinds: { arc: { look: ARROW, dot: 'arrowhead=normal', mermaid: '-->', plantuml: '-->' } },
  validate: (model) => {
    const out = [];
    const kinds = kindMap(model);
    model.edges.forEach((edge) => {
      if (kinds.get(edge.from) === kinds.get(edge.to)) out.push(problem(edge.line, 'error', 'petri-bipartite', { from: edge.from, to: edge.to }));
      if ('weight' in edge.attrs && !/^[1-9]\d*$/.test(String(edge.attrs.weight)))
        out.push(problem(edge.line, 'error', 'petri-weight', { value: edge.attrs.weight }));
    });
    model.nodes
      .filter((node) => 'tokens' in node.attrs && !/^\d+$/.test(String(node.attrs.tokens)))
      .forEach((node) => out.push(problem(node.line, 'error', 'petri-tokens', { id: node.id, value: node.attrs.tokens })));
    const deg = degrees(model);
    model.nodes
      .filter((node) => node.kind === 'transition')
      .forEach((node) => {
        const { in: ins, out: outs } = deg.get(node.id);
        if (ins === 0 && outs > 0) out.push(problem(node.line, 'info', 'petri-transition-no-input', { id: node.id }));
        if (outs === 0 && ins > 0) out.push(problem(node.line, 'info', 'petri-transition-no-output', { id: node.id }));
      });
    return [...out, ...isolated(model, [])];
  },
});

// Token game: a marking maps place ids to token counts.
export const initialMarking = (model) => Object.fromEntries(model.nodes.filter((node) => node.kind === 'place').map((node) => [node.id, node.tokens]));
const arcsOf = (model, id) => ({ in: model.edges.filter((edge) => edge.to === id), out: model.edges.filter((edge) => edge.from === id) });
export const enabledTransitions = (model, marking) =>
  model.nodes
    .filter((node) => node.kind === 'transition' && arcsOf(model, node.id).in.every((edge) => marking[edge.from] >= weightOf(edge)))
    .map((node) => node.id);
export const fire = (model, marking, id) => {
  if (!enabledTransitions(model, marking).includes(id)) throw new Error(`Transition ${id} is not enabled`);
  const next = { ...marking };
  const { in: ins, out: outs } = arcsOf(model, id);
  ins.forEach((edge) => (next[edge.from] -= weightOf(edge)));
  outs.forEach((edge) => (next[edge.to] += weightOf(edge)));
  return next;
};
export const isDeadlock = (model, marking) => enabledTransitions(model, marking).length === 0;

// ---------- UML use case ----------
const UC_LABEL = { include: '«include»', extend: '«extend»' };
export const usecase = defineGraph({
  notation: 'uml-usecase',
  nodes: { actor: 'actor', usecase: 'usecase' },
  edges: { link: 'link', include: 'include', extend: 'extend', generalize: 'generalize' },
  edgeLabel: (edge) => UC_LABEL[edge.kind] ?? edge.label,
  kinds: {
    actor: { shape: 'actor', size: fixed(70, 84, 'actor', 12), text: plain, dot: 'shape=box', mermaid: ['[', ']'], plantuml: 'actor' },
    usecase: { shape: 'ellipse', size: sizer(120, 56, 'ellipse', 16), text: plain, dot: 'shape=ellipse', mermaid: ['([', '])'], plantuml: 'usecase' },
  },
  edgeKinds: {
    link: { look: LINE, dot: 'arrowhead=none', mermaid: '---', plantuml: '--' },
    include: { look: DASHED, dot: 'style=dashed', mermaid: '-.->', plantuml: '..>' },
    extend: { look: DASHED, dot: 'style=dashed', mermaid: '-.->', plantuml: '..>' },
    generalize: { look: still({ end: 'triangle' }), dot: 'arrowhead=empty', mermaid: '-->', plantuml: '--|>' },
  },
  validate: (model) => {
    const out = [];
    const kinds = kindMap(model);
    model.edges.forEach((edge) => {
      const ends = [kinds.get(edge.from), kinds.get(edge.to)];
      const params = { from: edge.from, to: edge.to };
      if (edge.kind === 'link' && ends.slice().sort().join() !== 'actor,usecase') out.push(problem(edge.line, 'error', 'uc-link', params));
      if (['include', 'extend'].includes(edge.kind) && ends.some((kind) => kind !== 'usecase'))
        out.push(problem(edge.line, 'error', 'uc-include', { ...params, kind: edge.kind }));
      if (edge.kind === 'generalize' && ends[0] !== ends[1]) out.push(problem(edge.line, 'error', 'uc-generalize', params));
    });
    return [...out, ...isolated(model, [])];
  },
});

// ---------- UML activity ----------
// Owner decision of 20.12.2026: the final node of an activity is not required, so a flow that stops on an action is a warning only.
const ACTIVITY_FLOW = {
  multiStart: true,
  start: ['start'],
  end: ['end'],
  requireEnd: false,
  deadEnd: 'warning',
  gateways: ['decision', 'merge', 'fork', 'join'],
  labelled: ['decision'],
};
const bar = {
  shape: 'bar',
  size: fixed(10, 56, 'box', 14),
  text: plain,
  dot: 'shape=box, style=filled, fillcolor=black, width=0.1, height=0.6, fontcolor=white',
  mermaid: ['[', ']'],
  plantuml: 'rectangle',
};
const rhombus = { shape: 'diamond', size: sizer(44, 44, 'diamond', 14), text: plain, dot: 'shape=diamond', mermaid: ['{', '}'], plantuml: 'diamond' };
export const activity = defineGraph({
  notation: 'uml-activity',
  nodes: { start: 'start', end: 'end', action: 'action', decision: 'decision', merge: 'merge', fork: 'fork', join: 'join' },
  edges: { flow: 'flow' },
  kinds: {
    start: {
      shape: 'dot',
      size: fixed(24, 24, 'ellipse', 8),
      text: plain,
      dot: 'shape=circle, style=filled, fillcolor=black, fontcolor=white',
      mermaid: ['((', '))'],
      plantuml: 'circle',
    },
    end: { shape: 'bullseye', size: fixed(28, 28, 'ellipse', 8), text: plain, dot: 'shape=doublecircle', mermaid: ['(((', ')))'], plantuml: 'circle' },
    action: { shape: 'rounded', size: sizer(110, 48, 'box', 16), text: plain, dot: 'shape=box, style=rounded', mermaid: ['(', ')'], plantuml: 'rectangle' },
    decision: rhombus,
    merge: rhombus,
    fork: bar,
    join: bar,
  },
  edgeKinds: { flow: { look: ARROW, dot: 'arrowhead=normal', mermaid: '-->', plantuml: '-->' } },
  validate: (model) => checkFlow(model, ACTIVITY_FLOW),
});

// ---------- UML state machine ----------
const STATE_FLOW = { start: ['initial'], end: ['final'], requireEnd: false, deadEnd: 'warning', gateways: [], labelled: [] };
const stateRef = (names, node) => (['initial', 'final'].includes(node.kind) ? '[*]' : names.get(node.id));
const stateNames = (model) => new Map(model.nodes.map((node, index) => [node.id, `n${index}`]));
const stateText = (value) => String(value).replace(/"/g, "'").replace(/\r?\n/g, '\\n');
const stateEdges = (model, names, lines) =>
  model.edges.forEach((edge) => {
    const from = stateRef(
      names,
      model.nodes.find((node) => node.id === edge.from),
    );
    const to = stateRef(
      names,
      model.nodes.find((node) => node.id === edge.to),
    );
    lines.push(`${from} --> ${to}${edge.label ? ` : ${stateText(edge.label)}` : ''}`);
  });
const stateDeclarations = (model, names) =>
  model.nodes
    .filter((node) => node.kind === 'state' || node.kind === 'choice')
    .map((node) => (node.kind === 'choice' ? `state ${names.get(node.id)} <<choice>>` : `state "${stateText(node.label)}" as ${names.get(node.id)}`));
export const state = defineGraph({
  notation: 'uml-state',
  nodes: { initial: 'initial', final: 'final', state: 'state', choice: 'choice' },
  edges: { transition: 'transition' },
  kinds: {
    initial: {
      shape: 'dot',
      size: fixed(24, 24, 'ellipse', 8),
      text: plain,
      dot: 'shape=circle, style=filled, fillcolor=black, fontcolor=white',
      mermaid: ['((', '))'],
      plantuml: 'circle',
    },
    final: { shape: 'bullseye', size: fixed(28, 28, 'ellipse', 8), text: plain, dot: 'shape=doublecircle', mermaid: ['(((', ')))'], plantuml: 'circle' },
    state: { shape: 'rounded', size: sizer(100, 46, 'box', 16), text: plain, dot: 'shape=box, style=rounded', mermaid: ['(', ')'], plantuml: 'rectangle' },
    choice: { shape: 'diamond', size: fixed(40, 40, 'diamond', 12), text: plain, dot: 'shape=diamond', mermaid: ['{', '}'], plantuml: 'diamond' },
  },
  edgeKinds: { transition: { look: ARROW, dot: 'arrowhead=normal', mermaid: '-->', plantuml: '-->' } },
  custom: {
    mermaid: (model) => {
      const names = stateNames(model);
      const lines = ['stateDiagram-v2', ...stateDeclarations(model, names).map((line) => `  ${line}`)];
      const body = [];
      stateEdges(model, names, body);
      return [...lines, ...body.map((line) => `  ${line}`)].join('\n');
    },
    plantuml: (model) => {
      const names = stateNames(model);
      const body = [];
      stateEdges(model, names, body);
      return ['@startuml', ...(model.title ? [`title ${stateText(model.title)}`] : []), ...stateDeclarations(model, names), ...body, '@enduml'].join('\n');
    },
  },
  validate: (model) => {
    const out = checkFlow(model, STATE_FLOW);
    model.nodes
      .filter((node) => node.kind === 'initial')
      .forEach((node) => {
        const n = model.edges.filter((edge) => edge.from === node.id).length;
        if (n > 1) out.push(problem(node.line, 'error', 'state-initial-branch', { id: node.id, n }));
      });
    const seen = new Map();
    model.edges
      .filter((edge) => edge.label !== '')
      .forEach((edge) => {
        const key = `${edge.from}\u0000${edge.label}`;
        if (seen.has(key)) out.push(problem(edge.line, 'warning', 'state-nondeterministic', { id: edge.from, event: edge.label }));
        else seen.set(key, edge.line);
      });
    return out;
  },
});

// ---------- IDEF3 process flow ----------
const JUNCTIONS = { and: '&', or: 'O', xor: 'X' };
const junctionKind = () => ({
  shape: 'rect',
  size: (node) => ({ lines: [node.label], outline: 'box', w: 40, h: 40 }),
  text: (node) => node.label,
  dot: 'shape=box',
  mermaid: ['{{', '}}'],
  plantuml: 'rectangle',
});
export const idef3 = defineGraph({
  notation: 'idef3',
  nodes: { uob: 'uob', and: 'and', or: 'or', xor: 'xor', referent: 'referent' },
  edges: { precedence: 'precedence', relational: 'relational', objectflow: 'objectflow' },
  init: (node) => (node.kind in JUNCTIONS ? { ...node, label: node.attrs.sync ? JUNCTIONS[node.kind].repeat(2) : JUNCTIONS[node.kind] } : node),
  kinds: {
    uob: { shape: 'rounded', size: sizer(120, 54, 'box', 18), text: plain, dot: 'shape=box', mermaid: ['[', ']'], plantuml: 'rectangle' },
    and: junctionKind(),
    or: junctionKind(),
    xor: junctionKind(),
    referent: { shape: 'rounded', size: sizer(100, 40, 'box', 16), text: plain, dot: 'shape=note', mermaid: ['>', ']'], plantuml: 'rectangle' },
  },
  edgeKinds: {
    precedence: { look: ARROW, dot: 'arrowhead=normal', mermaid: '-->', plantuml: '-->' },
    relational: { look: DASHED, dot: 'style=dashed', mermaid: '-.->', plantuml: '..>' },
    objectflow: { look: still({ start: 'arrow', end: 'arrow' }), dot: 'dir=both', mermaid: '<-->', plantuml: '<-->' },
  },
  validate: (model) => {
    const out = [];
    const kinds = kindMap(model);
    const deg = degrees(model);
    model.edges
      .filter((edge) => edge.kind !== 'relational' && (kinds.get(edge.from) === 'referent' || kinds.get(edge.to) === 'referent'))
      .forEach((edge) => out.push(problem(edge.line, 'error', 'idef3-referent', { from: edge.from, to: edge.to })));
    const tally = { and: [0, 0], or: [0, 0], xor: [0, 0] };
    model.nodes
      .filter((node) => node.kind in JUNCTIONS)
      .forEach((node) => {
        const { in: ins, out: outs } = deg.get(node.id);
        if (ins === 1 && outs >= 2) tally[node.kind][0] += 1;
        else if (ins >= 2 && outs === 1) tally[node.kind][1] += 1;
        else out.push(problem(node.line, 'error', 'idef3-junction', { id: node.id }));
      });
    Object.entries(tally)
      .filter(([, [splits, joins]]) => splits !== joins)
      .forEach(([kind, [splits, joins]]) => out.push(problem(1, 'error', 'idef3-unpaired', { kind, splits, joins })));
    const flow = model.edges.filter((edge) => edge.kind !== 'relational');
    const incoming = new Set(flow.map((edge) => edge.to));
    const starts = model.nodes.filter((node) => node.kind !== 'referent' && !incoming.has(node.id));
    const reached = new Set(starts.map((node) => node.id));
    const queue = [...reached];
    while (queue.length > 0) {
      const current = queue.shift();
      flow.filter((edge) => edge.from === current && !reached.has(edge.to)).forEach((edge) => (reached.add(edge.to), queue.push(edge.to)));
    }
    if (model.nodes.some((node) => node.kind !== 'referent') && starts.length === 0) out.push(problem(1, 'error', 'idef3-no-start', {}));
    out.push(...duplicates(model, 'uob', 'idef3-dup-label'));
    model.nodes
      .filter((node) => node.kind !== 'referent' && !reached.has(node.id))
      .forEach((node) => out.push(problem(node.line, 'error', 'flow-unreachable', { id: node.id })));
    return out;
  },
});

// ---------- GOST 19.701-90 flowchart ----------
const gost = (shape, minA, dot, mermaid, plantuml) => ({
  shape,
  size: ratioSize(minA, 18, shape === 'diamond' ? 'diamond' : 'box'),
  text: plain,
  dot,
  mermaid,
  plantuml,
});
const GOST_FLOW = { start: ['start'], end: ['end'], requireEnd: true, deadEnd: 'error', gateways: [], labelled: [] };
const FLOW_HIDDEN = ['comment'];
const connectorLink = (model) => {
  const groups = new Map();
  model.nodes
    .filter((node) => node.kind === 'connector' || node.kind === 'offpage')
    .forEach((node) => groups.set(`${node.kind}\u0000${node.label}`, [...(groups.get(`${node.kind}\u0000${node.label}`) ?? []), node]));
  return [...groups.values()];
};
export const gostFlow = defineGraph({
  notation: 'gost',
  flow: { direction: 'TB', attached: (node) => node.kind === 'comment' },
  nodes: {
    start: 'start',
    end: 'end',
    process: 'process',
    decision: 'decision',
    predefined: 'predefined',
    io: 'io',
    preparation: 'preparation',
    manual: 'manual',
    document: 'document',
    connector: 'connector',
    offpage: 'offpage',
    storage: 'storage',
    display: 'display',
    keyboard: 'keyboard',
    stored: 'stored',
    memory: 'memory',
    sequential: 'sequential',
    card: 'card',
    papertape: 'papertape',
    transfer: 'transfer',
    channel: 'channel',
    skip: 'skip',
    loopstart: 'loopstart',
    loopend: 'loopend',
    concurrent: 'concurrent',
    comment: 'comment',
  },
  edges: { flow: 'flow', note: 'note' },
  kinds: {
    start: gost('pill', 40, 'shape=box, style=rounded', ['([', '])'], 'rectangle'),
    end: gost('pill', 40, 'shape=box, style=rounded', ['([', '])'], 'rectangle'),
    process: gost('rect', 60, 'shape=box', ['[', ']'], 'rectangle'),
    decision: gost('diamond', 70, 'shape=diamond', ['{', '}'], 'diamond'),
    predefined: gost('predefined', 60, 'shape=box, peripheries=2', ['[[', ']]'], 'rectangle'),
    io: gost('parallelogram', 60, 'shape=parallelogram', ['[/', '/]'], 'rectangle'),
    preparation: gost('hexagon', 60, 'shape=hexagon', ['{{', '}}'], 'hexagon'),
    manual: gost('manual', 60, 'shape=trapezium', ['[/', '\\]'], 'rectangle'),
    document: gost('document', 60, 'shape=note', ['>', ']'], 'file'),
    connector: { shape: 'circle', size: roundSize(36, 4), text: plain, dot: 'shape=circle', mermaid: ['((', '))'], plantuml: 'circle' },
    // GOST 19.701-90, 4.2.5: a break between pages is made with the same circle connector, an internal one at its end and an external one at its start.
    offpage: { shape: 'circle', size: roundSize(36, 4), text: plain, dot: 'shape=circle', mermaid: ['((', '))'], plantuml: 'circle' },
    storage: gost('cylinder', 60, 'shape=cylinder', ['[(', ')]'], 'database'),
    display: gost('display', 60, 'shape=hexagon', ['([', '])'], 'rectangle'),
    keyboard: gost('keyboard', 60, 'shape=parallelogram', ['[/', '/]'], 'rectangle'),
    // GOST 19.701-90: 3.1.1.2, 3.1.2.1, 3.1.2.2, 3.1.2.6, 3.1.2.7, 3.3.2.1, 3.3.2.2, 3.4.4.
    stored: gost('stored', 60, 'shape=cds', ['[', ']'], 'rectangle'),
    memory: gost('memory', 60, 'shape=box', ['[', ']'], 'rectangle'),
    sequential: gost('sequential', 60, 'shape=ellipse', ['((', '))'], 'circle'),
    card: gost('card', 60, 'shape=note', ['[', ']'], 'file'),
    papertape: gost('papertape', 60, 'shape=tab', ['[', ']'], 'file'),
    transfer: gost('transfer', 60, 'shape=rarrow', ['[', ']'], 'rectangle'),
    channel: gost('channel', 40, 'shape=plaintext', ['[', ']'], 'rectangle'),
    skip: gost('skip', 40, 'shape=plaintext', ['[', ']'], 'rectangle'),
    loopstart: gost('loopstart', 50, 'shape=trapezium', ['[/', '\\]'], 'rectangle'),
    loopend: gost('loopend', 50, 'shape=invtrapezium', ['[\\', '/]'], 'rectangle'),
    concurrent: gost('concurrent', 24, 'shape=box, peripheries=2', ['[', ']'], 'rectangle'),
    comment: gost('comment', 40, 'shape=plaintext', ['[', ']'], 'rectangle'),
  },
  edgeKinds: {
    // GOST 19.701 allows leaving out the arrowhead where the line goes the standard way, but a reader of a drawing cannot tell the way of a line without it, so every flow has one.
    flow: { look: () => ({ end: 'arrow' }), dot: 'arrowhead=normal', mermaid: '-->', plantuml: '-->' },
    note: { look: still({ dash: true }), dot: 'style=dashed, arrowhead=none', mermaid: '-.-', plantuml: '..' },
  },
  validate: (model) => {
    const out = [];
    const kinds = kindMap(model);
    const nodes = model.nodes.filter((node) => !FLOW_HIDDEN.includes(node.kind));
    const body = {
      ...model,
      nodes,
      edges: model.edges.filter((edge) => edge.kind === 'flow' && nodes.some((node) => node.id === edge.from) && nodes.some((node) => node.id === edge.to)),
    };
    const deg = degrees(body);
    model.edges
      .filter((edge) => edge.kind === 'flow' && (kinds.get(edge.from) === 'comment' || kinds.get(edge.to) === 'comment'))
      .forEach((edge) => out.push(problem(edge.line, 'error', 'gost-comment-flow', { from: edge.from, to: edge.to })));
    const links = [];
    connectorLink(model).forEach((group) => {
      if (group.length !== 2) group.forEach((node) => out.push(problem(node.line, 'error', 'gost-connector', { id: node.id, label: node.label })));
      else {
        const [first, second] = deg.get(group[0].id).out === 0 ? group : [group[1], group[0]];
        links.push({ from: first.id, to: second.id, label: '', kind: 'flow', attrs: {}, line: first.line });
      }
    });
    body.nodes
      .filter((node) => !['decision', 'concurrent'].includes(node.kind) && deg.get(node.id).out > 1)
      .forEach((node) => out.push(problem(node.line, 'warning', 'gost-branch', { id: node.id })));
    const withLinks = degrees({ ...body, edges: [...body.edges, ...links] });
    body.nodes
      .filter((node) => node.kind === 'decision')
      .forEach((node) => {
        if (withLinks.get(node.id).in > 1) out.push(problem(node.line, 'error', 'gost-decision-input', { id: node.id }));
        const branches = body.edges.filter((edge) => edge.from === node.id);
        if (branches.length < 2) out.push(problem(node.line, 'error', 'gost-decision', { id: node.id }));
        branches.filter((edge) => edge.label === '').forEach((edge) => out.push(problem(edge.line, 'error', 'gost-decision-label', { id: node.id })));
      });
    out.push(...checkFlow({ ...body, edges: [...body.edges, ...links] }, GOST_FLOW));
    return out;
  },
});
