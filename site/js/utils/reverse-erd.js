import { pick } from './lang.js';

// Reverse engineering: SQL (CREATE TABLE of PostgreSQL or SQLite) and OpenAPI (JSON or YAML) become DSLKit ERD code.
// No regular expression with a repeated group is used: the text is read by one pass over the characters (quotes, comments, brackets), so the
// time is linear. The input is limited, no code is executed and nothing is requested over the network. Result: { ok, code, warnings }
// or { ok: false, reason, warnings }.
export const MAX_INPUT = 1024 * 1024;
export const MAX_TABLES = 200;
export const MAX_COLUMNS = 200;
const MAX_DEPTH = 40;

const WORDS = {
  'too-large': { ru: 'Вход больше {max} знаков, он не читается.', en: 'The input is longer than {max} characters, it is not read.' },
  empty: { ru: 'В тексте нет ни одной таблицы.', en: 'The text has no tables.' },
  syntax: { ru: 'Текст не удалось прочитать как {kind}.', en: 'The text could not be read as {kind}.' },
  'cut-tables': { ru: 'Таблиц больше {max}, лишние пропущены.', en: 'There are more than {max} tables, the rest are skipped.' },
  'cut-columns': { ru: 'В {table} больше {max} столбцов, лишние пропущены.', en: '{table} has more than {max} columns, the rest are skipped.' },
  'ref-unknown': {
    ru: 'Ссылка {table}.{column} на неизвестную таблицу {ref} пропущена.',
    en: 'The reference {table}.{column} to the unknown table {ref} is skipped.',
  },
  'skipped-schemas': { ru: 'Схем без свойств пропущено: {n}.', en: 'Schemas without properties skipped: {n}.' },
  renamed: { ru: 'Имя «{name}» записано как {id}.', en: 'The name "{name}" is written as {id}.' },
  'no-keys': { ru: 'У {table} нет первичного ключа.', en: '{table} has no primary key.' },
};
export const warn = (warnings, code, lang, params) => warnings.push(pick(WORDS[code], lang, params));

