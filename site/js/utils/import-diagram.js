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

const PARTICIPANT_LINE = new RegExp(`^${PARTICIPANT_WORD}\\s+(.+)$`, 'i');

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
    .replace(/\\(?=")/g, '')
    .replace(/"/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_LABEL)
    // A backslash stays in the text; the DSL string wants it doubled.
    .replace(/\\/g, '\\\\');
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

// A flowchart line is read by hand, character by character: a `;`, a `&` or an arrow counts only outside quotes, brackets and |labels|.
const OPENING = '([{';
const CLOSING = ')]}';
const spaceAt = (text, at) => at >= text.length || text[at].trim() === '';
const runOf = (text, at, char) => {
  let end = at;
  while (text[end] === char) end += 1;
  return end - at;
};
const headAt = (text, at) => at < text.length && '>ox'.includes(text[at]);
// `#quot;` and `#35;` are character codes, their `;` separates nothing. In a style statement `#f00;` is a colour, and its `;` does.
const STYLE_STATEMENT = /^\s*(?:style|linkStyle|classDef)\b/;
const endsEntity = (text, at) => {
  let start = at;
  while (start > 0 && /\w/.test(text[start - 1])) start -= 1;
  return start < at && text[start - 1] === '#';
};

const statementsOf = (line) => {
  const found = [];
  let depth = 0;
  let quoted = false;
  let piped = false;
  let start = 0;
  for (let at = 0; at < line.length; at += 1) {
    const char = line[at];
    if (char === '"') quoted = !quoted;
    else if (quoted) continue;
    else if (OPENING.includes(char)) depth += 1;
    else if (CLOSING.includes(char)) depth = Math.max(0, depth - 1);
    else if (char === '|' && depth === 0) piped = !piped;
    else if (char === ';' && depth === 0 && !piped && (STYLE_STATEMENT.test(line.slice(start, at)) || !endsEntity(line, at))) {
      found.push(line.slice(start, at));
      start = at + 1;
    }
  }
  return [...found, line.slice(start)].map((item) => item.trim()).filter((item) => item !== '');
};

// The end of a link that holds its text, `-- text -->`, `== text ==>` or `-. text .->`; `mark` is the sign of that end.
const closingLink = (text, from, mark) => {
  let quoted = false;
  for (let at = from; at < text.length; at += 1) {
    if (text[at] === '"') quoted = !quoted;
    if (quoted || text[at] !== mark) continue;
    const length = runOf(text, at, mark);
    const after = at + length;
    if (mark === '.' && text[after] === '-') return { at, end: after + (headAt(text, after + 1) ? 2 : 1) };
    if (mark !== '.' && length >= 2 && headAt(text, after)) return { at, end: after + 1 };
    if (mark !== '.' && length >= 3) return { at, end: after };
    at = after - 1;
  }
  return null;
};

// The link that starts at `at`, or null. `open` remembers the signs that have no closing link further on, so a long line is searched once.
const bodyAt = (text, at, open) => {
  const textLink = (from, mark) => {
    if (open.has(mark)) return null;
    const close = closingLink(text, from, mark);
    if (!close) open.add(mark);
    return close && { end: close.end, label: text.slice(from, close.at).trim() };
  };
  if (text.startsWith('~~~', at)) return { end: at + runOf(text, at, '~'), invisible: true };
  if (text.startsWith('-.', at)) {
    const after = at + 1 + runOf(text, at + 1, '.');
    if (text[after] === '-') return { end: after + (headAt(text, after + 1) ? 2 : 1) };
    return textLink(at + 2, '.');
  }
  if (!text.startsWith('--', at) && !text.startsWith('==', at)) return null;
  const mark = text[at];
  const length = runOf(text, at, mark);
  const after = at + length;
  if (!headAt(text, after)) return length > 2 ? { end: after } : textLink(after, mark);
  // `--orders-->` is a link with the text "orders", `--o B` is a link with a circle.
  const round = length === 2 && text[after] !== '>' && !spaceAt(text, after + 1) && text[after + 1] !== '|';
  return (round && textLink(after, mark)) || { end: after + 1 };
};

const linkAt = (text, at, open) => {
  const head = text[at];
  if (head === '<') return bodyAt(text, at + 1, open);
  // `o--o` and `x--x`: the same sign stands at both ends, after a space and after the node on the left.
  if ((head === 'o' || head === 'x') && at > 0 && spaceAt(text, at - 1) && text.slice(0, at).trim() !== '') {
    const link = bodyAt(text, at + 1, open);
    if (link && text[link.end - 1] === head) return link;
  }
  return bodyAt(text, at, open);
};

// The `|label|` that may follow a link.
const pipeLabel = (text, from) => {
  let start = from;
  while (start < text.length && spaceAt(text, start)) start += 1;
  if (text[start] !== '|') return null;
  let quoted = false;
  for (let at = start + 1; at < text.length; at += 1) {
    if (text[at] === '"') quoted = !quoted;
    else if (text[at] === '|' && !quoted) return { label: text.slice(start + 1, at), end: at + 1 };
  }
  return null;
};

// A `|` that opens a label but is never closed.
const isUnclosed = (piped, text, from) => !piped && text.slice(from).trimStart().startsWith('|');

// Follows quotes and brackets: `top` is false for a character inside them or one that opens or closes them.
const nesting = () => {
  let depth = 0;
  let quoted = false;
  const top = (char) => {
    if (char === '"') quoted = !quoted;
    else if (quoted) return false;
    else if (OPENING.includes(char)) depth += 1;
    else if (CLOSING.includes(char)) depth = Math.max(0, depth - 1);
    else return depth === 0;
    return false;
  };
  return { top, broken: () => quoted || depth > 0 };
};

const isAmpersandJoin = (statement, at) => statement[at] === '&' && at > 0 && spaceAt(statement, at - 1) && spaceAt(statement, at + 1);

// `A & B -->|yes| C` becomes groups [[A, B], [C]] and labels ['yes']. `broken` means a quote or a bracket that is not closed.
const chainOf = (statement) => {
  const groups = [[]];
  const labels = [];
  const open = new Set();
  const links = [];
  const nest = nesting();
  let invisible = false;
  let unclosed = false;
  let start = 0;
  const cut = (end) => groups[groups.length - 1].push(statement.slice(start, end));
  for (let at = 0; at < statement.length; at += 1) {
    const char = statement[at];
    if (!nest.top(char)) continue;
    if (isAmpersandJoin(statement, at)) {
      cut(at);
      start = at + 1;
    } else {
      const link = linkAt(statement, at, open);
      if (!link) continue;
      cut(at);
      groups.push([]);
      const piped = pipeLabel(statement, link.end);
      labels.push(piped?.label ?? link.label ?? '');
      const both = '<ox'.includes(char);
      links.push({ plain: !both && !'>ox'.includes(statement[link.end - 1]), both });
      invisible ||= link.invisible === true;
      unclosed ||= isUnclosed(piped, statement, link.end);
      start = piped?.end ?? link.end;
      at = start - 1;
    }
  }
  cut(statement.length);
  return { groups, labels, links, invisible, broken: nest.broken(), unclosed };
};

// Mermaid flowchart: nodes with a shape and a label, links with an optional label.
const importFlowchart = (lines, text = '') => {
  const nodes = new Map();
  const edges = [];
  const skipped = [];
  const touch = (token) => {
    const [head] = token.trim().split(':::');
    const found = /^([\p{L}\p{M}\p{N}_.-]+)(.*)$/u.exec(head.trim());
    if (!found) return void addUnique(skipped, head.trim().split(/\s+/)[0]);
    const id = sanitizeId(found[1]);
    const label = cleanText(unquoted(found[2].replace(/^[[\](){}/\\>|]+/, '').replace(/[[\](){}/\\|]+$/, '')));
    if (!nodes.has(id) || (nodes.get(id) === '' && label !== '')) nodes.set(id, label);
    return id;
  };
  lines.flatMap(statementsOf).forEach((line) => {
    if (/^(graph|flowchart)\b/.test(line) || line === 'end') return;
    const [word] = line.split(/\s+/);
    if (SKIPPED_FLOW.test(line)) return addUnique(skipped, word);
    const chain = chainOf(line);
    if (chain.invisible) return addUnique(skipped, '~~~');
    if (chain.broken) return addUnique(skipped, word);
    if (chain.unclosed) return addUnique(skipped, '|label|');
    const groups = chain.groups.map((group) => group.map(touch).filter(Boolean));
    chain.labels.forEach((raw, at) => {
      const label = cleanText(unquoted(raw));
      const { plain, both } = chain.links[at];
      groups[at].forEach((from) =>
        groups[at + 1].forEach((to) => {
          edges.push({ from, to, label, plain });
          if (both) edges.push({ from: to, to: from, label, plain: false });
        }),
      );
    });
    if (groups.length === 1 && groups[0].length === 0) addUnique(skipped, word);
  });
  const meta = metaOf(text);
  const exact = meta ? withMeta(meta, nodes, edges) : null;
  if (exact) return { kind: 'flowchart', dsl: exact, skipped, empty: nodes.size === 0 };
  // `A --- B` has no arrow: when every link is such, the graph is undirected; a mix cannot be kept, so the arrows are given and the lines are reported.
  const undirected = edges.length > 0 && edges.every((edge) => edge.plain);
  if (!undirected && edges.some((edge) => edge.plain)) addUnique(skipped, '---');
  const out = ['diagram graph "Imported flowchart"', `mode ${undirected ? 'undirected' : 'directed'}`];
  nodes.forEach((label, id) => out.push(label && label !== id ? `vertex ${id} "${label}"` : `vertex ${id}`));
  edges.forEach(({ from, to, label }) => out.push(`edge ${from} ${undirected ? '--' : '->'} ${to}${label ? ` "${label}"` : ''}`));
  return { kind: 'flowchart', dsl: out.join('\n'), skipped, empty: nodes.size === 0 };
};

const ARROWS = {
  mermaid: { '->>': 'sync', '-->>': 'return', '->': 'sync', '-->': 'return', '-)': 'async', '--)': 'async', '-x': 'sync', '--x': 'return' },
  plantuml: { '->': 'sync', '->>': 'async', '-->': 'return', '-->>': 'return', '<-': 'sync', '<--': 'return', '<<-': 'async' },
};
const SIGNS = { sync: '->', async: '->>', return: '-->' };
const NAME = `("[^"]+"|[${CH}.]+(?:-[${CH}.]+)*)`;
const MESSAGE = new RegExp(`^${NAME}\\s*(<<-|<--|<-|-->>|->>|--\\)|-\\)|--x|-x|-->|->)\\s*[+-]?\\s*${NAME}\\s*(?::\\s*(.*))?$`, 'u');

const FRAGMENT_LINE = /^(alt|opt|loop|par)(?:\s(.*))?$/i;
const NEXT_LINE = /^(else|and)(?:\s(.*))?$/i;
const LIFE_LINE = /^(create|destroy|activate|deactivate)\s(.+)$/i;

// The statements of a sequence diagram that are not messages: fragments, their branches, creation, destruction and activation.
// Returns the line of the DSL, '' for a line that is dropped on purpose, null for a line that is not of this kind.
const sequenceStatement = (line, stack, touch) => {
  const open = FRAGMENT_LINE.exec(line);
  const next = NEXT_LINE.exec(line);
  const life = LIFE_LINE.exec(line);
  const guard = (value) => cleanText(unquoted((value ?? '').trim())).replace(/"/g, "'");
  const quoted = (word, value) => (guard(value) ? `${word} "${guard(value)}"` : word);
  if (line.toLowerCase() === 'end') return stack.pop() ? 'end' : '';
  if (open) {
    stack.push(open[1].toLowerCase());
    return quoted(open[1].toLowerCase(), open[2]);
  }
  if (next) return stack.length ? quoted(stack.at(-1) === 'par' ? 'and' : 'else', next[2]) : null;
  return life ? `${life[1].toLowerCase()} ${touch(life[2].trim())}` : null;
};

// Sequence diagrams: participants first, then the messages in the order of the lines.
const importSequence = (lines, dialect) => {
  const participants = new Map();
  const messages = [];
  const skipped = [];
  // label -> ids in declaration order: keeps the lookup of a quoted name constant instead of a scan of all participants.
  const byLabel = new Map();
  const order = new Map();
  const index = (label, id) => {
    const ids = byLabel.get(label) ?? [];
    ids.push(id);
    ids.sort((x, y) => order.get(x) - order.get(y));
    byLabel.set(label, ids);
  };
  const declare = (id, label, kind) => {
    const known = participants.get(id);
    if (!known) {
      participants.set(id, { label: label || id, kind });
      order.set(id, order.size);
      index(label || id, id);
    } else if (label && label !== known.label) {
      byLabel.set(
        known.label,
        byLabel.get(known.label).filter((item) => item !== id),
      );
      known.label = label;
      index(label, id);
    }
  };
  // A quoted name that was declared with a short name means that participant.
  const resolve = (name) => {
    const label = cleanText(unquoted(name));
    const declared = byLabel.get(label)?.[0];
    return { id: declared ?? sanitizeId(name), label };
  };
  const stack = [];
  // A participant that is named in a statement without a declaration is declared on the spot.
  const note = ({ id, label }) => declare(id, id === label.replace(/[^\p{L}\p{M}\p{N}_.-]+/gu, '_') ? '' : label, 'participant');
  const touch = (name) => {
    const named = resolve(name);
    note(named);
    return named.id;
  };
  lines.forEach((source) => {
    // Mermaid declares a created participant in the line "create participant X": here it is a plain declaration.
    const line = source.replace(/^create\s+(?=(?:participant|actor)\b)/i, '');
    if (/^(sequenceDiagram|title\b)/i.test(line)) return;
    const word = PARTICIPANT_LINE.exec(line);
    if (word) {
      const kind = word[1].toLowerCase() === 'actor' ? 'actor' : 'participant';
      const rest = word[2].trim();
      const quoted = /^"([^"]+)"\s+as\s+(\S+)$/.exec(rest);
      const aliased = /^(\S+)\s+as\s+(.+)$/.exec(rest);
      const id = sanitizeId(quoted ? quoted[2] : aliased ? aliased[1] : rest);
      declare(id, cleanText(quoted ? quoted[1] : unquoted(aliased ? aliased[2] : rest)), kind);
      if (line !== source) messages.push({ raw: `create ${id}` });
      return;
    }
    const found = MESSAGE.exec(line);
    if (!found) {
      const raw = sequenceStatement(line, stack, touch);
      if (raw === null) addUnique(skipped, line.split(/\s+/)[0]);
      else if (raw) messages.push({ raw });
      return;
    }
    const [, first, arrow, second, text] = found;
    const kind = ARROWS[dialect][arrow] ?? 'sync';
    const reversed = arrow.startsWith('<');
    const names = [first, second].map(resolve);
    names.forEach(note);
    const [from, to] = reversed ? [names[1], names[0]] : names;
    messages.push({ from: from.id, to: to.id, kind, text: cleanText(text) });
  });
  const out = [`diagram uml sequence "${titleOf(lines, 'Imported sequence')}"`];
  participants.forEach(({ label, kind }, id) => out.push(label && label !== id ? `${kind} ${id} "${label}"` : `${kind} ${id}`));
  messages.forEach(({ raw, from, to, kind, text }) => out.push(raw ?? `${from} ${SIGNS[kind]} ${to}${text ? ` : ${text}` : ''}`));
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

// PlantUML shapes that are not a sequence of participants are refused with the name of what they are.
const plantumlRefusal = (lines) => {
  if (lines.some((line) => /^(class|interface|enum|abstract)\s/i.test(line))) return 'class';
  // An entity with a body in braces is an entity-relationship diagram, not a sequence participant.
  if (lines.some((line) => /^entity\b.*\{$/i.test(line))) return 'erd';
  // Blocks joined by arrows (the PlantUML export of a flowchart) are not a sequence of participants.
  if (lines.some((line) => /^(rectangle|node|component|card|frame|folder|package|cloud|storage|artifact|agent|usecase|circle|diamond|hexagon)\b/i.test(line)))
    return 'blocks';
  return '';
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
  else if (plantuml && plantumlRefusal(lines)) return { ok: false, reason: 'unsupported', name: plantumlRefusal(lines) };
  else if (plantuml && lines.some((line) => new RegExp(`^${PARTICIPANT_WORD}\\s`, 'i').test(line) || MESSAGE.test(line)))
    result = importSequence(lines, 'plantuml');
  else return { ok: false, reason: 'unknown' };
  return result.empty ? { ok: false, reason: 'empty' } : { ok: true, ...localized(result, lang) };
};
