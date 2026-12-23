import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fillText, pick, pluralForm } from '../../site/js/utils/lang.js';
import { formatProblem } from '../../site/js/notations/messages.js';

const RU = '{n:блок|блока|блоков}';
const EN = '{n:block|blocks}';

test('a Russian number takes the form of the noun: 1 блок, 2 блока, 5 блоков, 11 блоков, 21 блок, 22 блока', () => {
  const words = [1, 2, 5, 11, 12, 21, 22, 25, 0].map((n) => fillText(RU, { n }, 'ru'));
  assert.deepEqual(words, ['1 блок', '2 блока', '5 блоков', '11 блоков', '12 блоков', '21 блок', '22 блока', '25 блоков', '0 блоков']);
});

test('an English number takes one of two forms: 1 block, 2 blocks, 0 blocks', () => {
  assert.deepEqual(
    [1, 2, 0].map((n) => fillText(EN, { n }, 'en')),
    ['1 block', '2 blocks', '0 blocks'],
  );
});

test('a text without a form keeps the plain mark and an unknown language reads as Russian', () => {
  assert.equal(fillText('Ошибок: {n}', { n: 3 }, 'ru'), 'Ошибок: 3');
  assert.equal(pick({ ru: RU, en: EN }, 'de', { n: 2 }), '2 блока');
  assert.equal(pluralForm(-1, ['a', 'b', 'c'], 'ru'), 'a');
});

test('the messages of the rules say the count in the right form in both languages', () => {
  const problem = (code, n) => ({ code, params: { n, id: 'S', max: 3 } });
  for (const [code, ru, en] of [
    ['typical-long-label', ['знак', 'знака', 'знаков'], ['character', 'characters']],
    ['typical-fan-out', ['связь', 'связи', 'связей'], ['outgoing link', 'outgoing links']],
  ]) {
    assert.match(formatProblem(problem(code, 21), 'ru'), new RegExp(`21 ${ru[0]}`));
    assert.match(formatProblem(problem(code, 22), 'ru'), new RegExp(`22 ${ru[1]}`));
    assert.match(formatProblem(problem(code, 25), 'ru'), new RegExp(`25 ${ru[2]}`));
    assert.match(formatProblem(problem(code, 1), 'en'), new RegExp(`1 ${en[0]}\\b`));
    assert.match(formatProblem(problem(code, 2), 'en'), new RegExp(`2 ${en[1]}\\b`));
  }
});

test('the clarify panel, the upload report, the filter and the trash question use the right form', async () => {
  const { pluralForm: form } = await import('../../site/js/utils/lang.js');
  const forms = ['нотации', 'нотаций', 'нотаций'];
  assert.deepEqual(
    [1, 2, 5, 21, 34].map((n) => form(n, forms, 'ru')),
    ['нотации', 'нотаций', 'нотаций', 'нотации', 'нотаций'],
  );
  assert.equal(fillText('The AI added {n:question|questions}.', { n: 1 }, 'en'), 'The AI added 1 question.');
  assert.equal(fillText('ИИ добавил {n:вопрос|вопроса|вопросов}.', { n: 3 }, 'ru'), 'ИИ добавил 3 вопроса.');
  assert.equal(fillText('Uploaded {n:project|projects}, {left} left.', { n: 1, left: 2 }, 'en'), 'Uploaded 1 project, 2 left.');
});
