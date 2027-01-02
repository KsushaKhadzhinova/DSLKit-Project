import { parseDiagram } from '../notations/index.js';
import { pick } from './lang.js';

// Sequelize models and a Prisma schema from an ERD, strictly by the diagram: the tables, the columns with their types, the primary keys,
// the unique keys, NOT NULL, the foreign keys that the attributes declare (`-> Entity`) and the relationships 1:N and N:M.
// Only text is made; nothing is run. What the diagram does not say is reported as a note, not invented.
const NOTES = {
  'no-fk': {
    ru: 'связь {from} {card} {to} не имеет объявленного внешнего ключа, связь моделей не создана',
    en: 'relationship {from} {card} {to} has no declared foreign key, no association created',
  },
  'unknown-type': {
    ru: 'тип {type} столбца {column} неизвестен, использован {used}',
    en: 'type {type} of column {column} is unknown, {used} is used',
  },
  'ref-key': {
    ru: 'внешний ключ {column} ссылается на {ref} без единственного первичного ключа, связь не создана',
    en: 'foreign key {column} references {ref} without a single primary key, no relation created',
  },
  'many-to-many': {
    ru: 'связь {from} N:M с {to} требует единственных первичных ключей с обеих сторон, связь не создана',
    en: 'relationship {from} N:M with {to} needs a single primary key on both sides, no relation created',
  },
};
const note = (code, params, lang) => `// ${pick(NOTES[code], lang, params)}`;

// The base name of a type as written, and its arguments: `varchar(50)` is varchar and ['50'], `numeric(10, 2)` is numeric and ['10', '2'].
const parseType = (type) => {
  const text = String(type).trim().toLowerCase();
  const open = text.indexOf('(');
  const close = text.lastIndexOf(')');
  const hasArgs = open !== -1 && close > open;
  const base = (hasArgs ? text.slice(0, open) + text.slice(close + 1) : text).replace(/\[\]/g, '').split(' ').filter(Boolean).join(' ');
  const args = hasArgs
    ? text
        .slice(open + 1, close)
        .split(',')
        .map((item) => item.trim())
    : [];
  return { base, args };
};

// kind: the family of the type; every ORM maps the family to its own name.
const KIND = {
  int: 'int',
  integer: 'int',
  int2: 'int',
  int4: 'int',
  smallint: 'int',
  serial: 'int',
  smallserial: 'int',
  bigint: 'bigint',
  int8: 'bigint',
  bigserial: 'bigint',
  string: 'string',
  str: 'string',
  varchar: 'string',
  'character varying': 'string',
  char: 'string',
  character: 'string',
  bpchar: 'string',
  text: 'text',
  bool: 'bool',
  boolean: 'bool',
  float: 'float',
  float4: 'float',
  float8: 'float',
  real: 'float',
  double: 'float',
  'double precision': 'float',
  numeric: 'decimal',
  decimal: 'decimal',
  money: 'decimal',
  datetime: 'datetime',
  timestamp: 'datetime',
  timestamptz: 'datetime',
  'timestamp without time zone': 'datetime',
  'timestamp with time zone': 'datetime',
  date: 'date',
  time: 'time',
  timetz: 'time',
  uuid: 'uuid',
  json: 'json',
  jsonb: 'json',
  bytea: 'bytes',
  blob: 'bytes',
};

const SEQUELIZE = {
  int: 'INTEGER',
  bigint: 'BIGINT',
  text: 'TEXT',
  bool: 'BOOLEAN',
  float: 'DOUBLE',
  datetime: 'DATE',
  date: 'DATEONLY',
  time: 'TIME',
  uuid: 'UUID',
  json: 'JSON',
  bytes: 'BLOB',
};
const PRISMA = {
  int: 'Int',
  bigint: 'BigInt',
  string: 'String',
  text: 'String',
  bool: 'Boolean',
  float: 'Float',
  decimal: 'Decimal',
  datetime: 'DateTime',
  date: 'DateTime',
  time: 'DateTime',
  uuid: 'String',
  json: 'Json',
  bytes: 'Bytes',
};
const NATIVE = { string: 'VarChar', decimal: 'Decimal', date: 'Date', time: 'Time', uuid: 'Uuid' };

// The column type in Sequelize: `DataTypes.STRING(50)`, `DataTypes.DECIMAL(10, 2)`.
const sequelizeType = ({ base, args }) => {
  const kind = KIND[base];
  if (kind === 'string') return `DataTypes.STRING${args.length > 0 ? `(${args[0]})` : ''}`;
  if (kind === 'decimal') return `DataTypes.DECIMAL${args.length > 0 ? `(${args.join(', ')})` : ''}`;
  return `DataTypes.${SEQUELIZE[kind] ?? 'TEXT'}`;
};

