import { parseDiagram } from '../notations/index.js';
import { pick } from '../utils/lang.js';

// Code from the diagram, strictly by the diagram: ORM models from an ERD (Sequelize, Prisma) and skeletons from a UML class diagram
// (TypeScript, Java). Nothing is invented: what the diagram does not say (a foreign key, a key, a type) becomes a note, never a guess.
// The generated text is never run by DSLKit. Every function returns { ok, code, files, notes }; ok is false when the code is not
// a diagram of the needed notation or has errors (the code is then empty).
const NOTES = {
  'no-fk': {
    ru: 'связь {from} {card} {to} не имеет объявленного внешнего ключа, ассоциация не создана',
    en: 'relationship {from} {card} {to} has no declared foreign key, no association created',
  },
  'many-to-many': {
    ru: 'связь {from} N:M с {to} требует таблицы связи, она не создана, так как не нарисована',
    en: 'relationship {from} N:M with {to} needs a junction table, not created because it is not drawn',
  },
  'ref-key': {
    ru: 'внешний ключ {column} ссылается на {ref} без единственного первичного ключа, ассоциация не создана',
    en: 'foreign key {column} references {ref} without a single primary key, no association created',
  },
  'unknown-type': {
    ru: 'тип {type} столбца {column} не имеет соответствия, использован {fallback}',
    en: 'type {type} of column {column} has no counterpart, {fallback} is used',
  },
  'iface-attr': {
    ru: 'атрибут {name} интерфейса {id} пропущен: интерфейс хранит только операции',
    en: 'attribute {name} of interface {id} is skipped: an interface holds operations only',
  },
  'extra-parent': {
    ru: 'класс {id} наследует несколько классов, взят первый ({parent}), остальные пропущены',
    en: 'class {id} inherits several classes, the first one ({parent}) is taken, the rest are skipped',
  },
};
const note = (code, params, lang) => pick(NOTES[code], lang, params);

const fail = { ok: false, code: '', files: [], notes: [] };
const done = (files, notes) => ({ ok: true, code: files.map((file) => file.code).join('\n'), files, notes });

const lowerFirst = (text) => text.charAt(0).toLowerCase() + text.slice(1);
const identifier = (text) => text.replace(/[^\p{L}\p{N}_$]/gu, '_');

// A type as written: `varchar(50)`, `numeric(10, 2)`, `integer[]` -> { base: 'varchar', args: '50', array: false }.
const splitType = (type) => {
  let text = String(type).trim().toLowerCase();
  const array = text.endsWith('[]');
  if (array) text = text.slice(0, -2);
  const open = text.indexOf('(');
  const close = text.lastIndexOf(')');
  if (open === -1 || close < open) return { base: text.split(' ').filter(Boolean).join(' '), args: '', array };
  const base = (text.slice(0, open) + text.slice(close + 1)).split(' ').filter(Boolean).join(' ');
  return { base, args: text.slice(open + 1, close).replace(/\s+/g, ''), array };
};

const erdModel = (code) => {
  const model = parseDiagram(code);
  return model.notation === 'erd' && !model.problems.some((item) => item.severity === 'error') ? model : null;
};

const byId = (model, id) => model.entities.find((entity) => entity.id === id);
const keysOf = (entity) => entity.attrs.filter((attr) => attr.pk);
const groupsOf = (entity) => {
  const groups = new Map();
  entity.attrs.forEach((attr) => attr.ak.forEach((name) => groups.set(name, [...(groups.get(name) ?? []), attr.name])));
  return [...groups.values()];
};

// The foreign keys that can become associations: a declared `-> Entity` whose target has a single primary key.
const links = (model, notes, lang) =>
  model.entities.flatMap((entity) =>
    entity.attrs
      .filter((attr) => attr.ref)
      .flatMap((attr) => {
        const target = byId(model, attr.ref);
        const keys = keysOf(target);
        if (keys.length !== 1) {
          notes.push(note('ref-key', { column: `${entity.id}.${attr.name}`, ref: target.id }, lang));
          return [];
        }
        return [{ child: entity, attr, parent: target, key: keys[0] }];
      }),
  );

