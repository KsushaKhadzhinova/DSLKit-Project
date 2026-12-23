import { embeddedResult } from './embedded-source.js';
import { COLOR } from '../notations/common.js';
import { NOTATIONS, parseDiagram } from '../notations/index.js';

// Turns PlantUML and Mermaid text into DSLKit code. Three kinds of diagram are understood:
// flowcharts (Mermaid), sequence diagrams and state diagrams (both languages). Anything else is reported, never guessed.

const MAX_LABEL = 80;
// The characters of a name: letters and digits of any alphabet, so Russian names are read as they are.
const CH = '\\p{L}\\p{M}\\p{N}_';
const SKIPPED_FLOW = /^(subgraph|end|classDef|class|style|linkStyle|click|direction|accTitle|accDescr)\b/;
const SKIPPED_STATE = /^(note|direction|hide|skinparam|--|state\s+\S+\s*\{|.*<<.*>>)/i;
const PARTICIPANT_WORD = '(participant|actor|boundary|control|entity|database|collections|queue)';

const sanitizeId = (raw) => {
  const id = String(raw)
    .replace(/^"|"$/g, '')
    .replace(/[^\p{L}\p{M}\p{N}_.-]+/gu, '_')
    .replace(/^-+|-+$/g, '');
  return id === '' ? 'n' : id;
};
const cleanText = (raw) =>
  String(raw ?? '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/#quot;/g, "'")
    .replace(/\\/g, '')
    .replace(/"/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_LABEL);
const unquoted = (value) => value.trim().replace(/^"(.*)"$/, '$1');

// The lines of the code without comments, empty lines and the PlantUML frame.
const linesOf = (source) =>
  source
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/;$/, ''))
    .filter((line) => line !== '' && !line.startsWith('%%') && !line.startsWith("'") && !/^@(startuml|enduml)/i.test(line));

const titleOf = (lines, fallback) => {
  const line = lines.find((item) => /^title\s+/i.test(item));
  return line ? cleanText(line.replace(/^title\s+/i, '')) || fallback : fallback;
};

const addUnique = (list, value) => {
  if (!list.includes(value)) list.push(value);
};

// The comment `%% dslkit {...}` of a DSLKit export tells the notation, the title, the real ids and the kinds of nodes: a Mermaid shape alone cannot.
// It is trusted only as far as every word is a keyword of that notation, every id and colour is well formed.
const metaOf = (text) => {
  const PREFIX = '%% dslkit ';
  const line = text
    .split(/\r?\n/)
    .map((item) => item.trim())
    .find((item) => item.startsWith(PREFIX));
  if (!line) return null;
  let data;
  try {
    data = JSON.parse(line.slice(PREFIX.length));
  } catch {
    return null;
  }
  const key = String(data?.notation);
  const spec = Object.hasOwn(NOTATIONS, key) ? NOTATIONS[key] : null;
  if (!spec?.nodes || !spec.edges || typeof data.nodes !== 'object' || data.nodes === null || !Array.isArray(data.edges)) return null;
  const good = (word, table) => typeof word === 'string' && Object.hasOwn(table, word);
  const nodes = Object.entries(data.nodes);
  if (!nodes.every(([, item]) => good(item?.word, spec.nodes) && typeof item.id === 'string' && sanitizeId(item.id) === item.id)) return null;
  if (!data.edges.every((word) => good(word, spec.edges))) return null;
  return { key, spec, title: typeof data.title === 'string' ? data.title : '', nodes: new Map(nodes), edges: data.edges };
};

// The DSL of a flowchart that came from a DSLKit export: the notation, the title and the kinds are the ones that were exported.
const withMeta = (meta, nodes, edges) => {
  if (![...nodes.keys()].every((name) => meta.nodes.has(name)) || edges.length !== meta.edges.length) return null;
  const head = meta.key.startsWith('uml-') ? `uml ${meta.key.slice(4)}` : meta.key;
  const out = [`diagram ${head} "${cleanText(meta.title) || 'Imported flowchart'}"`];
  nodes.forEach((label, name) => {
    const { id, word, color } = meta.nodes.get(name);
    out.push(`${word} ${id} "${label || id}"${COLOR.test(String(color)) ? ` color=${color}` : ''}`);
  });
  edges.forEach(({ from, to, label }, at) => out.push(`${meta.edges[at]} ${meta.nodes.get(from).id} -> ${meta.nodes.get(to).id}${label ? ` "${label}"` : ''}`));
  return out.join('\n');
};

// Mermaid flowchart: nodes with a shape and a label, links with an optional label.
const importFlowchart = (lines, text = '') => {
  const nodes = new Map();
  const edges = [];
  const skipped = [];
  const touch = (token) => {
    const [head] = token.trim().split(':::');
    const found = /^([\p{L}\p{M}\p{N}_.-]+)(.*)$/u.exec(head.trim());
    if (!found) return null;
    const id = sanitizeId(found[1]);
    const label = cleanText(unquoted(found[2].replace(/^[[\](){}/\\>|]+/, '').replace(/[[\](){}/\\|]+$/, '')));
    if (!nodes.has(id) || (nodes.get(id) === '' && label !== '')) nodes.set(id, label);
    return id;
  };
  lines.forEach((line) => {
    if (/^(graph|flowchart)\b/.test(line) || line === 'end') return;
    if (SKIPPED_FLOW.test(line)) return addUnique(skipped, line.split(/\s+/)[0]);
    const normal = line.replace(/--\s+([^->|][^>]*?)\s+-->/g, '-->|$1|').replace(/==\s+([^=>|][^>]*?)\s+==>/g, '==>|$1|');
    const unsupported = /\s(<-->|--[ox]|~~~)\s/.exec(normal);
    if (unsupported) return addUnique(skipped, unsupported[1]);
    const parts = normal.split(/\s*(-->|---|==>|===|-\.->|-\.-)(?:\|([^|]*)\|)?\s*/);
    const groups = [];
    for (let at = 0; at < parts.length; at += 3)
      groups.push(
        parts[at]
          .split(/\s+&\s+/)
          .map(touch)
          .filter(Boolean),
      );
    for (let at = 0; at + 1 < groups.length; at += 1) {
      const label = cleanText(unquoted(parts[at * 3 + 2] ?? ''));
      groups[at].forEach((from) => groups[at + 1].forEach((to) => edges.push({ from, to, label })));
    }
    if (parts.length === 1 && groups[0].length === 0) addUnique(skipped, line.split(/\s+/)[0]);
  });
  const meta = metaOf(text);
  const exact = meta ? withMeta(meta, nodes, edges) : null;
  if (exact) return { kind: 'flowchart', dsl: exact, skipped, empty: nodes.size === 0 };
  const out = ['diagram graph "Imported flowchart"', 'mode directed'];
  nodes.forEach((label, id) => out.push(label && label !== id ? `vertex ${id} "${label}"` : `vertex ${id}`));
  edges.forEach(({ from, to, label }) => out.push(`edge ${from} -> ${to}${label ? ` "${label}"` : ''}`));
  return { kind: 'flowchart', dsl: out.join('\n'), skipped, empty: nodes.size === 0 };
};

const ARROWS = {
  mermaid: { '->>': 'sync', '-->>': 'return', '->': 'sync', '-->': 'return', '-)': 'async', '--)': 'async', '-x': 'sync', '--x': 'return' },
  plantuml: { '->': 'sync', '->>': 'async', '-->': 'return', '-->>': 'return', '<-': 'sync', '<--': 'return', '<<-': 'async' },
};
const SIGNS = { sync: '->', async: '->>', return: '-->' };
const NAME = `("[^"]+"|[${CH}.]+(?:-[${CH}.]+)*)`;
const MESSAGE = new RegExp(`^${NAME}\\s*(<<-|<--|<-|-->>|->>|--\\)|-\\)|--x|-x|-->|->)\\s*[+-]?\\s*${NAME}\\s*(?::\\s*(.*))?$`, 'u');

// Sequence diagrams: participants first, then the messages in the order of the lines.
const importSequence = (lines, dialect) => {
  const participants = new Map();
  const messages = [];
  const skipped = [];
  const declare = (id, label, kind) => {
    const known = participants.get(id);
    if (!known) participants.set(id, { label: label || id, kind });
    else if (label) known.label = label;
  };
  // A quoted name that was declared with a short name means that participant.
  const resolve = (name) => {
    const label = cleanText(unquoted(name));
    const declared = [...participants].find(([, item]) => item.label === label);
    return { id: declared ? declared[0] : sanitizeId(name), label };
  };
  lines.forEach((line) => {
    if (/^(sequenceDiagram|title\b)/i.test(line) || line === 'end') return;
    const word = new RegExp(`^${PARTICIPANT_WORD}\\s+(.+)$`, 'i').exec(line);
    if (word) {
      const kind = word[1].toLowerCase() === 'actor' ? 'actor' : 'participant';
      const rest = word[2].trim();
      const quoted = /^"([^"]+)"\s+as\s+(\S+)$/.exec(rest);
      const aliased = /^(\S+)\s+as\s+(.+)$/.exec(rest);
      if (quoted) declare(sanitizeId(quoted[2]), cleanText(quoted[1]), kind);
      else if (aliased) declare(sanitizeId(aliased[1]), cleanText(unquoted(aliased[2])), kind);
      else declare(sanitizeId(rest), cleanText(unquoted(rest)), kind);
      return;
    }
    const found = MESSAGE.exec(line);
    if (!found) return addUnique(skipped, line.split(/\s+/)[0]);
    const [, first, arrow, second, text] = found;
    const kind = ARROWS[dialect][arrow] ?? 'sync';
    const reversed = arrow.startsWith('<');
    const names = [first, second].map(resolve);
    names.forEach(({ id, label }) => declare(id, id === label.replace(/[^\p{L}\p{M}\p{N}_.-]+/gu, '_') ? '' : label, 'participant'));
    const [from, to] = reversed ? [names[1], names[0]] : names;
    messages.push({ from: from.id, to: to.id, kind, text: cleanText(text) });
  });
  const out = [`diagram uml sequence "${titleOf(lines, 'Imported sequence')}"`];
  participants.forEach(({ label, kind }, id) => out.push(label && label !== id ? `${kind} ${id} "${label}"` : `${kind} ${id}`));
  messages.forEach(({ from, to, kind, text }) => out.push(`${from} ${SIGNS[kind]} ${to}${text ? ` : ${text}` : ''}`));
  return { kind: 'sequence', dsl: out.join('\n'), skipped, empty: participants.size === 0 };
};

