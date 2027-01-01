import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { initLessons } from '../../site/js/components/lessons.js';
import { LESSONS, STORAGE_KEY, checkStep, doneSteps, isLessonDone, lessonById, markDone, readProgress } from '../../site/js/lessons/engine.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const NL = String.fromCharCode(10);
const lines = (...rows) => rows.join(NL);
const lesson = lessonById('idef0');
const [context, decompose, icom, errors] = lesson.steps;

const CONTEXT = lines('diagram idef0 "Orders"', 'box A-0 "Handle orders" {', ' input: Request', ' control: Policy', ' output: Order', ' mechanism: Clerk', '}');
const DECOMPOSE = lines(
  'diagram idef0 "Orders"',
  'box A1 "Receive order" {',
  ' input: Request',
  ' control: Policy',
  ' output: Order',
  '}',
  'box A2 "Check stock" {',
  ' control: Rules',
  ' output: Goods',
  '}',
  'box A3 "Ship goods" {',
  ' control: Delivery',
  ' output: Shipment',
  '}',
);
const ICOM = `${icom.start}${NL}arrow A1.output -> A2.input${NL}arrow A1.output -> A3.control`;
const FIXED = errors.start.replace('box A2 "Process"', 'box A1 "Receive order"').replace('box A3', 'box A2').replace('box A4', 'box A3');

test('every step starts undone and has a solution that passes the rules', () => {
  const solutions = [CONTEXT, DECOMPOSE, ICOM, FIXED];
  lesson.steps.forEach((step, index) => {
    assert.equal(checkStep(step, step.start).done, false, step.id);
    assert.deepEqual(checkStep(step, solutions[index]), { done: true, messages: [] }, step.id);
  });
});

test('a diagram with a broken rule reports the message in the chosen language', () => {
  const ru = checkStep(errors, errors.start, 'ru');
  const en = checkStep(errors, errors.start, 'en');
  assert.equal(ru.done, false);
  assert.ok(ru.messages.length > 0 && ru.messages.length <= 3);
  assert.match(en.messages.join(' '), /A1/);
  assert.match(en.messages.join(' '), /reserved word/);
});

test('a step with no rule fault still needs its task; an empty text is not done', () => {
  assert.deepEqual(checkStep(icom, icom.start), { done: false, messages: [] });
  assert.equal(checkStep(context, '').done, false);
  const other = lines(
    'diagram idef0 "x"',
    'box A-0 "Do it" {',
    ' input: In',
    ' control: Rule',
    ' output: Out',
    ' mechanism: Man',
    '}',
    'box A1 "Part one" {',
    ' control: Rule',
    ' output: Out',
    '}',
  );
  assert.equal(checkStep(context, other).done, false);
  assert.equal(checkStep(decompose, DECOMPOSE.replace('A3', 'A4')).done, false);
});

test('progress lives under dslkit.lessons and survives a broken value', () => {
  const backend = createMemoryBackend();
  const storage = createStorage(backend);
  assert.deepEqual(readProgress(storage), {});
  markDone(storage, lesson, 'context');
  markDone(storage, lesson, 'context');
  assert.deepEqual(JSON.parse(backend.getItem('dslkit.lessons')), { idef0: ['context'] });
  assert.equal(STORAGE_KEY, 'lessons');
  backend.setItem('dslkit.lessons', '[1]');
  assert.deepEqual(readProgress(storage), {});
  backend.setItem('dslkit.lessons', '{"idef0":"x"}');
  assert.deepEqual(doneSteps(readProgress(storage), lesson), []);
  lesson.steps.forEach((step) => markDone(storage, lesson, step.id));
  assert.equal(isLessonDone(readProgress(storage), lesson), true);
  assert.equal(lessonById('none'), undefined);
  assert.equal(LESSONS.length, 5);
});