// An entity that points to the other by a foreign key covers the relationship between the two.
const covered = (model, relation) =>
  [
    [relation.from, relation.to],
    [relation.to, relation.from],
  ].some(([child, parent]) => byId(model, child).attrs.some((attr) => attr.ref === parent));

const relationNotes = (model, notes, lang) =>
  model.relations.forEach((relation) => {
    if (relation.card === 'N:M') notes.push(note('many-to-many', { from: relation.from, to: relation.to }, lang));
    else if (!covered(model, relation)) notes.push(note('no-fk', { from: relation.from, to: relation.to, card: relation.card }, lang));
  });

// ---------- Sequelize ----------
const SEQUELIZE = {
  int: 'INTEGER',
  integer: 'INTEGER',
  int4: 'INTEGER',
  serial: 'INTEGER',
  smallint: 'SMALLINT',
  int2: 'SMALLINT',
  bigint: 'BIGINT',
  int8: 'BIGINT',
  bigserial: 'BIGINT',
  string: 'TEXT',
  str: 'TEXT',
  text: 'TEXT',
  varchar: 'STRING',
  'character varying': 'STRING',
  char: 'CHAR',
  character: 'CHAR',
  bool: 'BOOLEAN',
  boolean: 'BOOLEAN',
  datetime: 'DATE',
  timestamp: 'DATE',
  timestamptz: 'DATE',
  date: 'DATEONLY',
  time: 'TIME',
  float: 'DOUBLE',
  double: 'DOUBLE',
  'double precision': 'DOUBLE',
  real: 'FLOAT',
  decimal: 'DECIMAL',
  numeric: 'DECIMAL',
  uuid: 'UUID',
  json: 'JSON',
  jsonb: 'JSONB',
  bytea: 'BLOB',
};
const WITH_ARGS = new Set(['STRING', 'CHAR', 'DECIMAL']);

const sequelizeType = (attr, column, notes, lang) => {
  const { base, args, array } = splitType(attr.type);
  let name = SEQUELIZE[base];
  if (!name) {
    notes.push(note('unknown-type', { type: attr.type, column, fallback: 'TEXT' }, lang));
    name = 'TEXT';
  }
  const one = WITH_ARGS.has(name) && args ? `DataTypes.${name}(${args.replace(/,/g, ', ')})` : `DataTypes.${name}`;
  return array ? `DataTypes.ARRAY(${one})` : one;
};

export const erdToSequelize = (code, lang = 'ru') => {
  const model = erdModel(code);
  if (!model) return fail;
  const notes = [];
  const lines = [
    "import { DataTypes } from 'sequelize';",
    '',
    '// Models by the diagram; pass an initialized Sequelize instance.',
    'export const initModels = (sequelize) => {',
  ];
  const names = new Map(model.entities.map((entity) => [entity.id, identifier(entity.id)]));
  model.entities.forEach((entity) => {
    const unique = new Set(entity.attrs.filter((attr) => attr.unique && !attr.pk).map((attr) => attr.name));
    lines.push(`  const ${names.get(entity.id)} = sequelize.define(`, `    '${entity.id}',`, '    {');
    entity.attrs.forEach((attr) => {
      const parts = [`type: ${sequelizeType(attr, `${entity.id}.${attr.name}`, notes, lang)}`];
      if (attr.pk) parts.push('primaryKey: true');
      if (attr.notnull || attr.pk) parts.push('allowNull: false');
      if (unique.has(attr.name)) parts.push('unique: true');
      lines.push(`      ${attr.name}: { ${parts.join(', ')} },`);
    });
    const indexes = groupsOf(entity).map((group) => `{ unique: true, fields: [${group.map((name) => `'${name}'`).join(', ')}] }`);
    lines.push('    },', `    { tableName: '${entity.id}', timestamps: false${indexes.length > 0 ? `, indexes: [${indexes.join(', ')}]` : ''} },`, '  );');
  });
  const associations = links(model, notes, lang);
  if (associations.length > 0) lines.push('');
  associations.forEach(({ child, attr, parent, key }) => {
    const options = `foreignKey: '${attr.name}', targetKey: '${key.name}'`;
    lines.push(`  ${names.get(child.id)}.belongsTo(${names.get(parent.id)}, { ${options} });`);
    lines.push(`  ${names.get(parent.id)}.hasMany(${names.get(child.id)}, { foreignKey: '${attr.name}', sourceKey: '${key.name}' });`);
  });
  relationNotes(model, notes, lang);
  lines.push('', `  return { ${model.entities.map((entity) => names.get(entity.id)).join(', ')} };`, '};');
  notes.forEach((text) => lines.push(`// ${text}`));
  return done([{ name: 'models.js', code: `${lines.join('\n')}\n` }], notes);
};

