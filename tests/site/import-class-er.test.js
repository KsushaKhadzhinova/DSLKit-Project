import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TEMPLATES, TEMPLATES_RU, parseDiagram } from '../../site/js/notations/index.js';
import { exportText } from '../../site/js/export/text-formats.js';
import { importDiagram } from '../../site/js/utils/import-diagram.js';

const withoutStored = (text) =>
  text
    .split('\n')
    .filter((line) => !/dslkit/.test(line))
    .join('\n');
const back = (text, options) => {
  const result = importDiagram(text, options);
  assert.equal(result.ok, true, text);
  return result;
};
const errorsOf = (dsl) => parseDiagram(dsl).problems.filter((item) => item.severity === 'error');
const member = (item) => [item.vis, item.name, item.method, item.params, item.type, item.isStatic, item.isAbstract];

for (const [language, templates] of [
  ['en', TEMPLATES],
  ['ru', TEMPLATES_RU],
]) {
  test(`${language}: a Mermaid class diagram without the stored code keeps title, classes, members and relations`, () => {
    const before = parseDiagram(templates['uml-class']);
    const after = parseDiagram(back(withoutStored(exportText(templates['uml-class'], 'mermaid').text)).dsl);
    assert.deepEqual(errorsOf(back(withoutStored(exportText(templates['uml-class'], 'mermaid').text)).dsl), []);
    assert.equal(after.title, before.title);
    assert.notEqual(before.title, '');
    assert.deepEqual(
      after.classes.map((cls) => [cls.id, cls.label, cls.stereotype, cls.tag, cls.members.map(member)]),
      before.classes.map((cls) => [cls.id, cls.label, cls.stereotype, cls.tag, cls.members.map(member)]),
    );
    const relation = (item) => [item.from, item.to, item.kind, item.directed, item.fromMult, item.toMult, item.fromRole, item.toRole, item.label];
    assert.deepEqual(after.relations.map(relation), before.relations.map(relation));
  });

  test(`${language}: a Mermaid ER diagram without the stored code keeps title, entities, attributes and cardinality`, () => {
    const before = parseDiagram(templates.erd);
    const result = back(withoutStored(exportText(templates.erd, 'mermaid').text));
    const after = parseDiagram(result.dsl);
    assert.deepEqual(errorsOf(result.dsl), []);
    assert.equal(after.title, before.title);
    assert.notEqual(before.title, '');
    const attr = (item) => [item.name, item.type, item.pk, item.fk, item.unique];
    assert.deepEqual(
      after.entities.map((entity) => [entity.id, entity.attrs.map(attr)]),
      before.entities.map((entity) => [entity.id, entity.attrs.map(attr)]),
    );
    const relation = (item) => [item.from, item.to, item.card, item.label];
    assert.deepEqual(after.relations.map(relation), before.relations.map(relation));
  });
}

test('the title of a Mermaid front matter is kept for every kind of diagram', () => {
  const head = (title, body) => `---\n${title}\n---\n${body}`;
  assert.match(back(head('title: T1', 'sequenceDiagram\nA->>B: x')).dsl, /^diagram uml sequence "T1"/);
  assert.match(back(head("title: 'T2'", 'stateDiagram-v2\nA --> B')).dsl, /^diagram uml state "T2"/);
  assert.match(back(head('title: T3', 'flowchart LR\nA-->B')).dsl, /^diagram graph "T3"/);
  assert.match(back(head('title: T4', 'classDiagram\nclass A')).dsl, /^diagram uml class "T4"/);
  assert.match(back(head('title:   "T5"  ', 'erDiagram\nA ||--o{ B : has')).dsl, /^diagram erd "T5"/);
  // A front matter without a title, and a diagram without any, get the default title in the language of the page.
  assert.match(back(head('config: x', 'classDiagram\nclass A')).dsl, /^diagram uml class "Imported class diagram"/);
  assert.match(back('classDiagram\nclass A', { lang: 'ru' }).dsl, /"Импортированная диаграмма классов"/);
  assert.match(back('erDiagram\nA ||--o{ B : has', { lang: 'ru' }).dsl, /"Импортированная ER-диаграмма"/);
  assert.match(back('classDiagram\ntitle From line\nclass A').dsl, /"From line"/);
  // A front matter that is not closed is not a front matter.
  assert.deepEqual(importDiagram('---\ntitle: T\nclassDiagram\nclass A'), { ok: false, reason: 'unknown' });
});

