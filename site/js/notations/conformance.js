import { findCycle, problem } from './common.js';

// Rules taken from the specifications of the notations (see docs/study/NOTATION-RULES.md).
// They read the parsed model only and add to the checks of the notation itself.

const kindsOf = (model) => new Map(model.nodes.map((node) => [node.id, node.kind]));
const into = (model, id) => model.edges.filter((edge) => edge.to === id);
const from = (model, id) => model.edges.filter((edge) => edge.from === id);

// Two branches of one decision with the same guard leave the choice undefined.
const sameGuards = (model, deciders) =>
  model.nodes
    .filter((node) => deciders.includes(node.kind))
    .flatMap((node) => {
      const seen = new Set();
      return from(model, node.id).flatMap((edge) => {
        const guard = edge.label.trim().toLowerCase();
        if (guard === '') return [];
        if (seen.has(guard)) return [problem(edge.line, 'warning', 'flow-same-guard', { id: node.id, label: edge.label })];
        seen.add(guard);
        return [];
      });
    });

const cycleOf = (edges, code, params = {}) => {
  const cycle = findCycle(edges);
  if (cycle.length === 0) return [];
  const path = cycle
    .map((edge) => edge.from)
    .concat(cycle[0].from)
    .join(' -> ');
  return [problem(cycle[0].line, 'error', code, { ...params, path })];
};

// A split must be closed by a join of the matching kind: for each split the nearest node that every branch
// reaches and that has several inputs is its join. `bad` lists the join kinds that break the split.
const pairing = (model, bad) => {
  const kinds = kindsOf(model);
  const reach = (start) => {
    const order = [];
    const seen = new Set();
    const queue = [start];
    while (queue.length > 0) {
      const id = queue.shift();
      from(model, id).forEach((edge) => {
        if (!seen.has(edge.to)) {
          seen.add(edge.to);
          order.push(edge.to);
          queue.push(edge.to);
        }
      });
    }
    return order;
  };
  return model.nodes
    .filter((node) => Object.hasOwn(bad, kinds.get(node.id)) && from(model, node.id).length >= 2)
    .flatMap((node) => {
      const branches = from(model, node.id).map((edge) => new Set([edge.to, ...reach(edge.to)]));
      const join = reach(node.id).find((id) => branches.every((set) => set.has(id)) && into(model, id).length >= 2);
      return join !== undefined && bad[kinds.get(node.id)].includes(kinds.get(join))
        ? [problem(node.line, 'warning', 'flow-gateway-mismatch', { id: node.id, join, split: kinds.get(node.id), joinKind: kinds.get(join) })]
        : [];
    });
};

const bpmn = (model) => {
  const kinds = kindsOf(model);
  return [
    ...sameGuards(model, ['exclusive', 'inclusive']),
    ...pairing(model, { exclusive: ['parallel'], inclusive: ['parallel'], parallel: ['exclusive'] }),
    ...model.edges
      .filter((edge) => kinds.get(edge.from) === 'parallel' && edge.label !== '')
      .map((edge) => problem(edge.line, 'warning', 'bpmn-parallel-condition', { id: edge.from })),
  ];
};

const state = (model) => {
  const kinds = kindsOf(model);
  const out = model.edges
    .filter((edge) => kinds.get(edge.from) === 'initial' && edge.label !== '' && !edge.label.trim().startsWith('/'))
    .map((edge) => problem(edge.line, 'warning', 'state-initial-trigger', { id: edge.from }));
  model.nodes
    .filter((node) => node.kind === 'choice')
    .forEach((node) => {
      const branches = from(model, node.id);
      if (into(model, node.id).length === 0 || branches.length === 0) out.push(problem(node.line, 'warning', 'state-choice-flow', { id: node.id }));
      else if (branches.length > 1)
        branches.filter((edge) => edge.label === '').forEach((edge) => out.push(problem(edge.line, 'warning', 'flow-unlabelled-branch', { id: node.id })));
    });
  return [...out, ...sameGuards(model, ['choice'])];
};