const WORD_CHAR = (ch) => (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9') || ch === '_' || ch === '$' || ch > '\u007f';
const SPACE = (ch) => ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\f';

// A name of the diagram: letters, digits, `_`, `.`, `-`; everything else becomes `_`.
export const safe = (name) => {
  const out = [...String(name)].map((ch) => (WORD_CHAR(ch) || ch === '.' || ch === '-' ? ch : '_')).join('');
  return out === '' || out.startsWith('-') || out.endsWith('-') ? `_${out.replaceAll('-', '_')}` : out;
};

const uniqueId = (name, used, warnings, lang) => {
  const base = safe(name);
  let id = base;
  for (let n = 2; used.has(id); n += 1) id = `${base}_${n}`;
  used.add(id);
  if (id !== name) warn(warnings, 'renamed', lang, { name, id });
  return id;
};

// ---------- the ERD code from a model { tables: [{ name, columns: [{ name, type, pk, unique, notnull, ref }] }], links: [{ from, to, card }] } ----------
const emit = (model, title) => {
  const lines = [`diagram erd "${String(title).replaceAll('"', "'")}"`];
  model.tables.forEach((table) => {
    lines.push(`entity ${table.id} {`);
    table.columns.forEach((column) => {
      const flags = [column.pk && 'pk', column.unique && !column.pk && 'unique', column.notnull && !column.pk && 'notnull'].filter(Boolean).join(' ');
      lines.push(`  ${column.id} ${column.type}${flags ? ` ${flags}` : ''}${column.ref ? ` -> ${column.ref}` : ''}`);
    });
    lines.push('}');
  });
  model.links.forEach((link) => lines.push(`relationship ${link.from} ${link.card} ${link.to}`));
  return lines.join('\n');
};

// ======================================== SQL ========================================
// Tokens: { kind: 'id' | 'word' | 'sym' | 'str', text }. Comments (`--`, `/* */`) are dropped, quoted names ("x", `x`, [x]) are ids.
const CLOSE = { '"': '"', '`': '`', '[': ']' };

// The end of a comment or a run of spaces that starts at the position, or -1 when there is none.
const skipAt = (text, i) => {
  if (SPACE(text[i])) return i + 1;
  if (text[i] === '-' && text[i + 1] === '-') {
    const end = text.indexOf('\n', i);
    return end === -1 ? text.length : end;
  }
  if (text[i] === '/' && text[i + 1] === '*') {
    const end = text.indexOf('*/', i + 2);
    return end === -1 ? text.length : end + 2;
  }
  return -1;
};

// One token from the position: the token and the position after it.
const tokenAt = (text, i) => {
  const ch = text[i];
  if (ch === "'") {
    let j = i + 1;
    while (j < text.length && (text[j] !== "'" || text[j + 1] === "'")) j += text[j] === "'" ? 2 : 1;
    return [{ kind: 'str', text: text.slice(i + 1, j) }, j + 1];
  }
  if (CLOSE[ch]) {
    const end = text.indexOf(CLOSE[ch], i + 1);
    const stop = end === -1 ? text.length : end;
    return [{ kind: 'id', text: text.slice(i + 1, stop) }, stop + 1];
  }
  if (WORD_CHAR(ch)) {
    let j = i + 1;
    while (j < text.length && (WORD_CHAR(text[j]) || text[j] === '.')) j += 1;
    return [{ kind: 'word', text: text.slice(i, j) }, j];
  }
  return [{ kind: 'sym', text: ch }, i + 1];
};

const tokenize = (text) => {
  const tokens = [];
  let i = 0;
  while (i < text.length) {
    const skip = skipAt(text, i);
    if (skip !== -1) i = skip;
    else {
      const [token, next] = tokenAt(text, i);
      tokens.push(token);
      i = next;
    }
  }
  return tokens;
};

const isWord = (token, ...names) => token !== undefined && token.kind === 'word' && names.includes(token.text.toLowerCase());
const isSym = (token, symbol) => token !== undefined && token.kind === 'sym' && token.text === symbol;

// Splits the tokens at top-level symbols (outside brackets).
const splitTop = (tokens, symbol) => {
  const parts = [[]];
  let depth = 0;
  tokens.forEach((token) => {
    if (isSym(token, '(')) depth += 1;
    if (isSym(token, ')')) depth -= 1;
    if (depth === 0 && isSym(token, symbol)) parts.push([]);
    else parts.at(-1).push(token);
  });
  return parts.filter((part) => part.length > 0);
};

// `schema.table` (also `"s"."t"`) is the table `t`; the name of a table is the last part.
const nameAt = (tokens, at) => {
  let index = at;
  let token = tokens[index];
  while (token && tokens[index + 1]) {
    if (isSym(tokens[index + 1], '.') && tokens[index + 2]) index += 2;
    else if (token.kind === 'word' && token.text.endsWith('.')) index += 1;
    else break;
    token = tokens[index];
  }
  const text = token ? token.text : '';
  return { name: text.includes('.') ? text.slice(text.lastIndexOf('.') + 1) : text, next: index + 1 };
};

// A list `(a, b)` from the position: the names and the position after the closing bracket.
const listAt = (tokens, at) => {
  if (!isSym(tokens[at], '(')) return { names: [], next: at };
  const names = [];
  let index = at + 1;
  while (index < tokens.length && !isSym(tokens[index], ')')) {
    if (tokens[index].kind === 'id' || tokens[index].kind === 'word') names.push(tokens[index].text);
    index += 1;
  }
  return { names, next: index + 1 };
};

const TYPE_STOP = [
  'not',
  'null',
  'primary',
  'unique',
  'references',
  'default',
  'check',
  'constraint',
  'generated',
  'collate',
  'identity',
  'autoincrement',
  'auto_increment',
  'on',
];

// A type as a word without spaces: `character varying(50)` is `varchar(50)`, `double precision` is `double`, `timestamp with time zone` is `timestamptz`.
const typeOf = (tokens, start) => {
  const words = [];
  let index = start;
  let params = '';
  while (index < tokens.length && !isWord(tokens[index], ...TYPE_STOP) && !isSym(tokens[index], ',')) {
    const token = tokens[index];
    if (isSym(token, '(')) {
      const end = tokens.findIndex((other, at) => at > index && isSym(other, ')'));
      const stop = end === -1 ? tokens.length : end;
      params = `(${tokens
        .slice(index + 1, stop)
        .filter((item) => !isSym(item, ','))
        .map((item) => item.text)
        .join(',')})`;
      index = stop + 1;
    } else {
      if (token.kind === 'word' || token.kind === 'id') words.push(token.text.toLowerCase());
      index += 1;
    }
  }
  const first = words[0] ?? 'text';
  let base = first;
  if (first === 'character') base = words[1] === 'varying' ? 'varchar' : 'char';
  else if (first === 'timestamp' || first === 'time') base = words.includes('with') ? `${first}tz` : first;
  return { type: `${base}${params}`, next: index };
};

// REFERENCES table [(column)] from the position.
const referenceAt = (tokens, at) => {
  const { name, next } = nameAt(tokens, at);
  return { table: name, columns: listAt(tokens, next).names, next: next };
};

const columnOf = (tokens) => {
  const name = tokens[0].text;
  const { type, next } = typeOf(tokens, 1);
  const column = { name, type, pk: false, unique: false, notnull: false, ref: null };
  for (let index = next; index < tokens.length; index += 1) {
    if (isWord(tokens[index], 'primary') && isWord(tokens[index + 1], 'key')) column.pk = true;
    else if (isWord(tokens[index], 'not') && isWord(tokens[index + 1], 'null')) column.notnull = true;
    else if (isWord(tokens[index], 'unique')) column.unique = true;
    else if (isWord(tokens[index], 'references')) column.ref = referenceAt(tokens, index + 1);
  }
  if (column.pk) column.notnull = true;
  return column;
};

// A table constraint: PRIMARY KEY (...), UNIQUE (...), FOREIGN KEY (...) REFERENCES t (...).
const constraintOf = (tokens) => {
  let at = 0;
  if (isWord(tokens[0], 'constraint')) at = 2;
  const kind = tokens[at];
  if (isWord(kind, 'primary')) return { kind: 'pk', names: listAt(tokens, at + 2).names };
  if (isWord(kind, 'unique')) return { kind: 'unique', names: listAt(tokens, at + 1).names };
  if (isWord(kind, 'foreign')) {
    const own = listAt(tokens, at + 2);
    const refAt = tokens.findIndex((token, index) => index >= own.next && isWord(token, 'references'));
    return { kind: 'fk', names: own.names, ref: refAt === -1 ? null : referenceAt(tokens, refAt + 1) };
  }
  return null;
};

const CONSTRAINT_START = ['constraint', 'primary', 'unique', 'foreign', 'check', 'exclude', 'like'];

const applyConstraint = (table, constraint) => {
  const find = (name) => table.columns.find((column) => column.name.toLowerCase() === name.toLowerCase());
  if (constraint.kind === 'pk')
    constraint.names.forEach((name) => {
      const column = find(name);
      if (column) Object.assign(column, { pk: true, notnull: true });
    });
  if (constraint.kind === 'unique' && constraint.names.length === 1) {
    const column = find(constraint.names[0]);
    if (column) column.unique = true;
  }
  if (constraint.kind === 'fk' && constraint.ref && constraint.names.length === 1) {
    const column = find(constraint.names[0]);
    if (column) column.ref = constraint.ref;
  }
};

const readCreate = (tokens, tables, warnings, lang) => {
  let at = 1;
  while (isWord(tokens[at], 'temp', 'temporary', 'unlogged', 'global', 'local')) at += 1;
  if (!isWord(tokens[at], 'table')) return;
  at += 1;
  if (isWord(tokens[at], 'if') && isWord(tokens[at + 1], 'not') && isWord(tokens[at + 2], 'exists')) at += 3;
  const { name, next } = nameAt(tokens, at);
  if (!isSym(tokens[next], '(')) return;
  const end = tokens.findLastIndex((token) => isSym(token, ')'));
  const items = splitTop(tokens.slice(next + 1, end === -1 ? tokens.length : end), ',');
  const table = { name, columns: [], constraints: [] };
  items.forEach((item) => {
    if (isWord(item[0], ...CONSTRAINT_START)) {
      const constraint = constraintOf(item);
      if (constraint) table.constraints.push(constraint);
    } else if (table.columns.length < MAX_COLUMNS) table.columns.push(columnOf(item));
    else if (!table.cut) {
      table.cut = true;
      warn(warnings, 'cut-columns', lang, { table: name, max: MAX_COLUMNS });
    }
  });
  table.constraints.forEach((constraint) => applyConstraint(table, constraint));
  if (table.columns.length > 0) tables.push(table);
};

// ALTER TABLE t ADD [CONSTRAINT n] FOREIGN KEY / PRIMARY KEY / UNIQUE ...
const readAlter = (tokens, tables) => {
  if (!isWord(tokens[1], 'table')) return;
  let at = 2;
  if (isWord(tokens[at], 'only')) at += 1;
  if (isWord(tokens[at], 'if') && isWord(tokens[at + 1], 'exists')) at += 2;
  const { name, next } = nameAt(tokens, at);
  const table = tables.find((item) => item.name === name);
  const addAt = tokens.findIndex((token, index) => index >= next && isWord(token, 'add'));
  if (!table || addAt === -1) return;
  const constraint = constraintOf(tokens.slice(addAt + 1));
  if (constraint) applyConstraint(table, constraint);
};

const sqlModel = (text, lang, warnings) => {
  const tables = [];
  splitTop(tokenize(text), ';').forEach((tokens) => {
    if (isWord(tokens[0], 'create') && tables.length < MAX_TABLES) readCreate(tokens, tables, warnings, lang);
    else if (isWord(tokens[0], 'create')) warn(warnings, 'cut-tables', lang, { max: MAX_TABLES });
    else if (isWord(tokens[0], 'alter')) readAlter(tokens, tables);
  });
  return tables;
};

// The model of the diagram from the read tables: names become ids, references become links 1:N from the referenced table.
const buildFromTables = (tables, lang, warnings) => {
  const used = new Set();
  const ids = new Map();
  const model = { tables: [], links: [] };
  tables.forEach((table) => {
    const id = uniqueId(table.name, used, warnings, lang);
    ids.set(table.name.toLowerCase(), id);
    model.tables.push({ id, name: table.name, columns: table.columns });
  });
  model.tables.forEach((table) => {
    const names = new Set();
    table.columns = table.columns.map((column) => {
      let id = safe(column.name);
      for (let n = 2; names.has(id); n += 1) id = `${safe(column.name)}_${n}`;
      names.add(id);
      const target = column.ref ? ids.get(column.ref.table.toLowerCase()) : undefined;
      if (column.ref && !target) warn(warnings, 'ref-unknown', lang, { table: table.id, column: column.name, ref: column.ref.table });
      if (target) model.links.push({ from: target, to: table.id, card: column.unique || column.pk ? '1:1' : '1:N' });
      return { id, type: column.type, pk: column.pk, unique: column.unique, notnull: column.notnull, ref: target ?? '' };
    });
    if (!table.columns.some((column) => column.pk)) warn(warnings, 'no-keys', lang, { table: table.id });
  });
  return model;
};

const finish = (model, title, warnings, lang) => {
  if (model.tables.length === 0) {
    warn(warnings, 'empty', lang, {});
    return { ok: false, reason: 'empty', warnings };
  }
  return { ok: true, code: emit(model, title), warnings };
};

// SQL text (CREATE TABLE and ALTER TABLE ... ADD FOREIGN KEY) to the code of an ERD.
export const sqlToErd = (text, lang = 'ru', title = 'SQL') => {
  const warnings = [];
  const source = String(text ?? '');
  if (source.length > MAX_INPUT) {
    warn(warnings, 'too-large', lang, { max: MAX_INPUT });
    return { ok: false, reason: 'too-large', warnings };
  }
  return finish(buildFromTables(sqlModel(source, lang, warnings), lang, warnings), title, warnings, lang);
};

// ======================================== YAML (the subset that OpenAPI files use) ========================================
// Maps, lists, scalars, quoted strings, `[a, b]`, `{}`, `|` and `>` blocks, comments. Anchors, tags and multiple documents are not supported.
const cutComment = (line) => {
  let quote = '';
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quote) {
      if (ch === quote) quote = '';
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '#' && (i === 0 || line[i - 1] === ' ')) return line.slice(0, i);
  }
  return line;
};

