import { parseDiagram } from '../notations/index.js';
import { pick } from './lang.js';

// DDL (PostgreSQL) from an ERD, strictly by the diagram: the tables, the columns with the types as written, the primary keys, the
// unique keys, NOT NULL and the foreign keys that the attributes declare (`fk` with `-> Entity`). Nothing is invented: a relationship
// without a declared foreign key or an N:M relationship is reported as a note, not turned into a column or a table.
const quote = (name) => `"${String(name).replace(/"/g, '""')}"`;

// Types the diagram is likely to use that PostgreSQL does not have; everything else passes as written.
const TYPES = { int: 'integer', string: 'text', str: 'text', bool: 'boolean', datetime: 'timestamp', float: 'double precision', double: 'double precision' };
const typeOf = (type) => TYPES[type.toLowerCase()] ?? type;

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

const table = (entity, model, lang, notes) => {
  const keys = entity.attrs.filter((attr) => attr.pk);
  const body = entity.attrs.map((attr) => `  ${quote(attr.name)} ${typeOf(attr.type)}${attr.notnull || attr.pk ? ' NOT NULL' : ''}`);
  if (keys.length > 0) body.push(`  PRIMARY KEY (${keys.map((attr) => quote(attr.name)).join(', ')})`);
  entity.attrs.filter((attr) => attr.unique && !attr.pk).forEach((attr) => body.push(`  UNIQUE (${quote(attr.name)})`));
  const groups = new Map();
  entity.attrs.forEach((attr) => attr.ak.forEach((name) => groups.set(name, [...(groups.get(name) ?? []), attr.name])));
  groups.forEach((names) => body.push(`  UNIQUE (${names.map(quote).join(', ')})`));
  entity.attrs
    .filter((attr) => attr.ref)
    .forEach((attr) => {
      const target = model.entities.find((other) => other.id === attr.ref);
      const targetKeys = target.attrs.filter((key) => key.pk);
      if (targetKeys.length === 1) body.push(`  FOREIGN KEY (${quote(attr.name)}) REFERENCES ${quote(target.id)} (${quote(targetKeys[0].name)})`);
      else notes.push(note('ref-key', { column: `${entity.id}.${attr.name}`, ref: target.id }, lang));
    });
  return `CREATE TABLE ${quote(entity.id)} (\n${body.join(',\n')}\n);`;
};

// An entity that points to the other by a foreign key (a declared `-> Entity`) covers the relationship between the two.
const covered = (model, relation) =>
  [
    [relation.from, relation.to],
    [relation.to, relation.from],
  ].some(([child, parent]) => model.entities.find((entity) => entity.id === child).attrs.some((attr) => attr.ref === parent));

// Returns { ok, ddl, notes }: ok is false when the code is not an ERD or has errors (the DDL is then empty).
export const erdToDdl = (code, lang = 'ru') => {
  const model = parseDiagram(code);
  if (model.notation !== 'erd' || model.problems.some((item) => item.severity === 'error')) return { ok: false, ddl: '', notes: [] };
  const notes = [];
  const tables = model.entities.map((entity) => table(entity, model, lang, notes));
  model.relations.forEach((relation) => {
    if (relation.card === 'N:M') notes.push(note('many-to-many', { from: relation.from, to: relation.to }, lang));
    else if (!covered(model, relation)) notes.push(note('no-fk', { from: relation.from, to: relation.to, card: relation.card }, lang));
  });
  return { ok: true, ddl: [...tables, ...notes].join('\n\n'), notes };
};