// ---------- Prisma ----------
const PRISMA = {
  int: ['Int'],
  integer: ['Int'],
  int4: ['Int'],
  serial: ['Int'],
  smallint: ['Int', '@db.SmallInt'],
  int2: ['Int', '@db.SmallInt'],
  bigint: ['BigInt'],
  int8: ['BigInt'],
  bigserial: ['BigInt'],
  string: ['String'],
  str: ['String'],
  text: ['String'],
  varchar: ['String', '@db.VarChar'],
  'character varying': ['String', '@db.VarChar'],
  char: ['String', '@db.Char'],
  character: ['String', '@db.Char'],
  bool: ['Boolean'],
  boolean: ['Boolean'],
  datetime: ['DateTime'],
  timestamp: ['DateTime'],
  timestamptz: ['DateTime', '@db.Timestamptz'],
  date: ['DateTime', '@db.Date'],
  time: ['DateTime', '@db.Time'],
  float: ['Float'],
  double: ['Float'],
  'double precision': ['Float'],
  real: ['Float', '@db.Real'],
  decimal: ['Decimal', '@db.Decimal'],
  numeric: ['Decimal', '@db.Decimal'],
  uuid: ['String', '@db.Uuid'],
  json: ['Json'],
  jsonb: ['Json', '@db.JsonB'],
  bytea: ['Bytes'],
};
const WITH_NATIVE_ARGS = new Set(['@db.VarChar', '@db.Char', '@db.Decimal']);

// The Prisma type and its attributes; an array cannot be optional in Prisma.
const prismaType = (attr, column, notes, lang) => {
  const { base, args, array } = splitType(attr.type);
  let entry = PRISMA[base];
  if (!entry) {
    notes.push(note('unknown-type', { type: attr.type, column, fallback: 'String' }, lang));
    entry = ['String'];
  }
  const [name, native] = entry;
  const suffix = native ? ` ${native}${WITH_NATIVE_ARGS.has(native) && args ? `(${args.replace(/,/g, ', ')})` : ''}` : '';
  const optional = !(attr.pk || attr.notnull) && !array;
  return `${name}${array ? '[]' : ''}${optional ? '?' : ''}${suffix}`;
};

// A field name that does not clash with the others of the entity.
const freshName = (taken, wanted, extra) => {
  const name = taken.has(wanted) ? `${wanted}_${extra}` : wanted;
  taken.add(name);
  return name;
};

