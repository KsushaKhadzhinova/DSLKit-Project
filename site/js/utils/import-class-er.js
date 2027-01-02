import { CH, addUnique, cleanText, sanitizeId, titleOf, unquoted } from './import-common.js';

// Mermaid class diagrams: classes with members, and relations with multiplicity at the ends.
const CNAME = `[${CH}.]+`;
const CLASS_ARROWS = {
  '<|--': { kind: 'inheritance', swap: true },
  '--|>': { kind: 'inheritance' },
  '<|..': { kind: 'realization', swap: true },
  '..|>': { kind: 'realization' },
  '*--': { kind: 'composition' },
  '--*': { kind: 'composition', swap: true },
  'o--': { kind: 'aggregation' },
  '--o': { kind: 'aggregation', swap: true },
  '-->': { kind: 'association', directed: true },
  '<--': { kind: 'association', directed: true, swap: true },
  '--': { kind: 'association', directed: false },
  '..>': { kind: 'dependency' },
  '<..': { kind: 'dependency', swap: true },
};
const CLASS_TOKENS = { inheritance: '--|>', realization: '..|>', composition: '*--', aggregation: 'o--', dependency: '..>' };
const CLASS_REL = new RegExp(
  `^(${CNAME})(?:\\s+"([^"]*)")?\\s+(<\\|--|<\\|\\.\\.|--\\|>|\\.\\.\\|>|\\*--|--\\*|o--|--o|-->|<--|\\.\\.>|<\\.\\.|--)\\s+(?:"([^"]*)"\\s+)?(${CNAME})(?:\\s*:\\s*(.*))?$`,
  'u',
);
const CLASS_HEAD = new RegExp(`^class\\s+(${CNAME})(?:~[^~]*~)?(?:\\["([^"]*)"\\]|\\[([^\\]"]*)\\])?\\s*(\\{)?$`, 'u');
const CLASS_NOTE = new RegExp(`^<<([^<>]+)>>(?:\\s+(${CNAME}))?$`, 'u');
const CLASS_OWN = new RegExp(`^(${CNAME})\\s*:\\s*(.+)$`, 'u');
const METHOD = new RegExp(`^([+\\-#~])?\\s*([\\p{L}_][${CH}]*)\\s*\\(([^()]*)\\)([$*]*)(?:\\s+(.+?))?([$*]*)$`, 'u');
const MEMBER_NAME = new RegExp(`^[\\p{L}_][${CH}]*$`, 'u');
const MULT = /^(?:\d+|\*|[nm])(?:\.\.(?:\d+|\*|[nm]))?(?:,(?:\d+|\*|[nm])(?:\.\.(?:\d+|\*|[nm]))?)*$/i;

const typeText = (raw) =>
  cleanText(raw)
    .replace(/~([^~]*)~/g, '<$1>')
    .replace(/[[\]=]/g, '');

const modifiers = (mods) => `${mods.includes('$') ? '{static} ' : ''}${mods.includes('*') ? '{abstract} ' : ''}`;

const withType = (head, type) => `${head}${type ? `: ${type}` : ''}`;

const methodMember = (found) => {
  const head = `${modifiers(`${found[4]}${found[6]}`)}${found[1] ?? '+'}${found[2]}(${cleanText(found[3])})`;
  return withType(head, typeText(found[5] ?? ''));
};

// The marks `$` (static) and `*` (abstract) at the end of a field.
const withoutMarks = (text) => {
  let end = text.length;
  while (end > 0 && '$*'.includes(text[end - 1])) end -= 1;
  return [text.slice(0, end), text.slice(end)];
};