const epc = (model) => {
  const kinds = kindsOf(model);
  const connector = (id) => ['and', 'or', 'xor'].includes(kinds.get(id));
  const out = [];
  // What stands before and after a chain of connectors.
  const walk = (id, next, seen = new Set()) =>
    next(id).flatMap((other) => {
      if (!connector(other)) return [other];
      if (seen.has(other)) return [];
      seen.add(other);
      return walk(other, next, seen);
    });
  const before = (id) => into(model, id).map((edge) => edge.from);
  const after = (id) => from(model, id).map((edge) => edge.to);
  model.nodes.forEach((node) => {
    const ins = before(node.id).length;
    const outs = after(node.id).length;
    if (!connector(node.id)) {
      if (ins > 1 || outs > 1) out.push(problem(node.line, 'warning', 'epc-single-flow', { id: node.id }));
      return;
    }
    if (ins >= 2 && outs >= 2) out.push(problem(node.line, 'warning', 'epc-connector', { id: node.id }));
    // An event cannot decide, so it must not be followed by an OR or XOR split.
    if (node.kind !== 'and' && outs >= 2)
      walk(node.id, before)
        .filter((id) => kinds.get(id) === 'event')
        .forEach((id) => out.push(problem(node.line, 'error', 'epc-event-decision', { id, connector: node.id })));
  });
  // Events and functions alternate through connectors too.
  model.nodes
    .filter((node) => !connector(node.id))
    .forEach((node) =>
      after(node.id)
        .filter(connector)
        .flatMap((id) => walk(id, after))
        .filter((id) => kinds.get(id) === node.kind)
        .forEach((id) => out.push(problem(node.line, 'warning', 'epc-alternate-connector', { from: node.id, to: id }))),
    );
  return out;
};

const usecase = (model) => [
  ...cycleOf(
    model.edges.filter((edge) => edge.kind === 'include'),
    'uc-cycle',
    { kind: 'include' },
  ),
  ...cycleOf(
    model.edges.filter((edge) => edge.kind === 'generalize'),
    'uc-cycle',
    { kind: 'generalize' },
  ),
];

const communication = (model) => {
  const seen = new Set();
  return model.edges.flatMap((edge) => {
    const number = /^\d+[a-z]?(?:\.\d+[a-z]?)*/i.exec(edge.label)?.[0];
    if (number === undefined) return [];
    if (seen.has(number)) return [problem(edge.line, 'warning', 'uml-comm-same-number', { number })];
    seen.add(number);
    return [];
  });
};

const gost = (model) => [...sameGuards(model, ['decision']), ...gostLoops(model)];

const gostLoops = (model) => {
  const count = (kind) => model.nodes.filter((node) => node.kind === kind);
  const starts = count('loopstart');
  const ends = count('loopend');
  const first = starts[0] ?? ends[0];
  return starts.length === ends.length ? [] : [problem(first.line, 'warning', 'gost-loop-pair', { starts: starts.length, ends: ends.length })];
};

// A probability written on a branch: 0.4, 0,4 or 40%.
const probability = (label) => {
  const found = /^(?:p\s*=\s*)?(\d+(?:[.,]\d+)?)\s*(%?)$/i.exec(label.trim());
  if (!found) return null;
  const value = Number(found[1].replace(',', '.'));
  return found[2] ? value / 100 : value;
};

const decision = (model) =>
  model.nodes
    .filter((node) => node.kind === 'chance')
    .flatMap((node) => {
      const values = from(model, node.id).map((edge) => probability(edge.label));
      if (values.length === 0 || values.includes(null)) return [];
      const sum = values.reduce((total, value) => total + value, 0);
      return Math.abs(sum - 1) > 0.001 ? [problem(node.line, 'warning', 'dt-probability', { id: node.id, sum: Math.round(sum * 1000) / 1000 })] : [];
    });

