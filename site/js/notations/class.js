// @ts-nocheck -- type-check debt: remove this line when the file passes npm run typecheck
import { ID, safeName, uniqueNames, STR, escapeXml, findCycle, problem, quoteDot, textWidth, unquote } from './common.js';
import { INK, MUTED, renderLayout, text } from './svg.js';
import { ruleProblem } from './rules.js';

const CLASS = new RegExp(`^(class|abstract class|interface)\\s+(${ID})(?:\\s+${STR})?(?:\\s+<<([^<>]+)>>)?((?:\\s+pos=\\S+)?)\\s*(\\{)?\\s*$`);
const MEMBER = /^([A-Za-z_À-ɏЀ-ӿ][\wÀ-ɏЀ-ӿ]*)\s*(?:\(([^)]*)\))?\s*(?::\s*(.+?))?\s*$/;
// UML 2.5.1, 9.5.4 (Property) and 9.6.4 (Operation): a visibility (+ - # ~), a derived mark (/), and the modifiers static and abstract, in braces or as a word, before the name.
const PREFIX = /^(?:([+\-#~])|(\/)|\{(static|abstract)\}|(static|abstract)\s)\s*/;
const ROLE = /^[+\-#~]?\s*[A-Za-z_À-ɏЀ-ӿ][\wÀ-ɏЀ-ӿ]*$/;
const REL = new RegExp(
  `^(${ID})(?:\\s+"([^"]*)")?\\s+(--\\|>|\\.\\.\\|>|<\\|--|<\\|\\.\\.|-->|--|o--|\\*--|\\.\\.>)\\s+(?:"([^"]*)"\\s+)?(${ID})(?:\\s*:\\s*(.+?))?\\s*$`,
);
// UML 2.5.1, 7.5.3 (MultiplicityElement): a range lower..upper; a bound is a number or a name (n, m), the upper bound may be *; a single * means 0..*.
// A list of ranges (0..1, 3..5 or 0,1) is a DSLKit extension: it is read part by part.
const RANGE = /^(\*|(\d+|[A-Za-z]\w*)(\.\.(\d+|\*|[A-Za-z]\w*))?)$/;
const validMultiplicity = (value) => value.split(',').every((part) => RANGE.test(part.trim()));

// Arrow token -> relationship kind. `swap` marks the two forms that are written parent-first.
const TOKENS = {
  '--|>': { kind: 'inheritance', swap: false },
  '<|--': { kind: 'inheritance', swap: true },
  '..|>': { kind: 'realization', swap: false },
  '<|..': { kind: 'realization', swap: true },
  '-->': { kind: 'association', swap: false, directed: true },
  '--': { kind: 'association', swap: false, directed: false },
  'o--': { kind: 'aggregation', swap: false },
  '*--': { kind: 'composition', swap: false },
  '..>': { kind: 'dependency', swap: false },
};

const LOOK = {
  inheritance: { end: 'triangle' },
  realization: { end: 'triangle', dash: true },
  association: { end: 'open' },
  aggregation: { start: 'diamond' },
  composition: { start: 'diamond-filled' },
  dependency: { end: 'open', dash: true },
};
const DOT_EDGE = {
  inheritance: 'arrowhead=empty',
  realization: 'style=dashed, arrowhead=empty',
  association: 'arrowhead=vee',
  aggregation: 'dir=both, arrowtail=odiamond, arrowhead=none',
  composition: 'dir=both, arrowtail=diamond, arrowhead=none',
  dependency: 'style=dashed, arrowhead=vee',
};
const PLANT = { inheritance: '--|>', realization: '..|>', association: '-->', aggregation: 'o--', composition: '*--', dependency: '..>' };
const MERMAID = { inheritance: '--|>', realization: '..|>', association: '-->', aggregation: 'o--', composition: '*--', dependency: '..>' };

const signature = (member) =>
  `${member.vis}${member.derived ? '/' : ''}${member.name}${member.method ? `(${member.params})` : ''}${member.type ? `: ${member.type}` : ''}${member.mult ? ` [${member.mult}]` : ''}${member.def ? ` = ${member.def}` : ''}`;
const stereotype = (cls) => {
  const base = { interface: '«interface»', 'abstract class': '«abstract»', class: '' }[cls.stereotype];
  if (!cls.tag) return base;
  return base ? `${base.slice(0, -1)}, ${cls.tag}»` : `«${cls.tag}»`;
};
// The text at an end of a relation: role and multiplicity.
const endText = (mult, role) => [role, mult].filter(Boolean).join(' ');

// UML 2.5.1, 9.5.4: an attribute type may carry a multiplicity in brackets and a default value after "=".
const splitType = (member) => {
  if (member.method || member.type === '') return;
  let type = member.type;
  const equals = type.indexOf('=');
  if (equals >= 0) {
    member.def = type.slice(equals + 1).trim();
    type = type.slice(0, equals).trim();
  }
  const open = type.lastIndexOf('[');
  if (type.endsWith(']') && open >= 0) {
    member.mult = type.slice(open + 1, -1).trim();
    type = type.slice(0, open).trim();
  }
  member.type = type;
};

// An end of a relation is written "multiplicity" or "multiplicity : role" (UML 2.5.1, 11.5.3: the role is the name of the end, it may start with a visibility).
const splitEnd = (end) => {
  const colon = end.indexOf(':');
  return colon < 0 ? [end, ''] : [end.slice(0, colon).trim(), end.slice(colon + 1).trim()];
};

// One line of a class body: modifiers, a name, parameters and a type.
const parseMember = (line, n, problems) => {
  const flags = { vis: '', derived: false, isStatic: false, isAbstract: false };
  let rest = line;
  for (let found = PREFIX.exec(rest); found; found = PREFIX.exec(rest)) {
    if (found[1]) flags.vis = found[1];
    if (found[2]) flags.derived = true;
    const word = found[3] ?? found[4];
    if (word === 'static') flags.isStatic = true;
    if (word === 'abstract') flags.isAbstract = true;
    rest = rest.slice(found[0].length);
  }
  const match = MEMBER.exec(rest);
  if (!match) {
    problems.push(problem(n, 'error', 'syntax', { text: line }));
    return null;
  }
  const member = {
    ...flags,
    vis: flags.vis || '+',
    name: match[1],
    method: match[2] !== undefined,
    params: (match[2] ?? '').trim(),
    type: match[3] ?? '',
    mult: '',
    def: '',
    line: n,
  };
  splitType(member);
  if (member.mult !== '' && !validMultiplicity(member.mult)) problems.push(problem(n, 'error', 'class-mult', { value: member.mult }));
  return member;
};

export const parseClassModel = (lines, header, notation) => {
  const model = { notation, kind: 'class', title: header.title, classes: [], relations: [], problems: [] };
  let open = null;
  // A lookup by id: the classes are searched for every line, so a list search would make a big diagram quadratic.
  const byId = new Map();
  lines.forEach(({ n, text: line }) => {
    let match;
    if (open && line === '}') {
      open = null;
    } else if (open) {
      const member = parseMember(line, n, model.problems);
      if (member) open.members.push(member);
    } else if ((match = CLASS.exec(line))) {
      const known = byId.get(match[2]);
      const cls = { id: match[2], label: unquote(match[3] ?? match[2]), stereotype: match[1], tag: (match[4] ?? '').trim(), members: [], line: n };
      if (match[5]) cls.pos = match[5].trim().slice(4);
      if (known) model.problems.push(problem(n, 'error', 'duplicate', { id: match[2], first: known.line }));
      else {
        model.classes.push(cls);
        byId.set(cls.id, cls);
      }
      if (match[6]) open = known ? { members: [], id: match[2], line: n } : cls;
    } else if ((match = REL.exec(line))) {
      const token = TOKENS[match[3]];
      const [from, to, fromEnd, toEnd] = token.swap
        ? [match[5], match[1], match[4] ?? '', match[2] ?? '']
        : [match[1], match[5], match[2] ?? '', match[4] ?? ''];
      const [fromMult, fromRole] = splitEnd(fromEnd);
      const [toMult, toRole] = splitEnd(toEnd);
      model.relations.push({
        from,
        to,
        kind: token.kind,
        directed: token.directed ?? true,
        fromMult,
        toMult,
        fromRole,
        toRole,
        label: match[6] ?? '',
        line: n,
      });
    } else model.problems.push(problem(n, 'error', 'syntax', { text: line }));
  });
  if (open) model.problems.push(problem(open.line, 'error', 'unclosed', { id: open.id }));

  model.relations.forEach((relation) => {
    [relation.from, relation.to].filter((id) => !byId.has(id)).forEach((id) => model.problems.push(problem(relation.line, 'error', 'unknown-ref', { id })));
    [relation.fromMult, relation.toMult]
      .filter((value) => value !== '' && !validMultiplicity(value))
      .forEach((value) => model.problems.push(problem(relation.line, 'error', 'class-mult', { value })));
  });
  model.relations = model.relations.filter((relation) => [relation.from, relation.to].every((id) => byId.has(id)));

  const kindOf = (id) => byId.get(id).stereotype;
  model.relations.forEach((relation) =>
    [relation.fromRole, relation.toRole]
      .filter((role) => role !== '' && !ROLE.test(role))
      .forEach((role) => model.problems.push(ruleProblem('class-role', relation.line, { value: role }))),
  );
  model.relations
    .filter((relation) => relation.kind === 'realization' && kindOf(relation.to) !== 'interface')
    .forEach((relation) => model.problems.push(problem(relation.line, 'warning', 'class-realization', { id: relation.to })));
  const cycle = findCycle(model.relations.filter((relation) => relation.kind === 'inheritance'));
  if (cycle.length > 0)
    model.problems.push(
      ruleProblem('class-cycle', cycle[0].line, {
        path: cycle
          .map((edge) => edge.from)
          .concat(cycle[0].from)
          .join(' -> '),
      }),
    );
  model.classes.forEach((cls) => {
    const seen = new Set();
    cls.members.forEach((member) => {
      const key = `${member.method}${member.name}`;
      if (seen.has(key)) model.problems.push(problem(member.line, 'warning', 'class-dup-member', { id: cls.id, name: member.name }));
      seen.add(key);
    });
    cls.members
      .filter((member) => cls.stereotype === 'interface' && !member.method)
      .forEach((member) => model.problems.push(problem(member.line, 'warning', 'class-iface-attr', { id: cls.id, name: member.name })));
  });
  model.empty = model.classes.length === 0;
  return model;
};

const attrsOf = (cls) => cls.members.filter((member) => !member.method);
const methodsOf = (cls) => cls.members.filter((member) => member.method);
const mults = (relation) =>
  [endText(relation.fromMult, relation.fromRole), relation.label, endText(relation.toMult, relation.toRole)].filter(Boolean).join(' ');

const toDot = (model) => {
  const alias = new Map(model.classes.map((cls, index) => [cls.id, `c${index}`]));
  const lines = ['digraph diagram {', '  rankdir=BT;', '  node [shape=none, fontname="Helvetica"];', '  edge [fontname="Helvetica", fontsize=10];'];
  if (model.title) lines.push(`  label=${quoteDot(model.title)};`, '  labelloc=t;');
  const styled = (member) => {
    const sign = escapeXml(signature(member));
    return member.isStatic ? `<U>${member.isAbstract ? `<I>${sign}</I>` : sign}</U>` : member.isAbstract ? `<I>${sign}</I>` : sign;
  };
  const rows = (members) => members.map((member) => `${styled(member)}<BR ALIGN="LEFT"/>`).join('') || ' ';
  model.classes.forEach((cls) => {
    const head = `${stereotype(cls) ? `${escapeXml(stereotype(cls))}<BR/>` : ''}<B>${cls.stereotype === 'abstract class' ? `<I>${escapeXml(cls.label)}</I>` : escapeXml(cls.label)}</B>`;
    lines.push(
      `  ${alias.get(cls.id)} [label=<<TABLE BORDER="1" CELLBORDER="0" CELLSPACING="0"><TR><TD>${head}</TD></TR><HR/><TR><TD ALIGN="LEFT">${rows(attrsOf(cls))}</TD></TR><HR/><TR><TD ALIGN="LEFT">${rows(methodsOf(cls))}</TD></TR></TABLE>>];`,
    );
  });
  model.relations.forEach((relation) => {
    const extra = [
      relation.label && `label=${quoteDot(relation.label)}`,
      endText(relation.fromMult, relation.fromRole) && `taillabel=${quoteDot(endText(relation.fromMult, relation.fromRole))}`,
      endText(relation.toMult, relation.toRole) && `headlabel=${quoteDot(endText(relation.toMult, relation.toRole))}`,
    ].filter(Boolean);
    const arrow = relation.kind === 'association' && !relation.directed ? 'arrowhead=none' : DOT_EDGE[relation.kind];
    lines.push(`  ${alias.get(relation.from)} -> ${alias.get(relation.to)} [${[arrow, ...extra].join(', ')}];`);
  });
  return [...lines, '}'].join('\n');
};

const toMermaid = (model) => {
  const lines = [...(model.title ? ['---', `title: ${model.title.replace(/\r?\n/g, ' ')}`, '---'] : []), 'classDiagram'];
  const name = uniqueNames(model.classes.map((cls) => cls.id));
  model.classes.forEach((cls) => {
    lines.push(`  class ${name(cls.id)}["${cls.label.replace(/"/g, "'")}"] {`);
    if (stereotype(cls)) lines.push(`    <<${cls.tag || (cls.stereotype === 'interface' ? 'interface' : 'abstract')}>>`);
    cls.members.forEach((member) =>
      lines.push(
        `    ${member.vis}${member.method ? `${member.name}(${member.params})${member.isStatic ? '$' : ''}${member.isAbstract ? '*' : ''}${member.type ? ` ${member.type}` : ''}` : `${member.type ? `${safeName(member.type)} ` : ''}${member.name}${member.isStatic ? '$' : ''}${member.isAbstract ? '*' : ''}`}`,
      ),
    );
    lines.push('  }');
  });
  model.relations.forEach((relation) => {
    const quoted = (value) => (value ? `"${value}" ` : '');
    const arrow = relation.kind === 'association' && !relation.directed ? '--' : MERMAID[relation.kind];
    const fromEnd = quoted(endText(relation.fromMult, relation.fromRole));
    const toEnd = quoted(endText(relation.toMult, relation.toRole));
    const head = ['inheritance', 'realization'].includes(relation.kind)
      ? `${name(relation.to)} ${toEnd}${relation.kind === 'inheritance' ? '<|--' : '<|..'} ${fromEnd}${name(relation.from)}`
      : `${name(relation.from)} ${fromEnd}${arrow} ${toEnd}${name(relation.to)}`;
    lines.push(`  ${head}${relation.label ? ` : ${relation.label.replace(/[:\n]/g, ' ')}` : ''}`);
  });
  return lines.join('\n');
};

const toPlantUml = (model) => {
  const lines = ['@startuml', 'skinparam classAttributeIconSize 0'];
  const name = uniqueNames(model.classes.map((cls) => cls.id));
  if (model.title) lines.push(`title ${model.title}`);
  model.classes.forEach((cls) => {
    lines.push(`${cls.stereotype} "${cls.label.replace(/"/g, "'")}" as ${name(cls.id)}${cls.tag ? ` <<${cls.tag}>>` : ''} {`);
    cls.members.forEach((member) => lines.push(`  ${member.isStatic ? '{static} ' : ''}${member.isAbstract ? '{abstract} ' : ''}${signature(member)}`));
    lines.push('}');
  });
  model.relations.forEach((relation) => {
    const quoted = (value) => (value ? `"${value}" ` : '');
    const arrow = relation.kind === 'association' && !relation.directed ? '--' : PLANT[relation.kind];
    lines.push(
      `${name(relation.from)} ${quoted(endText(relation.fromMult, relation.fromRole))}${arrow} ${quoted(endText(relation.toMult, relation.toRole))}${name(relation.to)}${relation.label ? ` : ${relation.label}` : ''}`,
    );
  });
  return [...lines, '@enduml'].join('\n');
};

const ROW = 17;
const sizeOf = (cls) => {
  const rows = [...attrsOf(cls), ...methodsOf(cls)].map(signature);
  const head = stereotype(cls) ? 2 : 1;
  return {
    lines: rows,
    outline: 'box',
    w: Math.ceil(Math.max(...[cls.label, stereotype(cls), ...rows].map((row) => textWidth(row)), 70) + 28),
    h: head * 20 + 12 + (Math.max(attrsOf(cls).length, 1) + Math.max(methodsOf(cls).length, 1)) * ROW,
  };
};

// One line of a compartment: attribute or method, vertically centred in its row.
const memberRow = (member, x, top, index) =>
  `<text x="${x + 8}" y="${top + index * ROW + ROW / 2}" dy="0.35em" font-size="12" fill="${INK}"${member.isStatic ? ' text-decoration="underline"' : ''}${member.isAbstract ? ' font-style="italic"' : ''}>${escapeXml(signature(member))}</text>`;

// The name (and the stereotype above it) of a class.
const classTitle = (cls, cx, y) => {
  const head = stereotype(cls) ? 2 : 1;
  return `${stereotype(cls) ? text(cx, y + 11, [stereotype(cls)], 11, 400, MUTED) : ''}${text(cx, y + (head - 1) * 20 + 14, [cls.label], 13, 700, '#0f172a').replace('<text ', cls.stereotype === 'abstract class' ? '<text font-style="italic" ' : '<text ')}`;
};

const drawClass = (item) => {
  const { node: cls, x, y, w, cx } = item;
  const head = stereotype(cls) ? 2 : 1;
  const first = y + head * 20 + 6;
  const attrs = attrsOf(cls);
  const second = first + Math.max(attrs.length, 1) * ROW;
  return (
    `<rect x="${x}" y="${y}" width="${w}" height="${item.h}" fill="#ffffff" stroke="${INK}" stroke-width="1.5"/>` +
    classTitle(cls, cx, y) +
    `<path d="M${x} ${first}H${x + w}M${x} ${second}H${x + w}" stroke="${INK}" stroke-width="1"/>` +
    attrs.map((member, index) => memberRow(member, x, first, index)).join('') +
    methodsOf(cls)
      .map((member, index) => memberRow(member, x, second, index))
      .join('')
  );
};

const render = (model) =>
  renderLayout({
    title: model.title,
    nodes: model.classes,
    edges: model.relations.map((relation) => ({ ...relation, from: relation.to, to: relation.from })),
    size: sizeOf,
    draw: drawClass,
    style: (edge) => (edge.kind === 'association' && !edge.directed ? {} : swapSides(LOOK[edge.kind])),
    labelOf: mults,
  });

// The layout puts parents on the left, so edges are reversed for layering; markers swap sides with them.
const swapSides = (look) => ({ start: look.end, end: look.start, dash: look.dash });

export const generators = { graphviz: toDot, mermaid: toMermaid, plantuml: toPlantUml };
export { render };
