import assert from 'node:assert/strict';
import { test } from 'node:test';
import { erdToDdl } from '../../site/js/utils/erd-ddl.js';

const NL = String.fromCharCode(10);
const src = (...lines) => lines.join(NL);

const SHOP = src(
  'diagram erd "Shop"',
  'entity User {',
  '  id int pk',
  '  email string unique notnull',
  '  name string ak1',
  '  city string ak1',
  '}',
  'entity Order {',
  '  id int pk',
  '  user_id int -> User',
  '}',
  'relationship User 1:N Order',
);

test('makes tables, keys, unique keys, NOT NULL and foreign keys strictly by the diagram', () => {
  const { ok, ddl, notes } = erdToDdl(SHOP, 'en');
  assert.equal(ok, true);
  assert.deepEqual(notes, []);
  assert.match(ddl, /CREATE TABLE "User" \(/);
  assert.match(ddl, /"id" integer NOT NULL,/);
  assert.match(ddl, /"email" text NOT NULL,/);
  assert.match(ddl, /PRIMARY KEY \("id"\)/);
  assert.match(ddl, /UNIQUE \("email"\)/);
  assert.match(ddl, /UNIQUE \("name", "city"\)/);
  assert.match(ddl, /"user_id" integer,/);
  assert.match(ddl, /FOREIGN KEY \("user_id"\) REFERENCES "User" \("id"\)/);
});

test('does not invent: N:M, a relationship without a foreign key and a composite key give notes', () => {
  const code = src(
    'diagram erd "X"',
    'entity A {',
    '  id int pk',
    '}',
    'entity B {',
    '  x int pk',
    '  y int pk',
    '  a_id int -> A',
    '  weird "q"',
    '}',
    'entity C {',
    '  id uuid pk',
    '  b_id int -> B',
    '}',
    'relationship A N:M C',
    'relationship A 1:1 C',
  );
  const bad = erdToDdl(code, 'en');
  assert.equal(bad.ok, false);
  const fixed = erdToDdl(code.replace('  weird "q"', '  w text'), 'ru');
  assert.equal(fixed.ok, true);
  assert.equal(fixed.notes.length, 3);
  assert.match(fixed.notes[0], /^-- внешний ключ B\.a_id|^-- внешний ключ C\.b_id/);
  assert.match(fixed.ddl, /uuid NOT NULL/);
  assert.match(fixed.ddl, /N:M требует таблицы связи/);
  assert.match(fixed.ddl, /не имеет объявленного внешнего ключа/);
});

test('a relationship is covered by a foreign key in either direction', () => {
  const code = src('diagram erd "X"', 'entity A {', '  id int pk', '  b_id int -> B', '}', 'entity B {', '  id int pk', '}', 'relationship B 1:N A');
  assert.deepEqual(erdToDdl(code).notes, []);
  assert.match(erdToDdl(code.replace('entity B {', 'entity B "Say" {')).ddl, /CREATE TABLE "B"/);
});

test('refuses other notations and diagrams with errors', () => {
  assert.deepEqual(erdToDdl('diagram dag "T"'), { ok: false, ddl: '', notes: [] });
  assert.equal(erdToDdl(src('diagram erd "X"', 'entity A {', '}')).ok, false);
});

test('a table that is referenced is created before the table that references it', () => {
  const code = src(
    'diagram erd "Order"',
    'entity Child {',
    '  id int pk',
    '  parent_id int -> Parent',
    '}',
    'entity Parent {',
    '  id int pk',
    '}',
    'relationship Parent 1:N Child',
  );
  const { ddl, notes } = erdToDdl(code, 'en');
  assert.ok(ddl.indexOf('CREATE TABLE "Parent"') < ddl.indexOf('CREATE TABLE "Child"'));
  assert.deepEqual(notes, []);
  assert.doesNotMatch(ddl, /ALTER TABLE/);
});

test('tables that reference each other are created without the keys, the keys come last with ALTER TABLE', () => {
  const code = src(
    'diagram erd "Cycle"',
    'entity A {',
    '  id int pk',
    '  b_id int -> B',
    '}',
    'entity B {',
    '  id int pk',
    '  a_id int -> A',
    '}',
    'entity Self {',
    '  id int pk',
    '  up int -> Self',
    '}',
  );
  const { ddl, notes } = erdToDdl(code, 'ru');
  const alter = ddl.indexOf('ALTER TABLE');
  assert.ok(alter > ddl.indexOf('CREATE TABLE "B"') && alter > ddl.indexOf('CREATE TABLE "Self"'));
  assert.match(ddl, /ALTER TABLE "A" ADD CONSTRAINT "A_b_id_fkey" FOREIGN KEY \("b_id"\) REFERENCES "B" \("id"\);/);
  assert.match(ddl, /FOREIGN KEY \("up"\) REFERENCES "Self" \("id"\)\n\);/);
  assert.equal(notes.filter((item) => item.includes('ссылаются друг на друга')).length, 1);
});