test('class syntax: declarations, stereotypes, members and every arrow', () => {
  const result = back(
    [
      'classDiagram',
      '  direction LR',
      '  class Person["Человек"] {',
      '    <<abstract>>',
      '    -String name',
      '    +getName() String',
      '    +describe()* String',
      '    ~List~int~ items',
      '    +total: Money',
      '    count$',
      '    size*',
      '    +make()$ Item',
      '    run()',
      '    ???',
      '  }',
      '  class Pay',
      '  class Svc[Service]',
      '  <<interface>> Pay',
      '  <<service>> Svc',
      '  Pay : +pay(amount) Receipt',
      '  Pay : ##',
      '  Cust <|-- Vip',
      '  Cust "1" *-- "owner 1..*" Item : has',
      '  Cust --o Item',
      '  Cust <-- Item : x',
      '  Cust -- Item',
      '  Cust <.. Item',
      '  Cust --* Item',
      '  Cust <|.. Item',
      '  Cust o-- Item',
      '  Cust "many" --> "+owner" Item',
      '  note for Cust "text"',
      '  <<orphan>>',
    ].join('\n'),
  );
  assert.deepEqual(result.skipped.sort(), ['##', '???', 'note']);
  const model = parseDiagram(result.dsl);
  // The cycle of compositions and the abstract field are in the input on purpose (every arrow and mark is tried); nothing else is wrong.
  assert.deepEqual(
    errorsOf(result.dsl).map((item) => item.code),
    ['class-abstract-attr', 'class-composition-cycle'],
  );
  const byId = Object.fromEntries(model.classes.map((cls) => [cls.id, cls]));
  assert.equal(byId.Person.label, 'Человек');
  assert.equal(byId.Person.stereotype, 'abstract class');
  assert.deepEqual(byId.Person.members.map(member), [
    ['-', 'name', false, '', 'String', false, false],
    ['+', 'getName', true, '', 'String', false, false],
    ['+', 'describe', true, '', 'String', false, true],
    ['~', 'items', false, '', 'List<int>', false, false],
    ['+', 'total', false, '', 'Money', false, false],
    ['+', 'count', false, '', '', true, false],
    ['+', 'size', false, '', '', false, true],
    ['+', 'make', true, '', 'Item', true, false],
    ['+', 'run', true, '', '', false, false],
  ]);
  assert.equal(byId.Pay.stereotype, 'interface');
  assert.deepEqual(byId.Pay.members.map(member), [['+', 'pay', true, 'amount', 'Receipt', false, false]]);
  assert.equal(byId.Svc.label, 'Service');
  assert.equal(byId.Svc.tag, 'service');
  assert.deepEqual(model.classes.map((cls) => cls.id).slice(-3), ['Cust', 'Vip', 'Item']);
  const relation = (item) => [item.from, item.to, item.kind, item.directed, item.fromMult, item.toMult, item.fromRole, item.toRole, item.label].join('|');
  assert.deepEqual(model.relations.map(relation), [
    'Vip|Cust|inheritance|true|||||',
    'Cust|Item|composition|true|1|1..*||owner|has',
    'Item|Cust|aggregation|true|||||',
    'Item|Cust|association|true|||||x',
    'Cust|Item|association|false|||||',
    'Item|Cust|dependency|true|||||',
    'Item|Cust|composition|true|||||',
    'Item|Cust|realization|true|||||',
    'Cust|Item|aggregation|true|||||',
    'Cust|Item|association|true|||many|+owner|',
  ]);
});

test('class diagram: an empty one is refused, a line with a quote is cleaned', () => {
  assert.deepEqual(importDiagram('classDiagram'), { ok: false, reason: 'empty' });
  assert.deepEqual(importDiagram('classDiagram-v2\n  note x'), { ok: false, reason: 'empty' });
  const result = back('classDiagram\n  class A["a \\"b\\""]\n  A : +f(x) "q"');
  assert.deepEqual(errorsOf(result.dsl), []);
});

test('ER syntax: aliases, quoted names, keys, comments and every end of a relation', () => {
  const result = back(
    [
      'erDiagram',
      '  CUSTOMER["Клиент"] {',
      '    int id PK',
      '    string email UK "mail"',
      '    int x PK, FK',
      '    varchar(255) name',
      '    $$',
      '  }',
      '  ORDER[Order] {',
      '    int id PK',
      '  }',
      '  "LINE ITEM" }o..o{ CUSTOMER : "places"',
      '  CUSTOMER ||--o{ ORDER : bare',
      '  CUSTOMER }|--|{ ORDER : ""',
      '  CUSTOMER o|--|| ORDER : one',
      '  CUSTOMER }o--|o ORDER : zero',
      '  CUSTOMER ||--|{ ORDER : many',
      '  LONELY',
      '  CUSTOMER ||--|| ORDER',
      '  %% nothing',
      '  hello world again',
    ].join('\n'),
  );
  assert.deepEqual(result.skipped.sort(), ['$$', '..', 'hello', 'o|', '|{']);
  const model = parseDiagram(result.dsl);
  const byId = Object.fromEntries(model.entities.map((entity) => [entity.id, entity]));
  assert.equal(byId.CUSTOMER.label, 'Клиент');
  assert.equal(byId.ORDER.label, 'Order');
  assert.deepEqual(
    byId.CUSTOMER.attrs.map((attr) => [attr.name, attr.type, attr.pk, attr.fk, attr.unique]),
    [
      ['id', 'int', true, false, false],
      ['email', 'string', false, false, true],
      ['x', 'int', true, true, false],
      ['name', 'varchar(255)', false, false, false],
    ],
  );
  assert.deepEqual(
    model.relations.map((item) => [item.from, item.to, item.card, item.label].join('|')),
    [
      'LINE_ITEM|CUSTOMER|N:M|places',
      'CUSTOMER|ORDER|1:N|bare',
      'CUSTOMER|ORDER|N:M|',
      'CUSTOMER|ORDER|1:1|one',
      'CUSTOMER|ORDER|N:1|zero',
      'CUSTOMER|ORDER|1:N|many',
      'CUSTOMER|ORDER|1:1|',
    ],
  );
  assert.ok(byId.LONELY);
  assert.deepEqual(importDiagram('erDiagram'), { ok: false, reason: 'empty' });
});