const colonAt = (text) => {
  let quote = '';
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      if (ch === quote) quote = '';
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === ':' && (i === text.length - 1 || text[i + 1] === ' ')) return i;
  }
  return -1;
};

const unquote = (text) => {
  const quote = text[0];
  if (text.length >= 2 && (quote === '"' || quote === "'") && text.at(-1) === quote)
    return quote === "'" ? text.slice(1, -1).replaceAll("''", "'") : safeJson(text);
  return null;
};
const safeJson = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return text.slice(1, -1);
  }
};

const flow = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return text.startsWith('[') ? text.slice(1, -1).split(',').map(scalar) : text;
  }
};

function scalar(raw) {
  const text = raw.trim();
  const quoted = unquote(text);
  if (quoted !== null) return quoted;
  if (text === '[]') return [];
  if (text === '{}') return {};
  if ((text.startsWith('[') && text.endsWith(']')) || (text.startsWith('{') && text.endsWith('}'))) return flow(text);
  if (text === 'true' || text === 'false') return text === 'true';
  if (text === 'null' || text === '~' || text === '') return null;
  return Number.isFinite(Number(text)) ? Number(text) : text;
}

const parseYaml = (text) => {
  const rows = [];
  text.split('\n').forEach((line) => {
    const clean = cutComment(line.replace(/\r$/, '')).trimEnd();
    if (clean.trim() === '' || clean.trim() === '---') return;
    const indent = clean.length - clean.trimStart().length;
    if (clean.slice(0, indent).includes('\t')) throw new Error('tab');
    rows.push({ indent, text: clean.trim() });
  });
  let at = 0;

  const block = (indent, depth) => {
    if (depth > MAX_DEPTH) throw new Error('depth');
    return rows[at].text === '-' || rows[at].text.startsWith('- ') ? list(indent, depth) : map(indent, depth);
  };

  const value = (rest, indent, depth) => {
    if (rest === '|' || rest === '>' || rest === '|-' || rest === '>-') {
      const lines = [];
      while (at < rows.length && rows[at].indent > indent) {
        lines.push(rows[at].text);
        at += 1;
      }
      return lines.join(rest.startsWith('|') ? '\n' : ' ');
    }
    if (rest === '') {
      const nested = at < rows.length && (rows[at].indent > indent || (rows[at].indent === indent && rows[at].text.startsWith('- ')));
      return nested ? block(rows[at].indent, depth + 1) : null;
    }
    return scalar(rest);
  };

  const map = (indent, depth) => {
    const out = {};
    while (at < rows.length && rows[at].indent === indent && !rows[at].text.startsWith('- ')) {
      const { text: line } = rows[at];
      const colon = colonAt(line);
      if (colon === -1) throw new Error('map');
      const key = String(scalar(line.slice(0, colon)));
      at += 1;
      out[key] = value(line.slice(colon + 1).trim(), indent, depth);
    }
    if (at < rows.length && rows[at].indent > indent) throw new Error('indent');
    return out;
  };

  const list = (indent, depth) => {
    const out = [];
    while (at < rows.length && rows[at].indent === indent && (rows[at].text === '-' || rows[at].text.startsWith('- '))) {
      const rest = rows[at].text.slice(1).trim();
      if (rest !== '' && colonAt(rest) !== -1 && !rest.startsWith('"') && !rest.startsWith("'")) {
        // "- key: value": the item is a map whose first line is this one
        rows[at] = { indent: indent + 2, text: rest };
        out.push(map(indent + 2, depth + 1));
      } else {
        at += 1;
        out.push(value(rest, indent, depth));
      }
    }
    return out;
  };

  if (rows.length === 0) return null;
  const result = block(rows[0].indent, 0);
  if (at < rows.length) throw new Error('rest');
  return result;
};