const pages = { ru: readFileSync('site/app/lessons.html', 'utf8'), en: readFileSync('site/en/app/lessons.html', 'utf8') };
const setup = (lang = 'ru', storage = createStorage(createMemoryBackend())) => {
  const { window } = new JSDOM(pages[lang], { url: 'http://localhost/app/lessons.html' });
  const { document } = window;
  const api = initLessons({ root: document, storage });
  const $ = (selector) => document.querySelector(selector);
  const click = (node) => node.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  const button = (pattern) => [...document.querySelectorAll('button')].find((node) => pattern.test(node.textContent));
  return { document, api, $, click, button, storage };
};

test('the page has no lessons markup elsewhere: the component stays off', () => {
  const { window } = new JSDOM('<main></main>');
  assert.equal(initLessons({ root: window.document }), null);
});

test('lessons list, a wrong and a right check, hint, reset, next, back (ru)', () => {
  const { $, click, button, document, storage } = setup('ru');
  assert.match($('.lessons__list').textContent, /IDEF0.*0 из 4/);
  click(button(/Открыть/));
  assert.equal($('.lessons__view').hidden, false);
  assert.equal(document.activeElement.tagName, 'H2');
  assert.equal($('[aria-current="step"]').textContent.startsWith('1.'), true);
  assert.equal(button(/Дальше/).hidden, true);
  click(button(/Проверить/));
  assert.match($('.lessons__status').textContent, /Пока нет/);
  assert.ok($('.lessons__messages').children.length > 0);
  click(button(/Подсказка/));
  assert.equal($('.lessons__hint').hidden, false);
  click(button(/Подсказка/));
  assert.equal($('.lessons__hint').hidden, true);
  $('#lessons-code').value = CONTEXT;
  click(button(/Проверить/));
  assert.match($('.lessons__status').textContent, /Верно/);
  assert.deepEqual(storage.get(STORAGE_KEY), { idef0: ['context'] });
  assert.equal(button(/Дальше/).hidden, false);
  click(button(/Сначала/));
  assert.equal($('#lessons-code').value, context.start);
  assert.equal($('.lessons__status').textContent, '');
  click(button(/Дальше/));
  assert.match($('.lessons__count').textContent, /Шаг 2 из 4/);
  click(button(/К списку/));
  assert.equal($('.lessons__view').hidden, true);
  assert.match($('.lessons__list').textContent, /1 из 4/);
});

test('a step whose rules pass but whose task is undone says so (en); finishing the lesson shows the done state', () => {
  const { $, click, button } = setup('en');
  click(button(/Open/));
  click(button(/3\. /));
  click(button(/Check/));
  assert.match($('.lessons__status').textContent, /Not yet. The diagram does not do the task/);
  const solutions = [CONTEXT, DECOMPOSE, ICOM, FIXED];
  solutions.forEach((code, index) => {
    click(button(new RegExp(`^${index + 1}\\. `)));
    $('#lessons-code').value = code;
    click(button(/Check/));
  });
  assert.match($('.lessons__status').textContent, /The lesson is done/);
  assert.match($('.lessons__steps').textContent, /4\. .*✓/);
  click(button(/Next/));
  assert.match($('.lessons__list').textContent, /Done/);
});

test('both pages carry the same markup and the nav link', () => {
  Object.values(pages).forEach((html) => {
    assert.match(html, /data-lessons/);
    assert.match(html, /href="lessons\.html" aria-current="page"/);
  });
});

const erd = lessonById('erd');
const [entities, keys, erdRelations, normal, erdErrors] = erd.steps;
const CUSTOMER = lines('entity Customer {', ' id: int pk', ' email: string unique', '}');
const ERD_SOLUTIONS = [
  lines('diagram erd "Shop"', CUSTOMER, 'entity Order {', ' id: int pk', ' total: decimal', '}', 'relationship Customer 1:N Order'),
  lines('diagram erd "Shop"', CUSTOMER, 'entity Order {', ' id: int pk', ' customer_id: int fk -> Customer', '}', 'relationship Customer 1:N Order'),
  erdRelations.start + NL + 'relationship Customer 1:N Order',
  lines(
    'diagram erd "Shop"',
    'entity Order {',
    ' id: int pk',
    '}',
    'entity Product {',
    ' id: int pk',
    ' name: string',
    '}',
    'entity OrderItem {',
    ' order_id: int pk fk -> Order',
    ' product_id: int pk fk -> Product',
    '}',
    'relationship Order 1:N OrderItem',
    'relationship Product 1:N OrderItem',
  ),
  lines(
    'diagram erd "Shop"',
    CUSTOMER,
    'entity Order {',
    ' id: int pk',
    ' total: decimal',
    ' customer_id: int fk -> Customer',
    '}',
    'relationship Customer 1:N Order',
  ),
];