test('incompatible key types and unknown types give a note, compatible ones do not', () => {
  const code = src(
    'diagram erd "Types"',
    'entity P {',
    '  id uuid pk',
    '  code varchar(10) unique',
    '}',
    'entity C {',
    '  id bigint pk',
    '  p_id int -> P',
    '  note strng',
    '  amount numeric(10,2)',
    '  weird zzzzzzzz',
    '}',
    'entity D {',
    '  id int pk',
    '  c_id integer -> C',
    '}',
  );
  const { notes } = erdToDdl(code, 'en');
  assert.equal(notes.filter((item) => item.includes('incompatible')).length, 1);
  assert.ok(notes.some((item) => item.includes('C.p_id') && item.includes('uuid')));
  assert.ok(notes.some((item) => item.includes('type strng') && item.includes('did you mean text')));
  assert.ok(notes.some((item) => item.includes('zzzzzzzz') && item.includes('did you mean text')));
  assert.equal(notes.length, 3);
});

test('a misspelled type gets the nearest known type, text-like and integer-like keys are compatible', () => {
  const code = src('diagram erd "Near"', 'entity P {', '  id text pk', '  n intger', '}', 'entity C {', '  id int pk', '  p_id varchar(5) -> P', '}');
  const { notes } = erdToDdl(code, 'en');
  assert.equal(notes.length, 1);
  assert.match(notes[0], /did you mean integer/);
});

test('types with parameters, arrays and broken brackets are read by their base name', () => {
  const code = src('diagram erd "Shapes"', 'entity T {', '  id int pk', '  a numeric(10,2)', '  b integer[]', '  c varchar(', '  d )text(', '}');
  const { notes } = erdToDdl(code, 'en');
  assert.equal(notes.length, 2);
  assert.ok(notes.every((item) => item.includes('is unknown')));
});

test('an index is made on every foreign key column that no key leads with', () => {
  const { ddl } = erdToDdl(SHOP, 'en');
  assert.match(ddl, /CREATE INDEX "Order_user_id_idx" ON "Order" \("user_id"\);/);
  const keyed = src('diagram erd "K"', 'entity A {', '  id int pk', '}', 'entity B {', '  a_id int pk -> A', '  u int unique -> A', '  g int ak1 -> A', '}');
  assert.doesNotMatch(erdToDdl(keyed, 'en').ddl, /CREATE INDEX/);
});

test('the SQLite export uses affinities, keeps foreign keys inline and enables them with PRAGMA', () => {
  const code = src(
    'diagram erd "Lite"',
    'entity A {',
    '  id int pk',
    '  b_id int -> B',
    '  price numeric(10,2)',
    '  ok boolean',
    '  note varchar(5)',
    '  ratio float',
    '  raw bytea',
    '}',
    'entity B {',
    '  id int pk',
    '  a_id int -> A',
    '  odd zzzzzzzz',
    '}',
  );
  const { ok, ddl, notes } = erdToDdl(code, 'en', 'sqlite');
  assert.equal(ok, true);
  assert.ok(ddl.startsWith('PRAGMA foreign_keys = ON;'));
  assert.doesNotMatch(ddl, /ALTER TABLE/);
  assert.match(ddl, /"price" NUMERIC,/);
  assert.match(ddl, /"ok" INTEGER,/);
  assert.match(ddl, /"note" TEXT,/);
  assert.match(ddl, /"ratio" REAL,/);
  assert.match(ddl, /"raw" BLOB,/);
  assert.match(ddl, /FOREIGN KEY \("b_id"\) REFERENCES "B" \("id"\)/);
  assert.match(ddl, /CREATE INDEX "A_b_id_idx"/);
  assert.equal(notes.filter((item) => item.includes('unknown to PostgreSQL')).length, 0);
  assert.equal(erdToDdl('diagram dag "T"', 'en', 'sqlite').ddl, '');
});