// State diagrams: [*] is the start when it is on the left of an arrow and the end when it is on the right.
const importState = (lines) => {
  const states = new Map();
  const transitions = [];
  const skipped = [];
  let initial = false;
  let final = false;
  const stateId = (raw) => {
    const text = raw.trim();
    if (text === '[*]') return null;
    const id = sanitizeId(text);
    if (!states.has(id)) states.set(id, '');
    return id;
  };
  lines.forEach((line) => {
    if (line === '}' || /^(stateDiagram|title\b)/i.test(line)) return;
    if (SKIPPED_STATE.test(line)) return addUnique(skipped, line.split(/\s+/)[0]);
    const named = /^state\s+(?:"([^"]+)"\s+as\s+(\S+)|(\S+)\s+as\s+"([^"]+)")\s*$/.exec(line);
    if (named) {
      const id = sanitizeId(named[2] ?? named[3]);
      states.set(id, cleanText(named[1] ?? named[4]));
      return;
    }
    const plain = /^state\s+([\p{L}\p{M}\p{N}_][\p{L}\p{M}\p{N}_.-]*)$/iu.exec(line);
    if (plain) return void stateId(plain[1]);
    const arrow = /^(\S+)\s*-->\s*(\S+?)\s*(?::\s*(.*))?$/.exec(line);
    if (!arrow) {
      const described = /^([\p{L}\p{M}\p{N}_][\p{L}\p{M}\p{N}_.-]*)\s*:\s*(.+)$/u.exec(line);
      if (described) return void stateId(described[1]);
      return addUnique(skipped, line.split(/\s+/)[0]);
    }
    const from = stateId(arrow[1]);
    const to = stateId(arrow[2]);
    if (from === null) initial = true;
    if (to === null) final = true;
    transitions.push({ from: from ?? 'start', to: to ?? 'end', label: cleanText(arrow[3]) });
  });
  const out = [`diagram uml state "${titleOf(lines, 'Imported state diagram')}"`];
  if (initial) out.push('initial start');
  states.forEach((label, id) => out.push(label && label !== id ? `state ${id} "${label}"` : `state ${id}`));
  if (final) out.push('final end');
  transitions.forEach(({ from, to, label }) => out.push(`transition ${from} -> ${to}${label ? ` "${label}"` : ''}`));
  return { kind: 'state', dsl: out.join('\n'), skipped, empty: states.size === 0 && !initial && !final };
};

