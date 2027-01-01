import { parseDiagram } from '../notations/index.js';
import { pick } from './lang.js';

// DDL (PostgreSQL) from an ERD, strictly by the diagram: the tables, the columns with the types as written, the primary keys, the
// unique keys, NOT NULL and the foreign keys that the attributes declare (`fk` with `-> Entity`). Nothing is invented: a relationship
// without a declared foreign key or an N:M relationship is reported as a note, not turned into a column or a table.
const quote = (name) => `"${String(name).replace(/"/g, '""')}"`;

// Types the diagram is likely to use that PostgreSQL does not have; everything else passes as written.
const TYPES = { int: 'integer', string: 'text', str: 'text', bool: 'boolean', datetime: 'timestamp', float: 'double precision', double: 'double precision' };
const typeOf = (type) => TYPES[type.toLowerCase()] ?? type;

// SQLite has type affinities, not types: the PostgreSQL type is reduced to the affinity it gets there (the export dialect).
const AFFINITY = { int: 'INTEGER', text: 'TEXT', real: 'REAL', blob: 'BLOB', numeric: 'NUMERIC' };
const affinityOf = (type) => {
  const text = typeOf(type).toLowerCase();
  if (text.includes('int') || text.includes('serial') || text === 'boolean') return AFFINITY.int;
  if (/char|clob|text|uuid|json|xml|inet|cidr/.test(text)) return AFFINITY.text;
  if (/real|floa|doub/.test(text)) return AFFINITY.real;
  if (text.includes('bytea')) return AFFINITY.blob;
  return AFFINITY.numeric;
};

const NOTES = {
  'no-fk': {
    ru: 'связь {from} {card} {to} не имеет объявленного внешнего ключа, ограничение не создано',
    en: 'relationship {from} {card} {to} has no declared foreign key, no constraint created',
  },
  'many-to-many': {
    ru: 'связь {from} N:M требует таблицы связи {to}, она не создана, так как не нарисована',
    en: 'relationship {from} N:M with {to} needs a junction table, not created because it is not drawn',
  },
  'ref-key': {
    ru: 'внешний ключ {column} ссылается на {ref} без единственного первичного ключа, ограничение не создано',
    en: 'foreign key {column} references {ref} without a single primary key, no constraint created',
  },
};
const note = (code, params, lang) => `-- ${pick(NOTES[code], lang, params)}`;

// The base name of a type as written: `varchar(50)`, `numeric(10, 2)` and `integer[]` are the types varchar, numeric and integer.
const baseOf = (type) => {
  let text = typeOf(type).toLowerCase();
  const open = text.indexOf('(');
  const close = text.lastIndexOf(')');
  if (open !== -1 && close > open) text = text.slice(0, open) + text.slice(close + 1);
  while (text.endsWith('[]')) text = text.slice(0, -2);
  return text.split(' ').filter(Boolean).join(' ');
};

// The PostgreSQL types (and their usual aliases) that pass without a note.
const KNOWN = new Set(
  (
    'integer int int2 int4 int8 smallint bigint serial bigserial smallserial numeric decimal real double precision float4 float8 money boolean bool text varchar character char bpchar ' +
    'varying date time timetz timestamp timestamptz interval uuid json jsonb xml bytea inet cidr macaddr bit varbit tsvector tsquery point line lseg box path polygon circle oid'
  ).split(' '),
);
// Those that have two words in the base name.
[
  'double precision',
  'character varying',
  'bit varying',
  'timestamp without time zone',
  'timestamp with time zone',
  'time without time zone',
  'time with time zone',
].forEach((name) => KNOWN.add(name));

const distance = (a, b) => {
  const row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    let diagonal = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const above = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = above;
    }
  }
  return row[b.length];
};
// The known type nearest to an unknown one (two edits at most); text otherwise.
const suggestion = (base) => {
  const names = [...KNOWN];
  const near = Math.min(...names.map((name) => distance(base, name)));
  return near <= 2 ? names.find((name) => distance(base, name) === near) : 'text';
};

const NOTES_MORE = {
  'unknown-type': {
    ru: 'тип {type} столбца {column} неизвестен PostgreSQL, возможно имелся в виду {suggest}',
    en: 'type {type} of column {column} is unknown to PostgreSQL, did you mean {suggest}',
  },
  'type-mismatch': {
    ru: 'внешний ключ {column} имеет тип {type}, а ключ {ref} тип {refType}: типы несовместимы',
    en: 'foreign key {column} has type {type} but {ref} has type {refType}: the types are incompatible',
  },
  cycle: {
    ru: 'таблицы {tables} ссылаются друг на друга: внешние ключи добавлены в конце через ALTER TABLE',
    en: 'tables {tables} reference each other: the foreign keys are added at the end with ALTER TABLE',
  },
};
Object.assign(NOTES, NOTES_MORE);

// Integer types of different width, and char types of any length, convert to each other without loss of meaning; the rest must match.
const FAMILY = {
  int: 'int',
  int2: 'int',
  int4: 'int',
  int8: 'int',
  integer: 'int',
  smallint: 'int',
  bigint: 'int',
  serial: 'int',
  bigserial: 'int',
  smallserial: 'int',
};
const familyOf = (base) => FAMILY[base] ?? (['varchar', 'character varying', 'character', 'char', 'bpchar', 'text'].includes(base) ? 'text' : base);

