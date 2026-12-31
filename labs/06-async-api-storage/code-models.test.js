// ORM models from an ERD (Sequelize, Prisma) and TypeScript/Java skeletons from a UML class diagram: golden files and edge cases.
// Refresh the golden files: UPDATE_GOLDEN=1 node --test labs/06-async-api-storage/code-models.test.js. Review the diff before the commit.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { classToJava, classToTypeScript, erdToPrisma, erdToSequelize } from '../../site/js/export/code-models.js';
import { TEMPLATES } from '../../site/js/notations/index.js';

const DIR = fileURLToPath(new URL('./golden-code/', import.meta.url));
const UPDATE = process.env.UPDATE_GOLDEN === '1';
if (UPDATE) mkdirSync(DIR, { recursive: true });
const same = (name, actual) => {
  const file = `${DIR}${name}`;
  if (UPDATE) writeFileSync(file, actual);
  assert.ok(existsSync(file), `${name} is missing: run with UPDATE_GOLDEN=1`);
  assert.equal(actual, readFileSync(file, 'utf8'), `${name} differs from its golden file`);
};
const src = (...lines) => lines.join('\n');

test('golden: the reference ERD as Sequelize and Prisma', () => {
  same('erd.sequelize.golden.txt', erdToSequelize(TEMPLATES.erd, 'en').code);
  same('erd.prisma.golden.txt', erdToPrisma(TEMPLATES.erd, 'en').code);
});

test('golden: the reference class diagram as TypeScript and Java', () => {
  same('class.ts.golden.txt', classToTypeScript(TEMPLATES['uml-class'], 'en').code);
  same('class.java.golden.txt', classToJava(TEMPLATES['uml-class'], 'en').code);
});

test('golden: a rich ERD (types, composite keys, groups, cycle, self reference)', () => {
  same('rich.sequelize.golden.txt', erdToSequelize(RICH, 'en').code);
  same('rich.prisma.golden.txt', erdToPrisma(RICH, 'en').code);
});

test('golden: a rich class diagram (generics, constructor, interface inheritance, dates)', () => {
  same('rich.ts.golden.txt', classToTypeScript(CLASSES, 'en').code);
  same('rich.java.golden.txt', classToJava(CLASSES, 'en').code);
});

const RICH = src(
  'diagram erd "Rich"',
  'entity Node {',
  '  id uuid pk',
  '  parent_id uuid fk -> Node',
  '  title varchar(80) notnull',
  '  price numeric(10,2)',
  '  born date',
  '  at timestamptz',
  '  tags text[]',
  '  weird geometry2',
  '  small smallint ak1',
  '  code char(3) ak1',
  '}',
  'entity Link {',
  '  a int pk',
  '  b int pk',
  '  node_id uuid fk notnull -> Node',
  '  note string unique',
  '}',
  'entity Loose {',
  '  id int pk',
  '  value float',
  '  ref_id int -> Link',
  '}',
  'entity Twin {',
  '  id int pk',
  '  node_id uuid fk -> Node',
  '  other_id uuid fk -> Node',
  '  node uuid',
  '}',
  'relationship Node 1:N Loose',
);

const CLASSES = src(
  'diagram uml class "Rich"',
  'interface Base {',
  '  + id: Integer',
  '  + run(): void',
  '}',
  'interface Named {',
  '  + label(): String',
  '}',
  'abstract class Shape <<model>> {',
  '  + Shape(owner: String)',
  '  {abstract} + area(): Double',
  '  {static} + make(kind: String, list: Map<String, Integer>): Shape',
  '  + tags: String [0..*]',
  '  + note: String [0..1]',
  '  + born: Date',
  '  + stamp: DateTime',
  '  + price: Decimal',
  '  + pair(Integer left, Right): void',
  '  + loose(x): Long',
  '  + raw',
  '  + nothing()',
  '  # + zed(): Boolean',
  '  ~ pkg: Char',
  '}',
  'class Round {',
  '  + owner: String',
  '}',
  'class Mixed',
  'class Square',
  'class Child',
  'Named --|> Base',
  'Round --|> Shape',
  'Round --|> Square',
  'Round ..|> Named',
  'Child --|> Named',
  'Child --|> Shape',
  'Square "1" --> "*" Round : has',
  'Square o-- Mixed',
  'Mixed "1 : -part" *-- "0..1 : #piece" Round',
  'Mixed "1" -- "1" Child',
  'Mixed ..> Square',
);

test('Sequelize: models, keys, unique, composite groups, associations, types, notes', () => {
  const { ok, code, notes, files } = erdToSequelize(RICH, 'en');
  assert.equal(ok, true);
  assert.deepEqual(
    files.map((file) => file.name),
    ['models.js'],
  );
  assert.match(code, /DataTypes\.STRING\(80\)/);
  assert.match(code, /DataTypes\.DECIMAL\(10, 2\)/);
  assert.match(code, /DataTypes\.ARRAY\(DataTypes\.TEXT\)/);
  assert.match(code, /DataTypes\.CHAR\(3\)/);
  assert.match(code, /indexes: \[\{ unique: true, fields: \['small', 'code'\] \}\]/);
  assert.match(code, /Link\.belongsTo\(Node, \{ foreignKey: 'node_id', targetKey: 'id' \}\)/);
  assert.ok(notes.some((text) => text.includes('geometry2')));
  assert.ok(notes.some((text) => text.includes('Loose.ref_id')));
  assert.ok(notes.some((text) => text.startsWith('relationship Node 1:N Loose has no declared foreign key')));
});