const UNSUPPORTED = /^(classDiagram|erDiagram|gantt|pie|journey|gitGraph|mindmap|timeline|quadrantChart|requirementDiagram|C4Context|sankey|xychart|block)\b/;

// A text or a line this long is refused before any pattern runs on it, so a crafted file cannot freeze the page.
export const MAX_TEXT = 200000;
export const MAX_LINE = 2000;

// The result is { ok: true, kind, dsl, skipped } or { ok: false, reason, name }.
// A Markdown file keeps its diagram in a fenced block: the first mermaid or plantuml block is the source.
const STORED = /dslkit-source: ([A-Za-z0-9+/=]+)/;
const FENCED = /```[ \t]*(?:mermaid|plantuml|puml)[^\n]*\r?\n([\s\S]*?)```/i;

// The default titles of an import, in the language of the page; English is the text of the generators.
const TITLES = {
  ru: {
    'Imported flowchart': 'Импортированная схема',
    'Imported sequence': 'Импортированная диаграмма последовательности',
    'Imported state diagram': 'Импортированная диаграмма состояний',
  },
  en: { 'Imported flowchart': 'Imported flowchart', 'Imported sequence': 'Imported sequence', 'Imported state diagram': 'Imported state diagram' },
};
const localized = (result, lang) => {
  const table = TITLES[lang] ?? TITLES.en;
  return { ...result, dsl: result.dsl.replace(/"(Imported [a-z ]+)"/, (all, title) => `"${table[title] ?? title}"`) };
};