// ======================================== OpenAPI ========================================
const SCALARS = { integer: 'int', number: 'float', boolean: 'bool', string: 'string' };
const FORMATS = {
  'date-time': 'datetime',
  date: 'date',
  uuid: 'uuid',
  time: 'time',
  int64: 'bigint',
  double: 'double',
  float: 'float',
  binary: 'bytea',
  byte: 'bytea',
};

export const refName = (ref) => (typeof ref === 'string' ? ref.slice(ref.lastIndexOf('/') + 1) : '');
export const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const link = (model, from, to) => {
  if (!model.links.some((item) => item.from === from && item.to === to)) model.links.push({ from, to, card: '1:N' });
};

const propertyType = (schema) => {
  if (!isObject(schema)) return 'string';
  return FORMATS[schema.format] ?? SCALARS[schema.type] ?? 'string';
};

// The document (JSON or YAML text, or an object already read) to the code of an ERD: every schema with properties is an entity,
// a property with $ref is a foreign key column, an array of $ref is a relationship 1:N.
// The document as an object (JSON or YAML text, or an object already read): { doc } or { failure }, the result to return.
export const readOpenapi = (input, lang, warnings) => {
  let doc = input;
  if (typeof input === 'string') {
    if (input.length > MAX_INPUT) {
      warn(warnings, 'too-large', lang, { max: MAX_INPUT });
      return { failure: { ok: false, reason: 'too-large', warnings } };
    }
    try {
      doc = input.trimStart().startsWith('{') ? JSON.parse(input) : parseYaml(input);
    } catch {
      doc = undefined;
    }
  }
  if (!isObject(doc)) {
    warn(warnings, 'syntax', lang, { kind: 'OpenAPI' });
    return { failure: { ok: false, reason: 'syntax', warnings } };
  }
  return { doc };
};

