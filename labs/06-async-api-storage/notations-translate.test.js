import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseDiagram, templateFor } from '../../site/js/notations/index.js';
import { ROUTES, lossText, reasonText, translateDiagram, translateWithAi, translationTargets } from '../../site/js/notations/translate.js';

const NL = String.fromCharCode(10);
const join = (...lines) => lines.join(NL);
const codes = (result) => result.losses.map((item) => item.code);

test('the template of BPMN becomes a correct flowchart with no losses', () => {
  const result = translateDiagram(templateFor('bpmn', 'en'), 'gost', 'en');
  assert.equal(result.ok, true);
  assert.equal(result.valid, true);
  assert.deepEqual(codes(result), ['merge-removed']);
  assert.equal(result.notation, 'gost');
  assert.match(result.code, /^diagram gost "Order handling"/);
  assert.match(result.code, /decision g1 "In stock\?"/);
  assert.match(result.code, /flow g1 -> t2 "yes"/);
  assert.match(result.code, /flow t2 -> e$/m);
  assert.doesNotMatch(result.code, /g2/);
});

test('the same source always gives the same result', () => {
  const a = translateDiagram(templateFor('erd', 'en'), 'uml-class', 'ru');
  const b = translateDiagram(templateFor('erd', 'en'), 'uml-class', 'ru');
  assert.deepEqual(a, b);
});

test('BPMN with pools, messages, an inclusive gateway and an event lists what was lost', () => {
  const source = join(
    'diagram bpmn "Pools"',
    'pool p1 "Shop"',
    'lane l1 "Sales"',
    'start s "Start"',
    'inclusive g "Which?"',
    'intermediate m "Wait"',
    'parallel f "Fork"',
    'task a "A"',
    'task b "B"',
    'end e "End"',
    'flow s -> g',
    'flow g -> m "x"',
    'flow g -> f "y"',
    'flow m -> e',
    'flow f -> a',
    'flow f -> b',
    'flow a -> e',
    'flow b -> e',
    'message a -> p1',
  );
  const result = translateDiagram(source, 'gost', 'en');
  assert.equal(result.ok, true);
  const list = codes(result);
  for (const code of ['pools-dropped', 'messages-dropped', 'inclusive-gateway', 'event-type']) assert.ok(list.includes(code), code);
  assert.match(lossText(result.losses[0], 'en'), /p1, l1/);
  assert.match(lossText(result.losses[0], 'ru'), /Пулы/);
  assert.match(result.code, /concurrent f "Fork"/);
});

test('a flowchart becomes BPMN and the special shapes, comments and connectors are listed', () => {
  const source = join(
    'diagram gost "Chart"',
    'start s "Start"',
    'io i "Input"',
    'decision d "Ok?"',
    'process p "Work"',
    'connector c "A"',
    'connector c2 "A"',
    'comment k "Note"',
    'end e "End"',
    'flow s -> i',
    'flow i -> d',
    'flow d -> p "yes"',
    'flow d -> c "no"',
    'flow p -> e',
    'flow c2 -> e',
    'note k -> p',
  );
  const result = translateDiagram(source, 'bpmn', 'en');
  assert.equal(result.ok, true);
  assert.deepEqual(codes(result), ['comments-dropped', 'connector-event', 'shape-lost']);
  assert.match(result.code, /task i "Input"/);
  assert.match(result.code, /exclusive d "Ok\?"/);
  const plain = translateDiagram(templateFor('gost', 'en'), 'bpmn', 'en');
  assert.deepEqual(codes(plain), ['shape-lost']);
});

test('a plain flowchart without special shapes has no losses', () => {
  const source = join('diagram gost "Plain"', 'start s "Start"', 'process p "Work"', 'end e "End"', 'flow s -> p', 'flow p -> e');
  const result = translateDiagram(source, 'bpmn', 'en');
  assert.deepEqual(result.losses, []);
  assert.equal(result.valid, true);
});