// The table, its inline foreign keys, and the foreign keys left for ALTER TABLE (their target is not created yet).
const table = (entity, { model, lang, notes, created, sqlite }) => {
  const kind = (type) => (sqlite ? affinityOf(type) : typeOf(type));
  const keys = entity.attrs.filter((attr) => attr.pk);
  entity.attrs.forEach((attr) => {
    const base = baseOf(attr.type);
    if (!sqlite && !KNOWN.has(base))
      notes.push(note('unknown-type', { type: attr.type, column: `${entity.id}.${attr.name}`, suggest: suggestion(base) }, lang));
  });
  const body = entity.attrs.map((attr) => `  ${quote(attr.name)} ${kind(attr.type)}${attr.notnull || attr.pk ? ' NOT NULL' : ''}`);
  if (keys.length > 0) body.push(`  PRIMARY KEY (${keys.map((attr) => quote(attr.name)).join(', ')})`);
  entity.attrs.filter((attr) => attr.unique && !attr.pk).forEach((attr) => body.push(`  UNIQUE (${quote(attr.name)})`));
  const groups = new Map();
  entity.attrs.forEach((attr) => attr.ak.forEach((name) => groups.set(name, [...(groups.get(name) ?? []), attr.name])));
  groups.forEach((names) => body.push(`  UNIQUE (${names.map(quote).join(', ')})`));
  const later = [];
  entity.attrs
    .filter((attr) => attr.ref)
    .forEach((attr) => {
      const target = model.entities.find((other) => other.id === attr.ref);
      const targetKeys = target.attrs.filter((key) => key.pk);
      if (targetKeys.length !== 1) return notes.push(note('ref-key', { column: `${entity.id}.${attr.name}`, ref: target.id }, lang));
      if (familyOf(baseOf(attr.type)) !== familyOf(baseOf(targetKeys[0].type)))
        notes.push(
          note(
            'type-mismatch',
            { column: `${entity.id}.${attr.name}`, type: attr.type, ref: `${target.id}.${targetKeys[0].name}`, refType: targetKeys[0].type },
            lang,
          ),
        );
      const clause = `FOREIGN KEY (${quote(attr.name)}) REFERENCES ${quote(target.id)} (${quote(targetKeys[0].name)})`;
      // SQLite cannot add a constraint with ALTER TABLE, and it does not check the target at creation: the key stays inline.
      if (sqlite || target.id === entity.id || created.has(target.id)) body.push(`  ${clause}`);
      else later.push(`ALTER TABLE ${quote(entity.id)} ADD CONSTRAINT ${quote(`${entity.id}_${attr.name}_fkey`)} ${clause};`);
    });
  created.add(entity.id);
  // An index on every foreign key column that no key already leads with (PostgreSQL does not make it, and joins and deletes use it).
  const led = new Set([keys[0].name, ...entity.attrs.filter((attr) => attr.unique && !attr.pk).map((attr) => attr.name)]);
  [...groups.values()].forEach((names) => led.add(names[0]));
  const indexes = entity.attrs
    .filter((attr) => attr.ref && !led.has(attr.name))
    .map((attr) => `CREATE INDEX ${quote(`${entity.id}_${attr.name}_idx`)} ON ${quote(entity.id)} (${quote(attr.name)});`);
  return { sql: `CREATE TABLE ${quote(entity.id)} (\n${body.join(',\n')}\n);`, later, indexes };
};

// The entities in an order where every table comes after the tables its foreign keys point to (a self reference does not count).
// Entities in a cycle follow in the order of the diagram.
const ordered = (model) => {
  const needs = new Map(
    model.entities.map((entity) => [entity.id, new Set(entity.attrs.filter((attr) => attr.ref && attr.ref !== entity.id).map((attr) => attr.ref))]),
  );
  const left = [...model.entities];
  const result = [];
  while (left.length > 0) {
    const index = left.findIndex((entity) => [...needs.get(entity.id)].every((id) => result.some((done) => done.id === id)));
    result.push(...left.splice(index === -1 ? 0 : index, 1));
  }
  return result;
};

// An entity that points to the other by a foreign key (a declared `-> Entity`) covers the relationship between the two.
const covered = (model, relation) =>
  [
    [relation.from, relation.to],
    [relation.to, relation.from],
  ].some(([child, parent]) => model.entities.find((entity) => entity.id === child).attrs.some((attr) => attr.ref === parent));

// Returns { ok, ddl, notes }: ok is false when the code is not an ERD or has errors (the DDL is then empty).
// dialect: 'postgres' (the main one) or 'sqlite' (export only: affinities, foreign keys inline, PRAGMA foreign_keys).
export const erdToDdl = (code, lang = 'ru', dialect = 'postgres') => {
  const sqlite = dialect === 'sqlite';
  const model = parseDiagram(code);
  if (model.notation !== 'erd' || model.problems.some((item) => item.severity === 'error')) return { ok: false, ddl: '', notes: [] };
  const notes = [];
  const created = new Set();
  const built = ordered(model).map((entity) => table(entity, { model, lang, notes, created, sqlite }));
  const tables = built.map((item) => item.sql);
  const later = built.flatMap((item) => item.later);
  const indexes = built.flatMap((item) => item.indexes);
  if (later.length > 0) {
    const involved = [...new Set(built.filter((item) => item.later.length > 0).map((item) => item.sql.split('"')[1]))];
    notes.push(note('cycle', { tables: involved.join(', ') }, lang));
    tables.push(...later);
  }
  if (indexes.length > 0) tables.push(indexes.join('\n'));
  if (sqlite && tables.length > 0) tables.unshift('PRAGMA foreign_keys = ON;');
  model.relations.forEach((relation) => {
    if (relation.card === 'N:M') notes.push(note('many-to-many', { from: relation.from, to: relation.to }, lang));
    else if (!covered(model, relation)) notes.push(note('no-fk', { from: relation.from, to: relation.to, card: relation.card }, lang));
  });
  return { ok: true, ddl: [...tables, ...notes].join('\n\n'), notes };
};
