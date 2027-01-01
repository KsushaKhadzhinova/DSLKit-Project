import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseDiagram } from '../../site/js/notations/index.js';
import { erdToDdl } from '../../site/js/utils/erd-ddl.js';
import { MAX_COLUMNS, MAX_INPUT, MAX_TABLES, openapiToErd, sqlToErd } from '../../site/js/utils/reverse-erd.js';

const NL = String.fromCharCode(10);
const src = (...lines) => lines.join(NL);

const SQL = src(
  '-- shop',
  '/* comment */',
  'CREATE TABLE IF NOT EXISTS public."users" (',
  '  id serial PRIMARY KEY,',
  "  email varchar(120) NOT NULL UNIQUE DEFAULT 'a,b;c',",
  '  created timestamp with time zone,',
  '  at time,',
  '  price numeric(10, 2),',
  '  score double precision,',
  '  name character varying(50),',
  '  fixed character(3),',
  '  `tick` text,',
  '  [br] int',
  ');',
  'CREATE TEMP TABLE orders (',
  '  id integer,',
  '  user_id integer NOT NULL REFERENCES users (id) ON DELETE CASCADE,',
  '  code text,',
  '  note text,',
  '  CONSTRAINT pk PRIMARY KEY (id),',
  '  UNIQUE (code),',
  '  UNIQUE (id, code),',
  '  UNIQUE (nope),',
  '  PRIMARY KEY (nope2),',
  '  CHECK (id > 0)',
  ');',
  'CREATE TABLE items (order_id int, extra int, u2 int unique, ghost_id int references ghosts(id));',
  'ALTER TABLE ONLY IF EXISTS items ADD CONSTRAINT fk FOREIGN KEY (order_id) REFERENCES orders(id);',
  'ALTER TABLE items ADD FOREIGN KEY (extra, u2) REFERENCES orders(id);',
  'ALTER TABLE items ADD FOREIGN KEY (missing) REFERENCES orders(id);',
  'ALTER TABLE items ADD FOREIGN KEY (extra);',
  'ALTER TABLE items ADD COLUMN z int;',
  'ALTER TABLE items ADD PRIMARY KEY (extra);',
  'ALTER TABLE nope ADD PRIMARY KEY (x);',
  'ALTER INDEX x;',
  'CREATE INDEX i ON items (order_id);',
  'CREATE TABLE;',
  'CREATE TABLE "-t-" ("" int primary key, plain int references users);',
  'CREATE TABLE "s"."tq" (id int primary key, u int references public.users(id));',
  "CREATE TABLE public.users2 (id int primary key, v text default 'it''s');",
  'CREATE VIEW v AS SELECT 1;',
  'CREATE TABLE bad',
);