// The column type in Prisma with the native type that keeps the length or the precision: `String @db.VarChar(50)`.
const prismaType = ({ base, args }) => {
  const kind = KIND[base];
  const native = NATIVE[kind];
  const withArgs = args.length > 0 && (kind === 'string' || kind === 'decimal');
  const suffix = native && (withArgs || kind === 'uuid' || kind === 'date' || kind === 'time') ? ` @db.${native}${withArgs ? `(${args.join(', ')})` : ''}` : '';
  return `${PRISMA[kind] ?? 'String'}${suffix}`;
};

// The name of the field that holds the related model: `customer_id` gives `customer`, `owner` gives `ownerRel` (never the column itself).
const relField = (column) => (column.endsWith('_id') && column.length > 3 ? column.slice(0, -3) : `${column}Rel`);
const lowerFirst = (name) => name.charAt(0).toLowerCase() + name.slice(1);
const single = (entity) => {
  const keys = entity.attrs.filter((attr) => attr.pk);
  return keys.length === 1 ? keys[0] : null;
};
const groupsOf = (entity) => {
  const groups = new Map();
  entity.attrs.forEach((attr) => attr.ak.forEach((name) => groups.set(name, [...(groups.get(name) ?? []), attr.name])));
  return [...groups.values()];
};

// An entity that points to the other by a declared foreign key covers the relationship between the two.
const covered = (model, relation) =>
  [
    [relation.from, relation.to],
    [relation.to, relation.from],
  ].some(([child, parent]) => model.entities.find((entity) => entity.id === child).attrs.some((attr) => attr.ref === parent));

const unknownTypes = (model, lang, notes, format) => {
  model.entities.forEach((entity) =>
    entity.attrs.forEach((attr) => {
      if (!Object.hasOwn(KIND, parseType(attr.type).base))
        notes.push(note('unknown-type', { type: attr.type, column: `${entity.id}.${attr.name}`, used: format === 'prisma' ? 'String' : 'TEXT' }, lang));
    }),
  );
};

// The foreign keys that can become a relation: the target has one primary key (otherwise a note).
const foreignKeys = (model, lang, notes) =>
  model.entities.flatMap((entity) =>
    entity.attrs
      .filter((attr) => attr.ref)
      .flatMap((attr) => {
        const target = model.entities.find((other) => other.id === attr.ref);
        const key = single(target);
        if (!key) {
          notes.push(note('ref-key', { column: `${entity.id}.${attr.name}`, ref: target.id }, lang));
          return [];
        }
        return [{ entity, attr, target, key }];
      }),
  );

// The pairs of N:M relationships whose both sides have one primary key; the others give a note.
const manyToMany = (model, lang, notes) =>
  model.relations
    .filter((relation) => relation.card === 'N:M')
    .flatMap((relation) => {
      const left = model.entities.find((entity) => entity.id === relation.from);
      const right = model.entities.find((entity) => entity.id === relation.to);
      if (single(left) && single(right)) return [{ left, right }];
      notes.push(note('many-to-many', { from: relation.from, to: relation.to }, lang));
      return [];
    });

const missingKeys = (model, lang, notes) =>
  model.relations.forEach((relation) => {
    if (relation.card !== 'N:M' && !covered(model, relation)) notes.push(note('no-fk', { from: relation.from, to: relation.to, card: relation.card }, lang));
  });

const finish = (parts, notes) => [...parts, ...notes].join('\n\n');

// Sequelize: one `sequelize.define` per entity, the associations after them. Returns { ok, code, notes }.
const sequelize = (model, lang) => {
  const notes = [];
  unknownTypes(model, lang, notes, 'sequelize');
  const models = model.entities.map((entity) => {
    const fields = entity.attrs.map((attr) => {
      const props = [`type: ${sequelizeType(parseType(attr.type))}`];
      if (attr.pk) props.push('primaryKey: true');
      props.push(`allowNull: ${!attr.pk && !attr.notnull}`);
      if (attr.unique && !attr.pk) props.push('unique: true');
      return `    ${attr.name}: { ${props.join(', ')} },`;
    });
    const unique = groupsOf(entity).map((names) => `{ unique: true, fields: [${names.map((name) => `'${name}'`).join(', ')}] }`);
    const options = [`tableName: '${entity.id}'`, 'timestamps: false', ...(unique.length > 0 ? [`indexes: [${unique.join(', ')}]`] : [])];
    return `  const ${entity.id} = sequelize.define(\n    '${entity.id}',\n    {\n${fields.join('\n')}\n    },\n    { ${options.join(', ')} },\n  );`;
  });
  const links = [];
  const fks = foreignKeys(model, lang, notes);
  fks.forEach(({ entity, attr, target, key }) => {
    const options = `foreignKey: '${attr.name}'`;
    // Two keys between the same pair of models need their own names, or the associations would share one.
    const shared = fks.filter((link) => link.entity === entity && link.target === target).length > 1;
    const as = (name) => (shared ? `, as: '${name}'` : '');
    links.push(`  ${entity.id}.belongsTo(${target.id}, { ${options}, targetKey: '${key.name}'${as(relField(attr.name))} });`);
    links.push(`  ${target.id}.hasMany(${entity.id}, { ${options}, sourceKey: '${key.name}'${as(`${lowerFirst(entity.id)}_by_${attr.name}`)} });`);
  });
  manyToMany(model, lang, notes).forEach(({ left, right }) => {
    const through = `${left.id}_${right.id}`;
    const column = (entity) => `${lowerFirst(entity.id)}_${single(entity).name}`;
    links.push(`  ${left.id}.belongsToMany(${right.id}, { through: '${through}', foreignKey: '${column(left)}', otherKey: '${column(right)}' });`);
    links.push(`  ${right.id}.belongsToMany(${left.id}, { through: '${through}', foreignKey: '${column(right)}', otherKey: '${column(left)}' });`);
  });
  missingKeys(model, lang, notes);
  const names = model.entities.map((entity) => entity.id).join(', ');
  const body = [...models, ...(links.length > 0 ? [`  // associations\n${links.join('\n')}`] : []), `  return { ${names} };`];
  const code = `import { DataTypes } from 'sequelize';\n\nexport default function defineModels(sequelize) {\n${body.join('\n\n')}\n}`;
  return { ok: true, code: finish([code], notes), notes };
};