export const erdToPrisma = (code, lang = 'ru') => {
  const model = erdModel(code);
  if (!model) return fail;
  const notes = [];
  const associations = links(model, notes, lang);
  const taken = new Map(model.entities.map((entity) => [entity.id, new Set(entity.attrs.map((attr) => attr.name))]));
  const extra = new Map(model.entities.map((entity) => [entity.id, []]));
  associations.forEach(({ child, attr, parent, key }) => {
    const relation = `${child.id}_${attr.name}`;
    const own = freshName(taken.get(child.id), lowerFirst(identifier(parent.id)), attr.name);
    const optional = attr.notnull || attr.pk ? '' : '?';
    extra.get(child.id).push(`  ${own} ${identifier(parent.id)}${optional} @relation("${relation}", fields: [${attr.name}], references: [${key.name}])`);
    const back = freshName(taken.get(parent.id), `${lowerFirst(identifier(child.id))}s`, attr.name);
    extra.get(parent.id).push(`  ${back} ${identifier(child.id)}[] @relation("${relation}")`);
  });
  const lines = [
    'generator client {',
    '  provider = "prisma-client-js"',
    '}',
    '',
    'datasource db {',
    '  provider = "postgresql"',
    '  url      = env("DATABASE_URL")',
    '}',
  ];
  model.entities.forEach((entity) => {
    const keys = keysOf(entity);
    const unique = new Set(entity.attrs.filter((attr) => attr.unique && !attr.pk).map((attr) => attr.name));
    const groups = groupsOf(entity);
    lines.push('', `model ${identifier(entity.id)} {`);
    entity.attrs.forEach((attr) => {
      const flags = [keys.length === 1 && attr.pk ? ' @id' : '', unique.has(attr.name) ? ' @unique' : ''].join('');
      lines.push(`  ${attr.name} ${prismaType(attr, `${entity.id}.${attr.name}`, notes, lang)}${flags}`);
    });
    lines.push(...extra.get(entity.id));
    if (keys.length > 1) lines.push(`  @@id([${keys.map((attr) => attr.name).join(', ')}])`);
    groups.forEach((group) => lines.push(`  @@unique([${group.join(', ')}])`));
    lines.push('}');
  });
  relationNotes(model, notes, lang);
  notes.forEach((text) => lines.push(`// ${text}`));
  return done([{ name: 'schema.prisma', code: `${lines.join('\n')}\n` }], notes);
};

// ---------- UML class diagram: skeletons ----------
const classModel = (code) => {
  const model = parseDiagram(code);
  return model.notation === 'uml-class' && !model.problems.some((item) => item.severity === 'error') ? model : null;
};

const LANGUAGES = {
  ts: {
    types: {
      int: 'number',
      integer: 'number',
      long: 'number',
      short: 'number',
      float: 'number',
      double: 'number',
      decimal: 'number',
      number: 'number',
      string: 'string',
      char: 'string',
      bool: 'boolean',
      boolean: 'boolean',
      void: 'void',
      date: 'Date',
      datetime: 'Date',
      timestamp: 'Date',
    },
    list: (type) => `${type}[]`,
  },
  java: {
    types: {
      int: 'int',
      integer: 'int',
      long: 'long',
      short: 'short',
      float: 'float',
      double: 'double',
      decimal: 'BigDecimal',
      number: 'double',
      string: 'String',
      char: 'char',
      bool: 'boolean',
      boolean: 'boolean',
      void: 'void',
      date: 'LocalDate',
      datetime: 'LocalDateTime',
      timestamp: 'LocalDateTime',
    },
    list: (type) => `List<${BOXED[type] ?? type}>`,
  },
};
const BOXED = { int: 'Integer', long: 'Long', short: 'Short', float: 'Float', double: 'Double', boolean: 'Boolean', char: 'Character' };

const typeIn = (target, type) => LANGUAGES[target].types[type.trim().toLowerCase()] ?? type.trim();

// Multiplicity as a list: the upper bound is more than one (a number above 1, `*` or a name).
const isMany = (mult) =>
  mult
    .split(',')
    .map((part) => part.trim().split('..').pop())
    .some((upper) => upper === '*' || !/^[01]$/.test(upper));
const isOptional = (mult) => mult.split(',').some((part) => part.trim().split('..')[0] === '0');

const fieldType = (target, type, mult) => {
  const base = typeIn(target, type);
  return mult !== '' && isMany(mult) ? LANGUAGES[target].list(base) : base;
};

// The parameters as written (`x: int` or `int x`, split by commas outside of angle brackets) as { name, type }.
const paramsOf = (text) => {
  const parts = [];
  let depth = 0;
  let start = 0;
  [...text].forEach((char, index) => {
    if (char === '<') depth += 1;
    if (char === '>') depth -= 1;
    if (char === ',' && depth === 0) {
      parts.push(text.slice(start, index));
      start = index + 1;
    }
  });
  parts.push(text.slice(start));
  return parts
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const colon = part.indexOf(':');
      if (colon !== -1) return { name: part.slice(0, colon).trim(), type: part.slice(colon + 1).trim() };
      const space = part.lastIndexOf(' ');
      return space === -1 ? { name: part, type: '' } : { name: part.slice(space + 1), type: part.slice(0, space).trim() };
    });
};

