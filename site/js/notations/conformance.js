import { findCycle } from './common.js';
import { ruleProblem } from './rules.js';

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
        if (seen.has(guard)) return [ruleProblem('flow-same-guard', edge.line, { id: node.id, label: edge.label })];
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
  return [ruleProblem(code, cycle[0].line, { ...params, path })];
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
        ? [ruleProblem('flow-gateway-mismatch', node.line, { id: node.id, join, split: kinds.get(node.id), joinKind: kinds.get(join) })]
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
      .map((edge) => ruleProblem('bpmn-parallel-condition', edge.line, { id: edge.from })),
  ];
};

const state = (model) => {
  const kinds = kindsOf(model);
  const out = model.edges
    .filter((edge) => kinds.get(edge.from) === 'initial' && edge.label !== '' && !edge.label.trim().startsWith('/'))
    .map((edge) => ruleProblem('state-initial-trigger', edge.line, { id: edge.from }));
  model.nodes
    .filter((node) => node.kind === 'choice')
    .forEach((node) => {
      const branches = from(model, node.id);
      if (into(model, node.id).length === 0 || branches.length === 0) out.push(ruleProblem('state-choice-flow', node.line, { id: node.id }));
      else if (branches.length > 1)
        branches.filter((edge) => edge.label === '').forEach((edge) => out.push(ruleProblem('flow-unlabelled-branch', edge.line, { id: node.id })));
    });
  return [...out, ...sameGuards(model, ['choice']), ...needsElse(model, 'choice', 'state-choice-else'), ...stateNames(model)];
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
      if (ins > 1 || outs > 1) out.push(ruleProblem('epc-single-flow', node.line, { id: node.id }));
      return;
    }
    if (ins >= 2 && outs >= 2) out.push(ruleProblem('epc-connector', node.line, { id: node.id }));
    // An event cannot decide, so it must not be followed by an OR or XOR split.
    if (node.kind !== 'and' && outs >= 2)
      walk(node.id, before)
        .filter((id) => kinds.get(id) === 'event')
        .forEach((id) => out.push(ruleProblem('epc-event-decision', node.line, { id, connector: node.id })));
  });
  // Events and functions alternate through connectors too.
  model.nodes
    .filter((node) => !connector(node.id))
    .forEach((node) =>
      after(node.id)
        .filter(connector)
        .flatMap((id) => walk(id, after))
        .filter((id) => kinds.get(id) === node.kind)
        .forEach((id) => out.push(ruleProblem('epc-alternate-connector', node.line, { from: node.id, to: id }))),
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
    if (seen.has(number)) return [ruleProblem('uml-comm-same-number', edge.line, { number })];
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
  return starts.length === ends.length ? [] : [ruleProblem('gost-loop-pair', first.line, { starts: starts.length, ends: ends.length })];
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
      return Math.abs(sum - 1) > 0.001 ? [ruleProblem('dt-probability', node.line, { id: node.id, sum: Math.round(sum * 1000) / 1000 })] : [];
    });