test('SQL to an ERD: columns, types, keys, references, and the result is read by the ERD parser', () => {
  const { ok, code, warnings } = sqlToErd(SQL, 'en');
  assert.equal(ok, true);
  assert.match(code, /^diagram erd "SQL"/);
  assert.match(code, /entity users \{/);
  assert.match(code, / {2}id serial pk/);
  assert.match(code, / {2}email varchar\(120\) unique notnull/);
  assert.match(code, / {2}created timestamptz/);
  assert.match(code, / {2}at time$/m);
  assert.match(code, / {2}price numeric\(10,2\)/);
  assert.match(code, / {2}score double$/m);
  assert.match(code, / {2}name varchar\(50\)/);
  assert.match(code, / {2}fixed char\(3\)/);
  assert.match(code, / {2}tick text/);
  assert.match(code, / {2}user_id integer notnull -> users/);
  assert.match(code, / {2}order_id int -> orders/);
  assert.match(code, /relationship users 1:N orders/);
  assert.match(code, /relationship orders 1:N items/);
  assert.equal(
    warnings.some((text) => text.includes('ghosts')),
    true,
  );
  assert.equal(
    sqlToErd('create table k (a int);', 'en').warnings.some((text) => text.includes('no primary key')),
    true,
  );
  const model = parseDiagram(code);
  assert.deepEqual(
    model.problems.filter((item) => item.severity === 'error'),
    [],
  );
  assert.equal(erdToDdl(code, 'en').ok, true);
});

test('a unique or primary foreign key is a relationship 1:1; names are made safe and unique', () => {
  const { code, warnings } = sqlToErd(
    src('create table "a b" (id int primary key);', 'create table "a_b" (id int, id int, "x y" int, a_b_id int primary key references "a b"(id));'),
    'ru',
    'Say "hi"',
  );
  assert.match(code, /^diagram erd "Say 'hi'"/);
  assert.match(code, /entity a_b \{/);
  assert.match(code, /entity a_b_2 \{/);
  assert.match(code, / {2}id_2 int/);
  assert.match(code, / {2}x_y int/);
  assert.match(code, /relationship a_b 1:1 a_b_2/);
  assert.equal(
    warnings.some((text) => text.includes('записано')),
    true,
  );
});

test('the input is limited and an empty result is a reason', () => {
  assert.deepEqual(sqlToErd('x'.repeat(MAX_INPUT + 1), 'en'), {
    ok: false,
    reason: 'too-large',
    warnings: [`The input is longer than ${MAX_INPUT} characters, it is not read.`],
  });
  assert.equal(sqlToErd(undefined).reason, 'empty');
  assert.equal(sqlToErd('select 1; create table t', 'en').ok, false);
  assert.equal(sqlToErd('create table t (', 'en').ok, false);
  const many = Array.from({ length: MAX_TABLES + 1 }, (_, n) => `create table t${n} (id int primary key);`).join(' ');
  const cut = sqlToErd(many, 'en');
  assert.equal(cut.ok, true);
  assert.equal(cut.warnings.filter((text) => text.includes('more than')).length >= 1, true);
  const wide = `create table w (${Array.from({ length: MAX_COLUMNS + 3 }, (_, n) => `c${n} int`).join(', ')});`;
  assert.equal(sqlToErd(wide, 'en').warnings.filter((text) => text.includes('more than')).length, 1);
});

test('unclosed quotes and comments do not hang and do not throw', () => {
  const started = Date.now();
  sqlToErd("create table t (a text default 'abc", 'en');
  sqlToErd('create table t (a "abc', 'en');
  sqlToErd('create table t (a int) /* open', 'en');
  sqlToErd('create table t (a int) -- open', 'en');
  sqlToErd(`create table t (${'('.repeat(5000)}`, 'en');
  assert.equal(Date.now() - started < 2000, true);
});

const JSON_DOC = {
  openapi: '3.0.0',
  components: {
    schemas: {
      User: {
        type: 'object',
        required: ['id', 'email'],
        properties: {
          id: { type: 'integer' },
          email: { type: 'string' },
          born: { type: 'string', format: 'date-time' },
          'first-name': { type: 'string' },
          'weird name': { type: 'number' },
          ok: { type: 'boolean' },
          raw: 'text',
          tags: { type: 'array', items: { type: 'string' } },
          posts: { type: 'array', items: { $ref: '#/components/schemas/Post' } },
          loose: { type: 'array' },
        },
      },
      Post: {
        type: 'object',
        properties: {
          id: { type: 'integer', format: 'int64' },
          author: { $ref: '#/components/schemas/User' },
          back: { $ref: '#/components/schemas/Nope' },
          data: { type: 'string', format: 'binary' },
        },
      },
      Status: { type: 'string', enum: ['a'] },
      Weird: 5,
    },
  },
};

test('OpenAPI (an object, JSON text) to an ERD', () => {
  const { ok, code, warnings } = openapiToErd(JSON_DOC, 'en');
  assert.equal(ok, true);
  assert.match(code, /entity User \{/);
  assert.match(code, / {2}id int pk/);
  assert.match(code, / {2}email string notnull/);
  assert.match(code, / {2}born datetime/);
  assert.match(code, / {2}first-name string/);
  assert.match(code, / {2}weird_name float/);
  assert.match(code, / {2}ok bool/);
  assert.match(code, / {2}raw string/);
  assert.doesNotMatch(code, /tags|loose/);
  assert.match(code, / {2}author int -> User/);
  assert.match(code, / {2}data bytea/);
  assert.match(code, / {2}id bigint pk/);
  assert.equal((code.match(/relationship User 1:N Post/g) ?? []).length, 1);
  assert.equal(
    warnings.some((text) => text.includes('Schemas without properties skipped: 2')),
    true,
  );
  assert.equal(parseDiagram(code).problems.filter((item) => item.severity === 'error').length, 0);
  const again = openapiToErd(JSON.stringify(JSON_DOC), 'en');
  assert.equal(again.code, code);
});

test('Swagger 2 definitions and JSON without keys', () => {
  const doc = { definitions: { A: { properties: { x: { type: 'integer' } } }, 'b c': { properties: { a: { $ref: '#/definitions/A' } } } } };
  const { ok, code, warnings } = openapiToErd(doc, 'ru', 'Swagger');
  assert.equal(ok, true);
  assert.match(code, /entity b_c \{/);
  assert.equal(
    warnings.some((text) => text.includes('нет первичного')),
    true,
  );
});

const YAML = src(
  '# api',
  'openapi: "3.0.0"',
  '---',
  'info:',
  "  title: 'Shop'  # name",
  '  description: |',
  '    long',
  '    text',
  '  summary: >-',
  '    a',
  '    b',
  '  empty:',
  'components:',
  '  schemas:',
  '    User:',
  '      type: object',
  '      required: [id, email]',
  '      properties:',
  '        id:',
  '          type: integer',
  '        email: { type: string }',
  '        list: []',
  '        map: {}',
  '        flag: true',
  '        nothing: ~',
  '        pi: 3.5',
  '        "quoted:key": "a\\"b"',
  "        single: 'it''s'",
  '        bad: "oops',
  '        esc: "a\\q"',
  '        posts:',
  '          type: array',
  '          items:',
  '            $ref: "#/components/schemas/Post"',
  '    Post:',
  '      properties:',
  '        id: {type: integer}',
  '        tags: [a, b]',
  '        user:',
  "          $ref: '#/components/schemas/User'",
  '      x-list:',
  '      - name: a',
  '        value: 1',
  '      - plain',
  '      -',
  '        deep: 1',
  '      - "q: r"',
);

test('OpenAPI YAML subset', () => {
  const { ok, code } = openapiToErd(YAML, 'en');
  assert.equal(ok, true);
  assert.match(code, /entity User \{/);
  assert.match(code, / {2}email string notnull/);
  assert.match(code, / {2}user int -> User/);
  assert.match(code, /relationship User 1:N Post/);
  assert.equal(openapiToErd(src('components:', '  schemas:', '    A:', '      properties:', '        x: { type: string'), 'en').ok, true);
  const list = openapiToErd(src('definitions:', '  A:', '    properties:', '      x:', '      - a'), 'en');
  assert.equal(list.ok, true);
});

test('broken or huge OpenAPI gives a reason, not an exception', () => {
  for (const bad of [
    '  a: 1\nb: 2',
    '',
    '   ',
    'just text',
    '{"a": ',
    '\tkey: 1',
    'a:\n\tb: 1',
    'a: 1\n  b: 2',
    'a:\n  b: 1\n c: 2',
    '- a\n- b',
    'x:\n  y',
    'components: 1',
    '[1]',
    null,
    5,
  ]) {
    const result = openapiToErd(bad, 'en');
    assert.equal(result.ok, false);
    assert.equal(result.reason, 'syntax');
  }
  assert.equal(openapiToErd('a'.repeat(MAX_INPUT + 1), 'en').reason, 'too-large');
  const deep = Array.from({ length: 60 }, (_, n) => `${' '.repeat(n)}k:`).join(NL);
  assert.equal(openapiToErd(deep, 'en').reason, 'syntax');
  assert.equal(openapiToErd({ components: { schemas: {} } }, 'en').reason, 'empty');
  const schemas = Object.fromEntries(Array.from({ length: MAX_TABLES + 2 }, (_, n) => [`S${n}`, { properties: { id: { type: 'integer' } } }]));
  const cut = openapiToErd({ components: { schemas } }, 'en');
  assert.equal(
    cut.warnings.some((text) => text.includes('more than')),
    true,
  );
  const properties = Object.fromEntries(Array.from({ length: MAX_COLUMNS + 5 }, (_, n) => [`p${n}`, { type: 'string' }]));
  const wide = openapiToErd({ components: { schemas: { W: { properties } } } }, 'en');
  assert.equal(wide.code.split(NL).filter((line) => line.startsWith('  p')).length, MAX_COLUMNS);
});
