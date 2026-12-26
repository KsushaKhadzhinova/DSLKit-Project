import assert from 'node:assert/strict';
import test from 'node:test';
import { ANSWER_SEPARATOR, joinAnswer, readQuestion, splitAnswer } from '../../site/js/utils/question-model.js';

test('a choice with two options keeps them and allows "other"', () => {
  const question = readQuestion({ text: ' Who  pays? ', kind: 'choice', options: ['Card', 'Cash', 'Card', '', 5] }, 'ai-1');
  assert.equal(question.kind, 'choice');
  assert.equal(question.text.en, 'Who pays?');
  assert.deepEqual(
    question.options.map((item) => item.value),
    ['Card', 'Cash'],
  );
  assert.equal(question.other, true);
});

test('a multiple choice is kept and "other" can be switched off', () => {
  const question = readQuestion({ text: 'q', kind: 'multi', options: ['a', 'b', 'c'], other: false }, 'ai-2');
  assert.equal(question.kind, 'multi');
  assert.equal(question.other, false);
});

test('a choice with fewer than two options becomes an open question', () => {
  for (const options of [undefined, 'no', ['one'], ['one', 'one']]) {
    const question = readQuestion({ text: 'q', kind: 'choice', options }, 'ai-3');
    assert.equal(question.kind, 'text');
    assert.deepEqual(question.options, []);
    assert.equal(question.other, false);
  }
});

test('yes or no stays, an unknown kind or a missing text is made safe', () => {
  assert.equal(readQuestion({ text: 'q', kind: 'yesno' }, 'x').kind, 'yesno');
  assert.equal(readQuestion({ text: 'q', kind: 'weird' }, 'x').kind, 'text');
  assert.equal(readQuestion({}, 'x').text.ru, '');
});

test('at most eight options and the answer of a multiple choice is one text', () => {
  const many = Array.from({ length: 12 }, (_, n) => `o${n}`);
  assert.equal(readQuestion({ text: 'q', kind: 'multi', options: many }, 'x').options.length, 8);
  assert.equal(joinAnswer(['a', ' b ', '']), `a${ANSWER_SEPARATOR}b`);
  assert.deepEqual(splitAnswer('a; b'), ['a', 'b']);
  assert.deepEqual(splitAnswer(''), []);
});