const composite = (model) => {
  const kinds = kindsOf(model);
  return model.nodes
    .filter((node) => node.kind === 'port' && kinds.get(node.attrs.of) === 'port')
    .map((node) => ruleProblem('uml-cs-port-owner', node.line, { id: node.id }));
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
      // Only numeric bounds are compared; a name (n, m) has no order to check.
      value.split(',').forEach((part) => {
        const range = /^(\d+)\.\.(\d+)$/.exec(part.trim());
        if (range && Number(range[1]) > Number(range[2])) out.push(ruleProblem('class-mult-order', relation.line, { value }));
      });
    });
    // The composite end owns the part, so a part has at most one whole.
    if (relation.kind === 'composition' && !['', '1', '0..1'].includes(relation.fromMult))
      out.push(ruleProblem('class-composite-mult', relation.line, { value: relation.fromMult }));
    if (relation.kind === 'inheritance' && (kindOf.get(relation.from) === 'interface') !== (kindOf.get(relation.to) === 'interface'))
      out.push(ruleProblem('class-generalize-interface', relation.line, { from: relation.from, to: relation.to }));
  });
  model.classes.forEach((cls) => {
    cls.members.forEach((member) => {
      const at = { id: cls.id, name: member.name };
      if (member.isAbstract && !member.method) out.push(ruleProblem('class-abstract-attr', member.line, at));
      else if (member.isAbstract && member.isStatic) out.push(ruleProblem('class-static-abstract', member.line, at));
      else if (member.isAbstract && cls.stereotype === 'class') out.push(ruleProblem('class-abstract-member', member.line, at));
      if (cls.stereotype === 'interface' && member.vis !== '+') out.push(ruleProblem('class-iface-visibility', member.line, { ...at, vis: member.vis }));
    });
  });
  // The role names an end, which becomes a property of the class at the other end.
  const taken = new Map(model.classes.map((cls) => [cls.id, new Set(cls.members.filter((member) => !member.method).map((member) => member.name))]));
  model.relations.forEach((relation) => {
    const plain = ['association', 'aggregation', 'composition'].includes(relation.kind);
    if (!plain && [relation.fromMult, relation.toMult, relation.fromRole, relation.toRole].some((value) => value !== ''))
      out.push(ruleProblem('class-end-on-nonassoc', relation.line, { from: relation.from, to: relation.to, kind: relation.kind }));
    // The role at the "to" end is a property of the "from" class, and the other way round.
    [
      [relation.from, relation.toRole],
      [relation.to, relation.fromRole],
    ].forEach(([owner, role]) => {
      const name = role.replace(/^[+\-#~]\s*/, '');
      if (name === '') return;
      if (taken.get(owner).has(name)) out.push(ruleProblem('class-role-dup', relation.line, { id: owner, role: name }));
      taken.get(owner).add(name);
    });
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
          ruleProblem('idef0-arrow-label', model.arrowLines[index], {
            from: arrow.from,
            to: arrow.to,
            out: source.ports.output.join(', '),
            input: target.ports[arrow.toPort === '' ? 'input' : arrow.toPort].join(', '),
          }),
        ]
      : [];
  });

// FIPS 183, 3.3.3 rule 15: a box name or an arrow label is not made only of these words.
const FORBIDDEN = new Set(['function', 'activity', 'process', 'input', 'output', 'control', 'mechanism']);
const idef0Words = (model) =>
  model.boxes.flatMap((box, index) => {
    const names = [box.name, ...Object.values(box.ports).flat()];
    return names
      .map((name) => name.trim().toLowerCase())
      .filter((name) => FORBIDDEN.has(name))
      .map((name) => ruleProblem('idef0-forbidden-name', model.boxLines[index], { id: box.id, name }));
  });

// ICOM: one name in two sections of a box (for example an input and a control) leaves the role of the arrow unclear.
const idef0Icom = (model) =>
  model.boxes.flatMap((box, index) => {
    const seen = new Map();
    const out = [];
    ['input', 'control', 'mechanism', 'output'].forEach((port) =>
      box.ports[port].forEach((item) => {
        const key = item.trim().toLowerCase();
        const first = seen.get(key);
        if (first !== undefined && first !== port)
          out.push(ruleProblem('idef0-icom-name', model.boxLines[index], { id: box.id, name: item, port: first, other: port }));
        else if (first === undefined) seen.set(key, port);
      }),
    );
    return out;
  });

// FIPS 183, 3.3.3: the arrows of a decomposition that cross its border are the arrows of the parent box (balance).
const CHILD_IN = ['input', 'control', 'mechanism'];
const norm = (items) => items.map((item) => item.trim().toLowerCase());
const idef0Balance = (model) => {
  const parentAt = model.boxes.findIndex((box) => /^A-?0$/.test(box.id));
  const kids = model.boxes.filter((box) => !/^A-?0$/.test(box.id));
  if (parentAt < 0 || kids.length === 0) return [];
  const parent = model.boxes[parentAt];
  const line = model.boxLines[parentAt];
  const names = (box, port) => norm(box.ports[port]);
  const made = new Set(kids.flatMap((box) => names(box, 'output')));
  const taken = new Set(kids.flatMap((box) => CHILD_IN.flatMap((port) => names(box, port))));
  const out = [];
  kids.forEach((box) => {
    const index = model.boxes.indexOf(box);
    CHILD_IN.forEach((port) =>
      box.ports[port]
        .filter((item) => !made.has(item.trim().toLowerCase()) && !names(parent, port).includes(item.trim().toLowerCase()))
        .forEach((item) => out.push(ruleProblem('idef0-balance-in', model.boxLines[index], { id: box.id, name: item, port, parent: parent.id }))),
    );
    box.ports.output
      .filter((item) => !taken.has(item.trim().toLowerCase()) && !names(parent, 'output').includes(item.trim().toLowerCase()))
      .forEach((item) => out.push(ruleProblem('idef0-balance-out', model.boxLines[index], { id: box.id, name: item, parent: parent.id })));
  });
  const used = new Set(kids.flatMap((box) => ['input', 'control', 'mechanism', 'output'].flatMap((port) => names(box, port))));
  ['input', 'control', 'mechanism', 'output'].forEach((port) =>
    parent.ports[port]
      .filter((item) => !used.has(item.trim().toLowerCase()))
      .forEach((item) => out.push(ruleProblem('idef0-balance-unused', line, { id: parent.id, name: item, port }))),
  );
  return out;
};

const idef0 = (model) => [...idef0Names(model), ...idef0Labels(model), ...idef0Words(model), ...idef0Icom(model), ...idef0Balance(model)];

const idef0Names = (model) => {
  const seen = new Map();
  return model.boxes.flatMap((box, index) => {
    const name = box.name.trim().toLowerCase();
    if (name === '') return [ruleProblem('idef0-no-name', model.boxLines[index], { id: box.id })];
    const other = seen.get(name);
    seen.set(name, box.id);
    return other && other !== box.id ? [ruleProblem('idef0-same-name', model.boxLines[index], { id: box.id, other })] : [];
  });
};

// A decision or choice with guards needs a way out when none holds: an unlabelled branch or [else].
const ELSE = /^\[?\s*(else|иначе)\s*\]?$/i;
const needsElse = (model, kind, code) =>
  model.nodes
    .filter((node) => node.kind === kind)
    .flatMap((node) => {
      const branches = from(model, node.id);
      const guards = branches.filter((edge) => edge.label.trim() !== '');
      const open = branches.some((edge) => edge.label.trim() === '' || ELSE.test(edge.label.trim()));
      return branches.length >= 2 && guards.length === branches.length && !open ? [ruleProblem(code, node.line, { id: node.id })] : [];
    });

// UML 2.5.1, 15.4 (activity): a fork has one input and several outputs, a join the other way round; a fork checks no guards.
const activityNodes = (model) =>
  model.nodes.flatMap((node) => {
    const ins = into(model, node.id).length;
    const outs = from(model, node.id);
    const at = { id: node.id };
    const out = [];
    if (node.kind === 'fork' && ins > 1) out.push(ruleProblem('activity-fork-inputs', node.line, at));
    if (node.kind === 'join' && outs.length > 1) out.push(ruleProblem('activity-join-outputs', node.line, at));
    if (node.kind === 'fork') outs.filter((edge) => edge.label.trim() !== '').forEach((edge) => out.push(ruleProblem('activity-fork-guard', edge.line, at)));
    if (node.kind === 'start' && outs.length > 1) out.push(ruleProblem('activity-start-branch', node.line, at));
    return out;
  });

// UML 2.5.1, 14.2 (state machine): names of the states of one machine differ.
const stateNames = (model) => {
  const seen = new Map();
  return model.nodes
    .filter((node) => node.kind === 'state')
    .flatMap((node) => {
      const name = node.label.trim().toLowerCase();
      const other = seen.get(name);
      seen.set(name, node.id);
      return other !== undefined ? [ruleProblem('state-duplicate-name', node.line, { id: node.id, other })] : [];
    });
};

const RULES = {
  bpmn,
  'uml-activity': (model) => [
    ...sameGuards(model, ['decision']),
    ...pairing(model, { fork: ['merge'], decision: ['join'] }),
    ...activityNodes(model),
    ...needsElse(model, 'decision', 'activity-no-else'),
  ],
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