test('ERD lesson: every step starts undone and its solution passes the rules', () => {
  assert.equal(erd.steps.length, 5);
  erd.steps.forEach((step, index) => {
    assert.equal(checkStep(step, step.start).done, false, step.id);
    assert.deepEqual(checkStep(step, ERD_SOLUTIONS[index]), { done: true, messages: [] }, step.id);
  });
});

test('ERD lesson: wrong answers are not done and the rule messages come in the chosen language', () => {
  assert.match(checkStep(keys, keys.start, 'en').messages.join(' '), /primary key/);
  assert.match(checkStep(erdErrors, erdErrors.start, 'ru').messages.join(' '), /первичного ключа/);
  assert.equal(checkStep(entities, ERD_SOLUTIONS[0].replace(' total: decimal', '')).done, false);
  assert.equal(checkStep(entities, ERD_SOLUTIONS[0].replace('entity Order', 'entity Other').replace('Customer 1:N Order', 'Customer 1:N Other')).done, false);
  assert.equal(checkStep(keys, ERD_SOLUTIONS[1].replace('fk -> Customer', 'unique')).done, false);
  assert.equal(checkStep(keys, ERD_SOLUTIONS[1].replace('entity Order', 'entity Other').replace('Customer 1:N Order', 'Customer 1:N Other')).done, false);
  assert.equal(checkStep(erdRelations, erdRelations.start.replace('relationship', 'x')).done, false);
  assert.equal(checkStep(normal, normal.start).done, false);
  assert.equal(checkStep(normal, ERD_SOLUTIONS[3].replace('order_id: int pk fk -> Order', 'order_id: int pk')).done, false);
  assert.equal(checkStep(normal, ERD_SOLUTIONS[3].replace('entity OrderItem', 'entity Line')).done, false);
});

const bpmn = lessonById('bpmn');
const [events, gateways, pools, messages, bpmnErrors] = bpmn.steps;
const LABELLED = gateways.start.replace('flow g -> b', 'flow g -> b "yes"').replace('flow g -> f', 'flow g -> f "no"');
const POOLS = lines(
  'diagram bpmn "Order"',
  'pool shop "Shop"',
  'lane l1 "Sales" pool=shop',
  'lane l2 "Warehouse" pool=shop',
  'start s "Order received" lane=l1',
  'task a "Check order" lane=l1',
  'task b "Ship" lane=l2',
  'end e "Done" lane=l2',
  'flow s -> a',
  'flow a -> b',
  'flow b -> e',
);
const BPMN_SOLUTIONS = [
  lines(events.start, 'end e "Done"', 'flow a -> e'),
  LABELLED,
  POOLS,
  lines(messages.start, 'message a -> c "invoice"'),
  bpmnErrors.start.replace('message a -> e', 'flow a -> e').replace('flow a -> c', 'message a -> c "invoice"'),
];

test('the BPMN lesson: every step starts undone and its solution passes the rules', () => {
  bpmn.steps.forEach((step, index) => {
    assert.equal(checkStep(step, step.start).done, false, step.id);
    assert.deepEqual(checkStep(step, BPMN_SOLUTIONS[index]), { done: true, messages: [] }, step.id);
  });
});