test('an ERD becomes a class diagram, keys and many-to-many links are listed', () => {
  const source = join(
    'diagram erd "Shop"',
    'entity Customer "Client" {',
    '  id: int pk',
    '  email: string unique notnull',
    '  ref: int ak1',
    '}',
    'entity Order {',
    '  id: int pk',
    '  customer_id: int fk -> Customer',
    '}',
    'entity Product {',
    '  id: int pk',
    '}',
    'relationship Customer 1:N Order "places"',
    'relationship Order N:M Product',
    'relationship Order N:1 Customer',
  );
  const result = translateDiagram(source, 'uml-class', 'en');
  assert.equal(result.ok, true);
  assert.equal(result.valid, true);
  assert.deepEqual(codes(result), ['entity-keys', 'many-to-many']);
  assert.match(result.code, /class Customer "Client" \{/);
  assert.match(result.code, /Customer "1" -- "\*" Order : places/);
  assert.match(result.code, /Order "\*" -- "\*" Product$/m);
  assert.match(lossText(result.losses[0], 'en'), /Customer.email \(unique notnull\)/);
});

test('a small ERD loses only its keys', () => {
  const source = join('diagram erd "Tiny"', 'entity A {', '  x: int pk', '}', 'entity B {', '  y: int pk', '}', 'relationship A 1:1 B');
  const result = translateDiagram(source, 'uml-class', 'en');
  assert.deepEqual(codes(result), ['entity-keys']);
  assert.match(result.code, /A "1" -- "1" B/);
});

test('a class diagram becomes an ERD and every change is listed', () => {
  const source = join(
    'diagram uml class "Model"',
    'interface Payable {',
    '  + pay(): Receipt',
    '}',
    'abstract class Person "Human" {',
    '  - name: String',
    '  + getName(): String',
    '}',
    'class Customer {',
    '  id: Integer',
    '  - /note',
    '  tags: List<String>',
    '}',
    'class Order {',
    '  + total: Money',
    '}',
    'class Item',
    'Customer --|> Person',
    'Order ..|> Payable',
    'Customer "1" --> "0..*" Order : places',
    'Order "1" *-- "1..*" Item',
    'Order -- Item',
    'Item "n" -- "0,1" Order',
  );
  const result = translateDiagram(source, 'erd', 'en');
  assert.equal(result.ok, true);
  assert.equal(result.valid, true);
  assert.deepEqual(codes(result), [
    'class-kind',
    'methods-dropped',
    'modifiers-dropped',
    'relations-dropped',
    'key-added',
    'type-rewritten',
    'type-missing',
    'mult-guessed',
  ]);
  assert.match(result.code, /relationship Customer 1:N Order "places"/);
  assert.match(result.code, /relationship Order 1:N Item/);
  assert.match(result.code, /relationship Item N:1 Order/);
  assert.match(result.code, /entity Person "Human" \{/);
  assert.match(result.code, /id: Integer pk/);
  assert.match(result.code, /tags: List_String_/);
});

test('a class diagram with N:M multiplicities gives a many-to-many link', () => {
  const source = join('diagram uml class "M"', 'class A {', '  id: int', '}', 'class B {', '  id: int', '}', 'A "*" -- "*" B');
  const result = translateDiagram(source, 'erd', 'en');
  assert.match(result.code, /relationship A N:M B/);
  assert.deepEqual(result.losses, []);
});

test('the result is read again by the parser of the target notation and its problems are shown', () => {
  // An ERD with no relation to an entity: the class diagram is fine, but a BPMN without an end is not a correct flowchart.
  const source = join('diagram bpmn "Single"', 'start s "S"', 'exclusive g "G"', 'task t "T"', 'end e "E"', 'flow s -> g', 'flow g -> t "only"', 'flow t -> e');
  const result = translateDiagram(source, 'gost', 'ru');
  assert.equal(result.ok, true);
  assert.equal(result.valid, false);
  assert.ok(result.problems.length > 0);
  assert.ok(result.problems.every((item) => item.message !== ''));
});

test('the refusals say why', () => {
  const bad = translateDiagram('это не диаграмма', 'gost', 'ru');
  assert.equal(bad.ok, false);
  assert.equal(bad.reason, 'source-unreadable');
  assert.match(bad.message, /прочитать/);
  assert.equal(translateDiagram('diagram nothing "x"', 'gost', 'en').reason, 'source-unreadable');
  assert.equal(translateDiagram(join('diagram bpmn "x"', 'start s "S"', 'flow s -> ghost'), 'gost', 'en').reason, 'source-errors');
  assert.equal(translateDiagram(templateFor('bpmn', 'en'), 'bpmn', 'en').reason, 'same-notation');
  const route = translateDiagram(templateFor('petri', 'en'), 'gost', 'en');
  assert.equal(route.reason, 'no-route');
  assert.match(route.message, /petri to gost/);
  assert.equal(translateDiagram(templateFor('bpmn', 'en'), 'nope', 'en').reason, 'no-route');
  assert.equal(reasonText('same-notation', 'en'), 'The diagram is already in this notation');
});

test('every route is listed and gives a correct diagram of its template', () => {
  assert.deepEqual(translationTargets('bpmn'), ['gost']);
  assert.deepEqual(translationTargets('uml-class'), ['erd']);
  assert.deepEqual(translationTargets('dfd'), []);
  for (const route of Object.keys(ROUTES)) {
    const [from, to] = route.split('>');
    const result = translateDiagram(templateFor(from, 'en'), to, 'en');
    assert.equal(result.valid, true, route);
    assert.equal(parseDiagram(result.code).notation, to);
  }
});

const GOOD_GOST = join('diagram gost "X"', 'start s "S"', 'process p "P"', 'end e "E"', 'flow s -> p', 'flow p -> e');
const PETRI = templateFor('petri', 'en');

test('AI is used only for the pairs without rules and its answer is checked', async () => {
  const asked = [];
  const ask = async (prompt) => (asked.push(prompt), GOOD_GOST.replace('X', 'Net'));
  const result = await translateWithAi(PETRI, 'gost', 'en', ask);
  assert.equal(result.ok, true);
  assert.equal(result.notation, 'gost');
  assert.deepEqual(codes(result), ['ai-unlisted', 'ai-count']);
  assert.match(lossText(result.losses[0], 'ru'), /ИИ/);
  assert.match(lossText(result.losses[1], 'en'), /was 4, now 3/);
  assert.equal(asked.length, 1);
  assert.match(asked[0], /from notation petri to notation gost/);
  assert.match(asked[0], /diagram petri/);
});

test('AI answer with the same number of elements gives only the warning', async () => {
  const same = await translateWithAi(GOOD_GOST, 'bpmn', 'en', async () => join('diagram bpmn "Y"', 'start s', 'task p', 'end e', 'flow s -> p', 'flow p -> e'));
  assert.deepEqual(codes(same), ['ai-unlisted']);
  const entities = await translateWithAi(templateFor('erd', 'en'), 'idef1', 'en', async () => join('diagram idef1 "I"', 'entity A {', '  id: int pk', '}'));
  assert.equal(entities.losses.length, 2);
});

test('AI refusals: no function, wrong answer, bad source, same notation', async () => {
  assert.equal((await translateWithAi(PETRI, 'gost', 'en', undefined)).reason, 'ai-off');
  assert.equal((await translateWithAi(PETRI, 'gost', 'en', async () => 'Sure! Here is a poem.')).reason, 'ai-bad-answer');
  assert.equal((await translateWithAi(PETRI, 'gost', 'en', async () => templateFor('bpmn', 'en'))).reason, 'ai-bad-answer');
  assert.equal((await translateWithAi('hello', 'gost', 'en', async () => '')).reason, 'source-unreadable');
  assert.equal((await translateWithAi(join('diagram bpmn "x"', 'start s "S"', 'flow s -> ghost'), 'gost', 'en', async () => '')).reason, 'source-errors');
  assert.equal((await translateWithAi(GOOD_GOST, 'gost', 'en', async () => '')).reason, 'same-notation');
});

test('AI answer in a notation without a list of elements is counted as empty', async () => {
  const result = await translateWithAi(GOOD_GOST, 'uml-sequence', 'en', async () => templateFor('uml-sequence', 'en'));
  assert.equal(result.ok, true);
  assert.deepEqual(result.losses[1].params, { from: 3, to: 0 });
});