export const importDiagram = (source, { lang = 'en' } = {}) => {
  const raw = String(source ?? '');
  const text = FENCED.exec(raw)?.[1] ?? raw;
  if (text.length > MAX_TEXT) return { ok: false, reason: 'too-long' };
  // A file that DSLKit exported holds its code in a comment: the diagram comes back as it was, with the notation.
  const stored = embeddedResult(STORED.exec(text)?.[1]);
  if (stored) return { ok: true, kind: 'dsl', dsl: stored.code, skipped: [] };
  if (text.split(/\r?\n/).some((line) => line.length > MAX_LINE)) return { ok: false, reason: 'too-long' };
  const lines = linesOf(text);
  if (lines.length === 0) return { ok: false, reason: 'empty' };
  const first = lines[0];
  // A DSLKit text with a header nobody knows must not replace the code of the editor and be reported as imported.
  if (/^diagram\s+/.test(first))
    return parseDiagram(text).notation ? { ok: true, kind: 'dsl', dsl: text.trim(), skipped: [] } : { ok: false, reason: 'bad-header' };
  const unsupported = UNSUPPORTED.exec(first);
  if (unsupported) return { ok: false, reason: 'unsupported', name: unsupported[1] };
  const plantuml = /@startuml/i.test(text);
  let result;
  if (/^(graph|flowchart)\b/.test(first)) result = importFlowchart(lines, text);
  else if (/^sequenceDiagram\b/.test(first)) result = importSequence(lines, 'mermaid');
  else if (/^stateDiagram/.test(first) || (plantuml && (lines.some((line) => line.includes('[*]')) || lines.some((line) => /^state\s/i.test(line)))))
    result = importState(lines);
  else if (plantuml && lines.some((line) => /^(class|interface|enum|abstract)\s/i.test(line))) return { ok: false, reason: 'unsupported', name: 'class' };
  // An entity with a body in braces is an entity-relationship diagram, not a sequence participant: it is refused instead of being read as one.
  else if (plantuml && lines.some((line) => /^entity\b.*\{$/i.test(line))) return { ok: false, reason: 'unsupported', name: 'erd' };
  else if (plantuml && lines.some((line) => new RegExp(`^${PARTICIPANT_WORD}\\s`, 'i').test(line) || MESSAGE.test(line)))
    result = importSequence(lines, 'plantuml');
  else return { ok: false, reason: 'unknown' };
  return result.empty ? { ok: false, reason: 'empty' } : { ok: true, ...localized(result, lang) };
};