test('the BPMN lesson: wrong diagrams report rules of the registry; a task left undone is not done', () => {
  assert.match(checkStep(bpmnErrors, bpmnErrors.start, 'en').messages.join(' '), /message flow/);
  assert.ok(checkStep(gateways, gateways.start, 'ru').messages.length > 0);
  assert.equal(checkStep(pools, POOLS.replace('lane l2 "Warehouse" pool=shop', '').replace('lane=l2', 'lane=l1')).done, false);
  assert.equal(checkStep(gateways, LABELLED.replace('exclusive', 'inclusive')).done, false);
  assert.equal(checkStep(messages, messages.start).done, false);
});

test('the lesson list shows both lessons', () => {
  assert.deepEqual(
    LESSONS.map((item) => item.id),
    ['idef0', 'uml-class', 'bpmn', 'dfd', 'erd'],
  );
});

const uml = lessonById('uml-class');
const [members, stereotypes, umlRelations, umlErrors] = uml.steps;
const UML = {
  members: lines('diagram uml-class "Shop"', 'class Order {', ' +date: Date', ' +total(): Money', ' -number: String', '}'),
  stereotypes: lines(
    'diagram uml-class "Shop"',
    'interface Payable {',
    ' +pay(): Boolean',
    '}',
    'class Invoice {',
    ' +number: String',
    '}',
    'Invoice ..|> Payable',
  ),
  relations: lines('diagram uml-class "Shop"', 'class Customer', 'class Order', 'class Line', 'Customer "1" --> "*" Order', 'Order "1" *-- "1..*" Line'),
  errors: lines(
    'diagram uml-class "Shapes"',
    'abstract class Shape {',
    ' abstract +area(): Number',
    '}',
    'interface Drawable {',
    ' +draw()',
    '}',
    'class Circle {',
    ' +radius: Number',
    '}',
    'Circle --|> Shape',
  ),
};

test('the UML class lesson: every step starts undone and its solution passes the rules', () => {
  uml.steps.forEach((step) => {
    assert.equal(checkStep(step, step.start).done, false, step.id);
    assert.deepEqual(checkStep(step, UML[step.id]), { done: true, messages: [] }, step.id);
  });
  assert.equal(uml.steps.length, 4);
});

test('the UML class lesson: a step with clean rules but an undone task is not done', () => {
  assert.equal(checkStep(members, lines('diagram uml-class "S"', 'class Order {', ' +total(): Money', '}')).done, false);
  assert.equal(checkStep(members, lines('diagram uml-class "S"', 'class Order {', ' -number: String', '}')).done, false);
  assert.equal(checkStep(stereotypes, lines('diagram uml-class "S"', 'interface Payable {', ' +pay()', '}', 'class Invoice')).done, false);
  assert.equal(checkStep(umlRelations, lines('diagram uml-class "S"', 'class A', 'class B', 'A "1" --> "*" B')).done, false);
  assert.equal(checkStep(umlRelations, lines('diagram uml-class "S"', 'class A', 'class B', 'A "1" *-- "*" B', 'A "1" --> "*" B')).done, true);
  assert.equal(checkStep(members, lines('diagram uml-class "S"', 'class Other')).done, false);
  assert.equal(checkStep(stereotypes, lines('diagram uml-class "S"', 'class Other')).done, false);
  assert.equal(checkStep(umlErrors, lines('diagram uml-class "S"', 'class Other')).done, false);
});

test('the UML class lesson: the start of the last step reports the registry rules (ru and en)', () => {
  const ru = checkStep(umlErrors, umlErrors.start, 'ru');
  const en = checkStep(umlErrors, umlErrors.start, 'en');
  assert.equal(ru.done, false);
  assert.ok(ru.messages.length > 0 && ru.messages.length <= 3);
  assert.ok(en.messages.length > 0);
  assert.match(
    checkStep(umlErrors, umlErrors.start.replace('class Shape', 'abstract class Shape'), 'en').messages.join(' '),
    /attribute|realization|interface/i,
  );
  assert.equal(checkStep(umlErrors, 'diagram uml-class "S"').done, false);
});
