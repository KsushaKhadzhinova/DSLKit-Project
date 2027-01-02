import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TEMPLATES } from '../../site/js/notations/index.js';
import { ORM_FORMATS, exportText } from '../../site/js/export/text-formats.js';
import { erdToOrm } from '../../site/js/utils/erd-orm.js';

const NL = String.fromCharCode(10);
const erd = (...lines) => ['diagram erd "T"', ...lines].join(NL);

test('a code that is not an ERD, has errors or an unknown format gives nothing', () => {
  assert.deepEqual(erdToOrm('diagram dag "T"', 'prisma'), { ok: false, code: '', notes: [] });
  assert.equal(erdToOrm(erd('entity A {', '  id int pk', '  x -> Nowhere', '}'), 'prisma').ok, false);
  assert.equal(erdToOrm(erd('entity A {', '  id int pk', '}'), 'typeorm').ok, false);
});

test('types: lengths, precision, families and the unknown ones', () => {
  const code = erd(
    'entity A {',
    '  id uuid pk',
    '  a varchar(10)',
    '  b varchar',
    '  c numeric(8,3)',
    '  d numeric',
    '  e datetime',
    '  f date',
    '  g time',
    '  h jsonb',
    '  i bytea',
    '  j float',
    '  k text',
    '  l weird',
    '  m bigint',
    '  n bool',
    '}',
  );
  const prisma = erdToOrm(code, 'prisma', 'en');
  assert.match(prisma.code, /id String @id @db.Uuid/);
  assert.match(prisma.code, /a String\? @db.VarChar\(10\)/);
  assert.match(prisma.code, /b String\?/);
  assert.match(prisma.code, /c Decimal\? @db.Decimal\(8, 3\)/);
  assert.match(prisma.code, /d Decimal\?/);
  assert.match(prisma.code, /e DateTime\?/);
  assert.match(prisma.code, /f DateTime\? @db.Date/);
  assert.match(prisma.code, /g DateTime\? @db.Time/);
  assert.match(prisma.code, /h Json\?/);
  assert.match(prisma.code, /i Bytes\?/);
  assert.match(prisma.code, /j Float\?/);
  assert.match(prisma.code, /k String\?/);
  assert.match(prisma.code, /l String\?/);
  assert.match(prisma.code, /m BigInt\?/);
  assert.match(prisma.code, /n Boolean\?/);
  assert.equal(prisma.notes.length, 1);
  assert.match(prisma.notes[0], /type weird of column A.l is unknown, String is used/);
  const seq = erdToOrm(code, 'sequelize', 'ru');
  assert.match(seq.code, /id: \{ type: DataTypes.UUID/);
  assert.match(seq.code, /a: \{ type: DataTypes.STRING\(10\)/);
  assert.match(seq.code, /b: \{ type: DataTypes.STRING,/);
  assert.match(seq.code, /c: \{ type: DataTypes.DECIMAL\(8, 3\)/);
  assert.match(seq.code, /d: \{ type: DataTypes.DECIMAL,/);
  assert.match(seq.code, /e: \{ type: DataTypes.DATE,/);
  assert.match(seq.code, /f: \{ type: DataTypes.DATEONLY/);
  assert.match(seq.code, /l: \{ type: DataTypes.TEXT/);
  assert.match(seq.notes[0], /тип weird столбца A.l неизвестен, использован TEXT/);
});

test('a foreign key to a composite key gives a note in both ORMs', () => {
  const code = erd('entity A {', '  x int pk', '  y int pk', '}', 'entity B {', '  id int pk', '  a int -> A', '}');
  for (const format of ['sequelize', 'prisma']) {
    const { code: text, notes } = erdToOrm(code, format, 'ru');
    assert.equal(notes.length, 1);
    assert.match(notes[0], /B.a ссылается на A/);
    assert.doesNotMatch(text, /belongsTo|@relation/);
  }
});

test('two keys to one model and a self reference get their own names', () => {
  const code = erd(
    'entity U {',
    '  id int pk',
    '  boss int -> U',
    '  mentor_id int notnull -> U',
    '}',
    'entity M {',
    '  id int pk',
    '  from_id int -> U',
    '  to_id int -> U',
    '}',
  );
  const prisma = erdToOrm(code, 'prisma', 'en').code;
  assert.match(prisma, /bossRel U\? @relation\("U_boss", fields: \[boss\], references: \[id\]\)/);
  assert.match(prisma, /mentor U @relation\("U_mentor_id", fields: \[mentor_id\]/);
  assert.match(prisma, /from U\? @relation\("M_from_id", fields: \[from_id\]/);
  assert.match(prisma, /us U\[\] @relation\("U_boss"\)/);
  const seq = erdToOrm(code, 'sequelize', 'en').code;
  assert.match(seq, /M.belongsTo\(U, \{ foreignKey: 'from_id', targetKey: 'id', as: 'from' \}\)/);
  assert.match(seq, /U.hasMany\(M, \{ foreignKey: 'to_id', sourceKey: 'id', as: 'm_by_to_id' \}\)/);
  assert.match(seq, /U.belongsTo\(U, \{ foreignKey: 'boss', targetKey: 'id', as: 'bossRel' \}\)/);
});

test('a unique key gives a one to one relation; a relation name free of the column names', () => {
  const code = erd(
    'entity A {',
    '  id int pk unique',
    '  bs int',
    '}',
    'entity B {',
    '  id int pk',
    '  a_id int unique -> A',
    '}',
    'entity C {',
    '  a int pk -> A',
    '}',
  );
  const text = erdToOrm(code, 'prisma', 'en').code;
  assert.match(text, /a_id Int\? @unique/);
  assert.match(text, /b B\?/);
  assert.match(text, /c C\?/);
});

test('N:M between single keys makes both sides; N:M with a composite key gives a note', () => {
  const ok = erd('entity P {', '  id int pk', '}', 'entity T {', '  id int pk', '  ps int', '}', 'relationship P N:M T');
  const prisma = erdToOrm(ok, 'prisma', 'en');
  assert.match(prisma.code, /ts T\[\]/);
  assert.match(prisma.code, /ps_ P\[\]/);
  assert.equal(prisma.notes.length, 0);
  const seq = erdToOrm(ok, 'sequelize', 'en').code;
  assert.match(seq, /P.belongsToMany\(T, \{ through: 'P_T', foreignKey: 'p_id', otherKey: 't_id' \}\)/);
  assert.match(seq, /T.belongsToMany\(P, \{ through: 'P_T', foreignKey: 't_id', otherKey: 'p_id' \}\)/);
  const bad = erd('entity P {', '  a int pk', '  b int pk', '}', 'entity T {', '  id int pk', '}', 'relationship P N:M T');
  assert.match(erdToOrm(bad, 'prisma', 'en').notes[0], /N:M with T needs a single primary key/);
});

test('a relationship without a declared key is a note; a declared one is not', () => {
  const code = erd(
    'entity A {',
    '  id int pk',
    '}',
    'entity B {',
    '  id int pk',
    '  a_id int -> A',
    '}',
    'entity C {',
    '  id int pk',
    '}',
    'relationship A 1:N B',
    'relationship A 1:N C',
  );
  const { notes } = erdToOrm(code, 'sequelize', 'en');
  assert.equal(notes.length, 1);
  assert.match(notes[0], /A 1:N C has no declared foreign key/);
  assert.match(erdToOrm(code, 'prisma', 'ru').notes[0], /связь A 1:N C/);
});

test('exportText: the ORM files exist for an ERD only and carry their extension', () => {
  const code = erd('entity A {', '  id int pk', '}');
  assert.deepEqual(Object.keys(ORM_FORMATS), ['sequelize', 'prisma']);
  const seq = exportText(code, 'sequelize', 'en');
  assert.equal(seq.ok, true);
  assert.equal(seq.extension, 'js');
  assert.ok(seq.text.endsWith(`}${NL}`));
  assert.equal(exportText(code, 'prisma').extension, 'prisma');
  assert.deepEqual(exportText(TEMPLATES.gost, 'prisma'), { ok: false, reason: 'notation', notation: 'gost' });
  assert.equal(exportText('', 'prisma').reason, 'empty');
  const broken = erd('entity A {', '  id int pk', '  x -> Nowhere', '}');
  assert.deepEqual(exportText(broken, 'sequelize'), { ok: false, reason: 'errors', notation: 'erd' });
});