// The field name for the side of a relation that is not a column: free among the names of the model.
const freeName = (wanted, taken) => {
  let name = wanted;
  while (taken.has(name)) name += '_';
  taken.add(name);
  return name;
};

// Prisma: one `model` per entity, the relation fields on both sides of every foreign key and every N:M.
const prisma = (model, lang) => {
  const notes = [];
  unknownTypes(model, lang, notes, 'prisma');
  const taken = new Map(model.entities.map((entity) => [entity.id, new Set(entity.attrs.map((attr) => attr.name))]));
  const extra = new Map(model.entities.map((entity) => [entity.id, []]));
  const links = foreignKeys(model, lang, notes);
  links.forEach(({ entity, attr, target, key }) => {
    const shared = links.filter((link) => link.entity === entity && link.target === target).length > 1;
    const label = shared || entity === target ? `"${entity.id}_${attr.name}", ` : '';
    const optional = !attr.notnull && !attr.pk;
    const field = freeName(relField(attr.name), taken.get(entity.id));
    const oneToOne = attr.unique || (attr.pk && single(entity) === attr);
    extra.get(entity.id).push(`  ${field} ${target.id}${optional ? '?' : ''} @relation(${label}fields: [${attr.name}], references: [${key.name}])`);
    const back = freeName(oneToOne ? lowerFirst(entity.id) : `${lowerFirst(entity.id)}s`, taken.get(target.id));
    extra.get(target.id).push(`  ${back} ${entity.id}${oneToOne ? '?' : '[]'}${label === '' ? '' : ` @relation("${entity.id}_${attr.name}")`}`);
  });
  manyToMany(model, lang, notes).forEach(({ left, right }) => {
    extra.get(left.id).push(`  ${freeName(`${lowerFirst(right.id)}s`, taken.get(left.id))} ${right.id}[]`);
    extra.get(right.id).push(`  ${freeName(`${lowerFirst(left.id)}s`, taken.get(right.id))} ${left.id}[]`);
  });
  missingKeys(model, lang, notes);
  const models = model.entities.map((entity) => {
    const keys = entity.attrs.filter((attr) => attr.pk);
    const columns = entity.attrs.map((attr) => {
      const optional = !attr.pk && !attr.notnull;
      const flags = `${keys.length === 1 && attr.pk ? ' @id' : ''}${attr.unique && !attr.pk ? ' @unique' : ''}`;
      const type = prismaType(parseType(attr.type));
      const [head, ...rest] = type.split(' ');
      return `  ${attr.name} ${head}${optional ? '?' : ''}${flags}${rest.length > 0 ? ` ${rest.join(' ')}` : ''}`;
    });
    const blocks = [
      ...(keys.length > 1 ? [`  @@id([${keys.map((attr) => attr.name).join(', ')}])`] : []),
      ...groupsOf(entity).map((names) => `  @@unique([${names.join(', ')}])`),
    ];
    return `model ${entity.id} {\n${[...columns, ...extra.get(entity.id), ...blocks].join('\n')}\n}`;
  });
  const header = 'generator client {\n  provider = "prisma-client-js"\n}\n\ndatasource db {\n  provider = "postgresql"\n  url      = env("DATABASE_URL")\n}';
  return { ok: true, code: finish([header, ...models], notes), notes };
};

const GENERATORS = { sequelize, prisma };
export const ORM_FORMATS = Object.keys(GENERATORS);

// Returns { ok, code, notes }; ok is false when the code is not an ERD or has errors (the code is then empty).
// format: 'sequelize' (JavaScript, ES module) or 'prisma' (schema.prisma).
export const erdToOrm = (code, format, lang = 'ru') => {
  const model = parseDiagram(code);
  if (!Object.hasOwn(GENERATORS, format) || model.notation !== 'erd' || model.problems.some((item) => item.severity === 'error'))
    return { ok: false, code: '', notes: [] };
  return GENERATORS[format](model, lang);
};