const fieldMember = (text) => {
  const vis = /^[+\-#~]/.exec(text)?.[0] ?? '';
  const [body, mods] = withoutMarks(text.slice(vis.length).trim());
  const colon = body.indexOf(':');
  const words = colon < 0 ? body.trim().split(/\s+/) : [body.slice(0, colon).trim()];
  const name = colon < 0 ? words.pop() : words[0];
  const type = typeText(colon < 0 ? words.join(' ') : body.slice(colon + 1));
  return MEMBER_NAME.test(name) ? withType(`${modifiers(mods)}${vis || '+'}${name}`, type) : null;
};

// One line of a class body, in the form of the DSL; null when the line is not a member.
const classMember = (text) => {
  const method = METHOD.exec(text);
  return method ? methodMember(method) : fieldMember(text);
};

// `buyer 1..*` is the role and the multiplicity of one end.
const classEnd = (raw) => {
  const words = cleanText(raw ?? '')
    .split(' ')
    .filter(Boolean);
  const mult = words.length > 0 && MULT.test(words.at(-1)) ? words.pop() : '';
  const role = words.join(' ');
  return mult || role ? `"${mult}${role ? ` : ${role}` : ''}" ` : '';
};

const STEREOTYPES = { interface: 'interface', abstract: 'abstract class' };
const setStereotype = (cls, word) => {
  const known = STEREOTYPES[word.trim().toLowerCase()];
  if (known) cls.stereotype = known;
  else cls.tag = cleanText(word).replace(/[<>]/g, '');
};

// The handlers of one line each: a handler returns true when the line is its own.
const classHandlers = (state) => {
  const ensure = (name) => {
    const id = sanitizeId(name);
    if (!state.items.has(id)) state.items.set(id, { label: id, stereotype: 'class', tag: '', members: [] });
    return state.items.get(id);
  };
  const member = (cls, text) => {
    const line = classMember(text);
    if (line) cls.members.push(line);
    else addUnique(state.skipped, text.split(/\s+/)[0]);
  };
  const relation = ([, left, leftEnd, arrow, rightEnd, right, label]) => {
    const { swap, ...kind } = CLASS_ARROWS[arrow];
    ensure(left);
    ensure(right);
    const ids = [sanitizeId(left), sanitizeId(right)];
    const ends = [classEnd(leftEnd), classEnd(rightEnd)];
    const [first, second] = swap ? [1, 0] : [0, 1];
    state.relations.push({ ...kind, from: ids[first], to: ids[second], fromEnd: ends[first], toEnd: ends[second], label: cleanText(label) });
  };
  const note = (found) => {
    const target = found[2] ? ensure(found[2]) : state.open;
    if (target) setStereotype(target, found[1]);
  };
  const head = (found) => {
    const cls = ensure(found[1]);
    cls.label = cleanText(found[2] ?? found[3] ?? '') || sanitizeId(found[1]);
    if (found[4]) state.open = cls;
  };
  const closing = (line) => {
    if (!state.open || line !== '}') return false;
    state.open = null;
    return true;
  };
  const viaPattern = (pattern, action) => (line) => {
    const found = pattern.exec(line);
    if (found) action(found);
    return Boolean(found);
  };
  return [
    (line) => /^(classDiagram|title\b|direction\b)/.test(line),
    closing,
    viaPattern(CLASS_NOTE, note),
    (line) => Boolean(state.open) && (member(state.open, line), true),
    viaPattern(CLASS_HEAD, head),
    viaPattern(CLASS_REL, relation),
    viaPattern(CLASS_OWN, (found) => member(ensure(found[1]), found[2].trim())),
  ];
};

const classWord = (cls, id) => `${cls.stereotype} ${id}${cls.label !== id ? ` "${cls.label}"` : ''}${cls.tag ? ` <<${cls.tag}>>` : ''}`;
const classRelation = ({ kind, directed, from, to, fromEnd, toEnd, label }) => {
  const token = kind === 'association' ? (directed ? '-->' : '--') : CLASS_TOKENS[kind];
  return `${from} ${fromEnd}${token} ${toEnd}${to}${label ? ` : ${label}` : ''}`;
};

// Reads every line with the handlers; what no handler takes is listed in `skipped`.
const readLines = (lines, handlers, skipped) =>
  lines.forEach((line) => {
    if (!handlers.some((handler) => handler(line))) addUnique(skipped, line.split(/\s+/)[0]);
  });

// One block of the DSL: the head line, and the body in braces when there is one.
const block = (word, rows) => (rows.length === 0 ? [word] : [`${word} {`, ...rows.map((row) => `  ${row}`), '}']);

export const importClass = (lines, title) => {
  const state = { items: new Map(), relations: [], skipped: [], open: null };
  readLines(lines, classHandlers(state), state.skipped);
  const out = [`diagram uml class "${title || titleOf(lines, 'Imported class diagram')}"`];
  state.items.forEach((cls, id) => out.push(...block(classWord(cls, id), cls.members)));
  state.relations.forEach((relation) => out.push(classRelation(relation)));
  return { kind: 'class', dsl: out.join('\n'), skipped: state.skipped, empty: state.items.size === 0 };
};

// Mermaid entity-relationship diagrams: entities with typed attributes and keys, relations with the ends of the crow's foot.
const ER_NAME = `("[^"]+"|[${CH}.-]+)`;
const ER_LEFT = { '||': '1', 'o|': '1', '}o': 'N', '}|': 'N' };
const ER_RIGHT = { '||': '1', '|o': '1', 'o{': 'N', '|{': 'N' };
const ER_REL = new RegExp(`^${ER_NAME}\\s+(\\|\\||\\}o|o\\||\\}\\|)(--|\\.\\.)(\\|\\||o\\{|\\|o|\\|\\{)\\s+${ER_NAME}(?:\\s*:\\s*(.*))?$`, 'u');
const ER_HEAD = new RegExp(`^${ER_NAME}(?:\\["([^"]*)"\\]|\\[([^\\]"]*)\\])?\\s*(\\{)?$`, 'u');
const ER_KEYS = new Set(['PK', 'FK', 'UK']);
// `type name PK, FK "comment"` as [type, name, keys], or null.
const erAttrOf = (line) => {
  const words = line.split(/\s+/);
  const quote = words.findIndex((word, at) => at >= 2 && word.startsWith('"'));
  const core = quote < 0 ? words : words.slice(0, quote);
  const keys = core.slice(2).join('').split(',').filter(Boolean);
  return core.length >= 2 && keys.every((key) => ER_KEYS.has(key)) ? [core[0], core[1], keys] : null;
};
const erName = (raw) => sanitizeId(raw.replace(/^"|"$/g, ''));

const erAttribute = ([type, name, keys]) => {
  const flags = [keys.includes('PK') && 'pk', keys.includes('FK') && 'fk', keys.includes('UK') && 'unique'].filter(Boolean);
  return `${name.replace(/[^\p{L}\p{M}\p{N}_]+/gu, '_')}: ${type.replace(/[^\w\u00C0-\u024F\u0400-\u04FF()[\],.]+/g, '_')}${flags.length ? ` ${flags.join(' ')}` : ''}`;
};

const erHandlers = (state) => {
  const ensure = (name) => {
    const id = erName(name);
    if (!state.items.has(id)) state.items.set(id, { label: id, members: [] });
    return state.items.get(id);
  };
  const relation = ([, left, leftEnd, link, rightEnd, right, label]) => {
    ensure(left);
    ensure(right);
    if (link === '..') addUnique(state.skipped, '..');
    if (leftEnd === 'o|' || rightEnd === '|o') addUnique(state.skipped, 'o|');
    if (leftEnd === '}|' || rightEnd === '|{') addUnique(state.skipped, '|{');
    const card = `${ER_LEFT[leftEnd]}:${ER_RIGHT[rightEnd]}`;
    state.relations.push({ from: erName(left), to: erName(right), card: card === 'N:N' ? 'N:M' : card, label: cleanText(unquoted(label ?? '')) });
  };
  const head = (found) => {
    const entity = ensure(found[1]);
    entity.label = cleanText(found[2] ?? found[3] ?? '') || erName(found[1]);
    if (found[4]) state.open = entity;
  };
  const inside = (line) => {
    if (!state.open) return false;
    if (line === '}') state.open = null;
    else {
      const found = erAttrOf(line);
      if (found) state.open.members.push(erAttribute(found));
      else addUnique(state.skipped, line.split(/\s+/)[0]);
    }
    return true;
  };
  const viaPattern = (pattern, action) => (line) => {
    const found = pattern.exec(line);
    if (found) action(found);
    return Boolean(found);
  };
  return [(line) => /^(erDiagram|title\b|direction\b)/.test(line), inside, viaPattern(ER_REL, relation), viaPattern(ER_HEAD, head)];
};

export const importEr = (lines, title) => {
  const state = { items: new Map(), relations: [], skipped: [], open: null };
  readLines(lines, erHandlers(state), state.skipped);
  const out = [`diagram erd "${title || titleOf(lines, 'Imported ER diagram')}"`];
  state.items.forEach((entity, id) => out.push(...block(`entity ${id}${entity.label !== id ? ` "${entity.label}"` : ''}`, entity.members)));
  state.relations.forEach(({ from, to, card, label }) => out.push(`relationship ${from} ${card} ${to}${label ? ` "${label}"` : ''}`));
  return { kind: 'er', dsl: out.join('\n'), skipped: state.skipped, empty: state.items.size === 0 };
};