const composite = (model) => {
  const kinds = kindsOf(model);
  return model.nodes
    .filter((node) => node.kind === 'port' && kinds.get(node.attrs.of) === 'port')
    .map((node) => problem(node.line, 'warning', 'uml-cs-port-owner', { id: node.id }));
};

const profile = (model) =>
  cycleOf(
    model.edges.filter((edge) => edge.kind === 'generalize'),
    'class-cycle',
  );

const umlClass = (model) => {
  const kindOf = new Map(model.classes.map((cls) => [cls.id, cls.stereotype]));
  // A whole cannot (indirectly) contain itself.
  const out = cycleOf(
    model.relations.filter((relation) => relation.kind === 'composition' || relation.kind === 'aggregation'),
    'class-composition-cycle',
  );
  model.relations.forEach((relation) => {
    [relation.fromMult, relation.toMult].forEach((value) => {
      const range = /^(\d+)\.\.(\d+)$/.exec(value);
      if (range && Number(range[1]) > Number(range[2])) out.push(problem(relation.line, 'error', 'class-mult-order', { value }));
    });
    // The composite end owns the part, so a part has at most one whole.
    if (relation.kind === 'composition' && !['', '1', '0..1'].includes(relation.fromMult))
      out.push(problem(relation.line, 'error', 'class-composite-mult', { value: relation.fromMult }));
    if (relation.kind === 'inheritance' && (kindOf.get(relation.from) === 'interface') !== (kindOf.get(relation.to) === 'interface'))
      out.push(problem(relation.line, 'warning', 'class-generalize-interface', { from: relation.from, to: relation.to }));
  });
  return out;
};

// An arrow carries the name of the port it leaves and the port it enters: the two names must agree.
const idef0Labels = (model) =>
  model.arrows.flatMap((arrow, index) => {
    const source = model.boxes.find((box) => box.id === arrow.from);
    const target = model.boxes.find((box) => box.id === arrow.to);
    const names = (box, port) => (box?.ports[port] ?? []).map((name) => name.trim().toLowerCase());
    const out = names(source, 'output');
    const inn = names(target, arrow.toPort === '' ? 'input' : arrow.toPort);
    const common = out.some((name) => inn.includes(name));
    return out.length > 0 && inn.length > 0 && !common
      ? [
          problem(model.arrowLines[index], 'warning', 'idef0-arrow-label', {
            from: arrow.from,
            to: arrow.to,
            out: source.ports.output.join(', '),
            input: target.ports[arrow.toPort === '' ? 'input' : arrow.toPort].join(', '),
          }),
        ]
      : [];
  });

const idef0 = (model) => [...idef0Names(model), ...idef0Labels(model)];

const idef0Names = (model) => {
  const seen = new Map();
  return model.boxes.flatMap((box, index) => {
    const name = box.name.trim().toLowerCase();
    if (name === '') return [problem(model.boxLines[index], 'warning', 'idef0-no-name', { id: box.id })];
    const other = seen.get(name);
    seen.set(name, box.id);
    return other && other !== box.id ? [problem(model.boxLines[index], 'warning', 'idef0-same-name', { id: box.id, other })] : [];
  });
};

const RULES = {
  bpmn,
  'uml-activity': (model) => [...sameGuards(model, ['decision']), ...pairing(model, { fork: ['merge'], decision: ['join'] })],
  'uml-overview': (model) => [...sameGuards(model, ['decision']), ...pairing(model, { fork: ['merge'], decision: ['join'] })],
  'uml-state': state,
  'uml-usecase': usecase,
  'uml-communication': communication,
  'uml-composite': composite,
  'uml-profile': profile,
  'uml-class': umlClass,
  idef4: umlClass,
  idef0,
  epc,
  gost,
  decision,
};

export const conformanceProblems = (notation, model) => (Object.hasOwn(RULES, notation) ? RULES[notation](model) : []);
