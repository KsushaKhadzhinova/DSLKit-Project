import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LESSONS, checkStep, lessonById } from '../../site/js/lessons/engine.js';

const NL = String.fromCharCode(10);
const lines = (...rows) => rows.join(NL);
const lesson = lessonById('dfd');
const [context, decompose, stores, errors] = lesson.steps;

const CONTEXT = lines(context.start, 'entity Bank "Payment bank"', 'flow 0 -> Bank "payment request"', 'flow Bank -> 0 "payment result"');
const DECOMPOSE = lines(decompose.start, 'process 2 "Take payment"', 'flow 1 -> 2 "order to pay"', 'flow 2 -> Customer "receipt"');
const STORES = lines(stores.start, 'store D1 "Orders"', 'flow 1 -> D1 "valid order"', 'flow D1 -> 2 "order to pay"');
const FIXED = lines(
  'diagram dfd "Online shop"',
  'entity Customer',
  'process 1 "Validate order"',
  'process 2 "Archive order"',
  'store D1 "Orders"',
  'store D2 "Archive"',
  'flow Customer -> 1 "order"',
  'flow 1 -> D1 "valid order"',
  'flow D1 -> 2 "order to archive"',
  'flow 2 -> D2 "archived order"',
  'flow D2 -> 1 "archive lookup"',
);

test('the DFD lesson is in the list', () => {
  assert.deepEqual(
    LESSONS.map((item) => item.id),
    ['idef0', 'uml-class', 'bpmn', 'dfd', 'erd'],
  );
  assert.equal(lesson.steps.length, 4);
});

test('every DFD step starts undone and has a solution that passes the rules', () => {
  const solutions = [CONTEXT, DECOMPOSE, STORES, FIXED];
  lesson.steps.forEach((step, index) => {
    assert.equal(checkStep(step, step.start).done, false, step.id);
    assert.deepEqual(checkStep(step, solutions[index]), { done: true, messages: [] }, step.id);
  });
});

test('the broken diagram reports the rules of the registry in both languages', () => {
  const en = checkStep(errors, errors.start, 'en').messages.join(' ');
  const ru = checkStep(errors, errors.start, 'ru').messages.join(' ');
  assert.match(en, /miracle|only written/);
  assert.ok(ru.length > 0);
  const store = lines(errors.start, 'flow D2 -> D1 "copy"');
  assert.match(checkStep(errors, store, 'en').messages.join(' '), /./);
});

test('a flow between two stores and an unlabelled flow stop a step', () => {
  const twoStores = lines(STORES, 'flow D1 -> D1x "x"', 'store D1x "Copy"');
  assert.equal(checkStep(stores, twoStores).done, false);
  assert.equal(checkStep(context, CONTEXT.replace(' "payment request"', '')).done, false);
});

test('a diagram that is clean but off the task is not done', () => {
  assert.equal(checkStep(context, 'diagram dfd "x"').done, false);
  assert.equal(checkStep(decompose, CONTEXT).done, false);
  assert.equal(checkStep(stores, DECOMPOSE).done, false);
});