export const openapiToErd = (input, lang = 'ru', title = 'OpenAPI') => {
  const warnings = [];
  const read = readOpenapi(input, lang, warnings);
  if (read.failure) return read.failure;
  const schemas = read.doc.components?.schemas ?? read.doc.definitions;
  if (!isObject(schemas)) {
    warn(warnings, 'syntax', lang, { kind: 'OpenAPI' });
    return { ok: false, reason: 'syntax', warnings };
  }
  const names = Object.keys(schemas);
  const used = new Set();
  const model = { tables: [], links: [] };
  const ids = new Map();
  let skipped = 0;
  names.slice(0, MAX_TABLES).forEach((name) => {
    const schema = schemas[name];
    if (isObject(schema) && isObject(schema.properties)) ids.set(name, uniqueId(name, used, warnings, lang));
    else skipped += 1;
  });
  if (names.length > MAX_TABLES) warn(warnings, 'cut-tables', lang, { max: MAX_TABLES });
  if (skipped > 0) warn(warnings, 'skipped-schemas', lang, { n: skipped });
  ids.forEach((id, name) => {
    const { properties, required } = schemas[name];
    const need = Array.isArray(required) ? required : [];
    const table = { id, name, columns: [] };
    Object.keys(properties)
      .slice(0, MAX_COLUMNS)
      .forEach((key) => {
        const property = properties[key];
        if (isObject(property) && (property.type === 'array' || isObject(property.items))) {
          const target = isObject(property.items) ? ids.get(refName(property.items.$ref)) : undefined;
          if (target) link(model, id, target);
          return;
        }
        const direct = isObject(property) ? ids.get(refName(property.$ref)) : undefined;
        if (direct) link(model, direct, id);
        const pk = key === 'id';
        table.columns.push({
          id: safe(key),
          type: direct ? 'int' : propertyType(property),
          pk,
          unique: false,
          notnull: need.includes(key),
          ref: direct ?? '',
        });
      });
    if (!table.columns.some((column) => column.pk)) warn(warnings, 'no-keys', lang, { table: id });
    model.tables.push(table);
  });
  return finish(model, title, warnings, lang);
};