const VISIBILITY = {
  ts: { '+': '', '-': 'private ', '#': 'protected ', '~': '' },
  java: { '+': 'public ', '-': 'private ', '#': 'protected ', '~': '' },
};

// The relations of a class: its parents (extends), its interfaces (implements) and the fields that the associations bring.
const shape = (model, notes, lang) => {
  const kind = (id) => model.classes.find((cls) => cls.id === id).stereotype;
  const info = new Map(model.classes.map((cls) => [cls.id, { parents: [], interfaces: [], fields: [] }]));
  model.relations.forEach((relation) => {
    const from = info.get(relation.from);
    if (relation.kind === 'inheritance' && (kind(relation.from) === 'interface' || kind(relation.to) !== 'interface')) from.parents.push(relation.to);
    else if (relation.kind === 'inheritance' || relation.kind === 'realization') from.interfaces.push(relation.to);
    else if (relation.kind !== 'dependency') {
      from.fields.push({
        name: identifier(relation.toRole.replace(/^[+\-#~]\s*/, '') || lowerFirst(relation.to)),
        type: relation.to,
        mult: relation.toMult,
        vis: relation.toRole.match(/^[-#~]/)?.[0] ?? '-',
      });
    }
  });
  model.classes.forEach((cls) => {
    const { parents } = info.get(cls.id);
    if (cls.stereotype !== 'interface' && parents.length > 1) {
      notes.push(note('extra-parent', { id: cls.id, parent: parents[0] }, lang));
      parents.length = 1;
    }
  });
  return info;
};

// The classes with every parent before its children (a TypeScript class extends a value, so the order matters); a cycle keeps the order of the diagram.
const parentsFirst = (model, info) => {
  const result = [];
  const left = [...model.classes];
  while (left.length > 0) {
    const ready = left.findIndex((cls) => info.get(cls.id).parents.every((id) => result.some((done) => done.id === id)));
    result.push(...left.splice(Math.max(ready, 0), 1));
  }
  return result;
};

const methodLine = (target, cls, member) => {
  const isInterface = cls.stereotype === 'interface';
  const isConstructor = !isInterface && member.name === cls.id && member.type === '';
  const returns = member.type === '' ? 'void' : fieldType(target, member.type, member.mult);
  const list = paramsOf(member.params)
    .map((param) =>
      target === 'ts'
        ? `${param.name}: ${param.type === '' ? 'unknown' : typeIn(target, param.type)}`
        : `${param.type === '' ? 'Object' : fieldType(target, param.type, '')} ${param.name}`,
    )
    .join(', ');
  const flags = `${VISIBILITY[target][member.vis]}${member.isStatic ? 'static ' : ''}`;
  const stub =
    returns === 'void' || isConstructor
      ? '// TODO: implement'
      : `throw new ${target === 'ts' ? "Error('Not implemented')" : 'UnsupportedOperationException("Not implemented")'};`;
  const body = `{\n    ${stub}\n  }`;
  if (isInterface) return target === 'ts' ? `  ${member.name}(${list}): ${returns};` : `  ${returns} ${member.name}(${list});`;
  if (isConstructor) return `  ${target === 'ts' ? 'constructor' : `${VISIBILITY.java[member.vis]}${member.name}`}(${list}) ${body}`;
  if (member.isAbstract)
    return target === 'ts' ? `  ${flags}abstract ${member.name}(${list}): ${returns};` : `  ${flags}abstract ${returns} ${member.name}(${list});`;
  return target === 'ts' ? `  ${flags}${member.name}(${list}): ${returns} ${body}` : `  ${flags}${returns} ${member.name}(${list}) ${body}`;
};

const memberLines = (target, cls, info, notes, lang) => {
  const isInterface = cls.stereotype === 'interface';
  const lines = [];
  const names = new Set(cls.members.map((member) => member.name));
  const attrs = cls.members.filter((member) => !member.method);
  attrs.forEach((member) => {
    if (isInterface) return notes.push(note('iface-attr', { id: cls.id, name: member.name }, lang));
    const type = member.type === '' ? (target === 'ts' ? 'unknown' : 'Object') : fieldType(target, member.type, member.mult);
    const optional = target === 'ts' && member.mult !== '' && !isMany(member.mult) && isOptional(member.mult) ? ' | undefined' : '';
    const flags = `${VISIBILITY[target][member.vis]}${member.isStatic ? 'static ' : ''}${member.derived ? (target === 'ts' ? 'readonly ' : 'final ') : ''}`;
    const value = member.def === '' ? '' : ` = ${member.def}`;
    lines.push(target === 'ts' ? `  ${flags}${member.name}: ${type}${optional}${value};` : `  ${flags}${type} ${member.name}${value};`);
  });
  info
    .get(cls.id)
    .fields.filter((field) => !names.has(field.name))
    .forEach((field) => {
      const type = fieldType(target, field.type, field.mult);
      const flags = VISIBILITY[target][field.vis];
      lines.push(target === 'ts' ? `  ${flags}${field.name}: ${type};` : `  ${flags}${type} ${field.name};`);
    });
  cls.members.filter((member) => member.method).forEach((member) => lines.push(methodLine(target, cls, member)));
  return lines;
};

const header = (target, cls, info) => {
  const { parents, interfaces } = info.get(cls.id);
  const isInterface = cls.stereotype === 'interface';
  const abstractive = cls.stereotype === 'abstract class' ? 'abstract ' : '';
  if (isInterface) return `${target === 'ts' ? 'export ' : 'public '}interface ${cls.id}${parents.length > 0 ? ` extends ${parents.join(', ')}` : ''}`;
  const extend = parents.length > 0 ? ` extends ${parents[0]}` : '';
  const implement = interfaces.length > 0 ? ` implements ${interfaces.join(', ')}` : '';
  return `${target === 'ts' ? 'export ' : 'public '}${abstractive}class ${cls.id}${extend}${implement}`;
};

const classCode = (target, cls, info, notes, lang) => {
  const body = memberLines(target, cls, info, notes, lang);
  const doc = cls.tag ? [`/** <<${cls.tag}>> */`] : [];
  return [...doc, `${header(target, cls, info)} {`, ...body, '}'].join('\n');
};

export const classToTypeScript = (code, lang = 'ru') => {
  const model = classModel(code);
  if (!model) return fail;
  const notes = [];
  const info = shape(model, notes, lang);
  const blocks = parentsFirst(model, info).map((cls) => classCode('ts', cls, info, notes, lang));
  notes.forEach((text) => blocks.push(`// ${text}`));
  return done([{ name: 'model.ts', code: `${blocks.join('\n\n')}\n` }], notes);
};

const JAVA_IMPORTS = [
  ['BigDecimal', 'java.math.BigDecimal'],
  ['LocalDate', 'java.time.LocalDate'],
  ['LocalDateTime', 'java.time.LocalDateTime'],
  ['List', 'java.util.List'],
];

export const classToJava = (code, lang = 'ru') => {
  const model = classModel(code);
  if (!model) return fail;
  const notes = [];
  const info = shape(model, notes, lang);
  const files = model.classes.map((cls) => {
    const text = classCode('java', cls, info, notes, lang);
    const imports = JAVA_IMPORTS.filter(([name]) => new RegExp(`\\b${name}\\b`).test(text)).map(([, path]) => `import ${path};`);
    return { name: `${cls.id}.java`, code: `${imports.length > 0 ? `${imports.join('\n')}\n\n` : ''}${text}\n` };
  });
  if (notes.length > 0) files.push({ name: 'NOTES.txt', code: `${notes.join('\n')}\n` });
  return { ok: true, code: files.map((file) => `// ---- ${file.name} ----\n${file.code}`).join('\n'), files, notes };
};
