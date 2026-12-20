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