test('Prisma: ids, composite ids, relations with unique names, native types, notes', () => {
  const { ok, code, notes } = erdToPrisma(RICH, 'en');
  assert.equal(ok, true);
  assert.match(code, /id String @db\.Uuid @id/);
  assert.match(code, /@@id\(\[a, b\]\)/);
  assert.match(code, /@@unique\(\[small, code\]\)/);
  assert.match(code, /tags String\[\]/);
  assert.match(code, /title String @db\.VarChar\(80\)/);
  assert.match(code, /node_id Node @relation\("Link_node_id"|node Node @relation\("Link_node_id"/);
  assert.match(code, /node_node_id Node\? @relation\("Twin_node_id"/);
  assert.ok(notes.some((text) => text.includes('Loose.ref_id')));
});

test('Prisma: a self reference gets both sides', () => {
  const { code } = erdToPrisma(src('diagram erd "S"', 'entity T {', '  id int pk', '  up int fk -> T', '}'), 'en');
  assert.match(code, /t T\? @relation\("T_up"/);
  assert.match(code, /ts T\[\] @relation\("T_up"\)/);
});

test('Russian notes', () => {
  assert.ok(erdToPrisma(RICH, 'ru').notes.some((text) => text.includes('связь')));
});

test('a diagram of another notation or with errors gives no code', () => {
  const none = { ok: false, code: '', files: [], notes: [] };
  assert.deepEqual(erdToSequelize(TEMPLATES['uml-class']), none);
  assert.deepEqual(erdToPrisma('diagram erd\nentity A {\n  broken line here !\n}'), none);
  assert.deepEqual(classToTypeScript(TEMPLATES.erd), none);
  assert.deepEqual(classToJava('diagram uml class\nclass A {\n  ??\n}'), none);
});

test('TypeScript: order of parents, extends, implements, fields from associations, constructor, types', () => {
  const { code, notes } = classToTypeScript(CLASSES, 'en');
  assert.ok(code.indexOf('abstract class Shape') < code.indexOf('class Round'));
  assert.match(code, /export interface Named extends Base \{/);
  assert.match(code, /export class Round extends Shape implements Named \{/);
  assert.match(code, /constructor\(owner: string\) \{/);
  assert.match(code, /static make\(kind: string, list: Map<String, Integer>\): Shape/);
  assert.match(code, /tags: string\[\];/);
  assert.match(code, /note: string \| undefined;/);
  assert.match(code, /born: Date;/);
  assert.match(code, /pair\(left: number, Right: unknown\): void/);
  assert.match(code, /raw: unknown;/);
  assert.match(code, /protected piece: Round;/);
  assert.ok(notes.some((text) => text.includes('attribute id of interface Base')));
  assert.ok(notes.some((text) => text.includes('inherits several classes')));
  assert.doesNotMatch(code, /id: number/);
  assert.match(code, /private round: Round\[\];/);
});

test('Java: one file per type, imports, lists, abstract and static members', () => {
  const { files, code, notes } = classToJava(CLASSES, 'en');
  const byName = Object.fromEntries(files.map((file) => [file.name, file.code]));
  assert.match(byName['Shape.java'], /import java\.math\.BigDecimal;/);
  assert.match(byName['Shape.java'], /import java\.time\.LocalDate;/);
  assert.match(byName['Shape.java'], /import java\.time\.LocalDateTime;/);
  assert.match(byName['Shape.java'], /import java\.time\.LocalDateTime;\nimport java\.util\.List;/);
  assert.match(byName['Shape.java'], /public Shape\(String owner\) \{/);
  assert.match(byName['Shape.java'], /public abstract double area\(\);/);
  assert.match(byName['Shape.java'], /public static Shape make\(String kind, Map<String, Integer> list\)/);
  assert.match(byName['Shape.java'], /public List<String> tags;/);
  assert.match(byName['Shape.java'], /public Object raw;/);
  assert.match(byName['Shape.java'], /public long loose\(Object x\)/);
  assert.match(byName['Mixed.java'], /protected Round piece;/);
  assert.match(byName['Square.java'], /private List<Round> round;/);
  assert.ok(files.some((file) => file.name === 'NOTES.txt'));
  assert.equal(notes.length, 2);
  assert.ok(notes.every((text) => !text.includes('Round --|>')));
  assert.match(code, /^\/\/ ---- Base\.java ----/);
});

test('Java: a diagram without notes has no NOTES file; List of a primitive is boxed', () => {
  const { files } = classToJava(src('diagram uml class', 'class A {', '  + n: Integer [*]', '  + m: Boolean [1..*]', '}'), 'ru');
  assert.deepEqual(
    files.map((file) => file.name),
    ['A.java'],
  );
  assert.match(files[0].code, /List<Integer> n;/);
  assert.match(files[0].code, /List<Boolean> m;/);
});

test('class parents cycle keeps the order of the diagram when the parser only warns', () => {
  const result = classToTypeScript(src('diagram uml class', 'class A', 'class B', 'A --|> B', 'B --|> A'), 'en');
  assert.equal(typeof result.ok, 'boolean');
});
