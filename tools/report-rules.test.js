import assert from 'node:assert/strict';
import { test } from 'node:test';
import { extraErrors } from './report-rules.js';

const ru = `## 1 Цель работы

Изучить сеть. Данные собраны в таблице 1.

Таблица 1 – Данные

| a | b |
|---|---|
| 1 | 2 |

Данные разобраны.

## 2 Ход работы

Результат показан на рисунке 1.

![Схема](a.png)

Рисунок 1 – Схема

Схема описана.

## 3 Ответы на контрольные вопросы

25. Первый?

    Ответ.

26. Второй?

    Ответ.

27. Третий?

    Ответ.

## Заключение

Работа выполнена за 10 %.

## Приложение А (обязательное) Листинг

\`\`\`js
const a = 1;


const b = 2;
\`\`\`
`;

const en = `## 1 Purpose of the Work

Study the network. The data are in table 1.

Table 1 – Data

| a | b |
|---|---|
| 1 | 2 |

The data are read.

## 2 Progress

The result is shown in figure 1.

![Chart](a.png)

Figure 1 – Chart

The chart is described.

### 2.1 Answers to the Control Questions

25. First?

    Answer.

26. Second?

    Answer.

27. Third?

    Answer.

## Conclusion

Done in 10 ms.

## Appendix A (mandatory) Listing

## Appendix B (mandatory) Second listing
`;

const opts = { variant: 26, questions: 30 };
const has = (errors, part) =>
  assert.ok(
    errors.some((e) => e.includes(part)),
    `${part} in ${JSON.stringify(errors)}`,
  );
const only = (text, lang, part, options = opts) => {
  const errors = extraErrors(text, lang, options);
  has(errors, part);
  assert.equal(errors.length, 1, JSON.stringify(errors));
};

test('valid reports pass in both languages', () => {
  assert.deepEqual(extraErrors(ru, 'ru', opts), []);
  assert.deepEqual(extraErrors(en, 'en', opts), []);
  assert.deepEqual(extraErrors(ru.replace(/\n/g, '\r\n'), 'ru'), []);
});

test('references with "see" and typographic quotes', () => {
  only(ru.replace('Изучить сеть.', 'Изучить сеть, см. рис. 1.'), 'ru', 'см.');
  only(ru.replace('Изучить сеть.', 'Изучить сеть, смотри таблицу.'), 'ru', 'см.');
  only(ru.replace('Изучить сеть.', 'Изучить “сеть”.'), 'ru', 'Лапки');
  only(en.replace('Study the network.', 'Study the network, see Figure 1.'), 'en', 'see');
});

test('appendix letters and their order', () => {
  only(ru.replace('Приложение А', 'Приложение З'), 'ru', 'Запрещённая');
  only(`${ru}\n## Приложение В (обязательное) Лишнее\n`, 'ru', 'не по порядку');
  only(`${en}\n## Appendix D (mandatory) Third\n`, 'en', 'not in letter order');
  assert.deepEqual(extraErrors(`${ru}\n## Приложение Б (обязательное) Дополнительное\n`, 'ru'), []);
});

test('invisible characters, extra spaces and empty paragraphs', () => {
  only(ru.replace('Изучить', 'Изу\u200bчить'), 'ru', 'Невидимые');
  only(ru.replace('Изучить сеть.', 'Изучить  сеть.'), 'ru', 'Лишние пробелы');
  only(ru.replace('Изучить сеть.', 'Изучить сеть. '), 'ru', 'Лишние пробелы');
  only(ru.replace('Изучить сеть.', 'Изучить\tсеть.'), 'ru', 'Лишние пробелы');
  only(ru.replace('## 2 Ход работы\n\n', '## 2 Ход работы\n\n\n'), 'ru', 'Пустой абзац');
  assert.deepEqual(extraErrors(ru.replace('| 1 | 2 |', '|  1  |    2 |'), 'ru'), []);
});

test('dashes, non-breaking spaces, long dashes and manual line breaks', () => {
  only(ru.replace('Изучить сеть.', 'Изучить сеть - быстро.'), 'ru', 'Дефис');
  only(ru.replace('Изучить сеть.', 'Изучить 20-30 пакетов.'), 'ru', 'Дефис');
  assert.deepEqual(extraErrors(ru.replace('Изучить сеть.', 'Изучить 2026-10-01 пакеты.'), 'ru'), []);
  // a unit after a plain space is the rule now, a non-breaking space is an error
  assert.deepEqual(extraErrors(ru.replace('Изучить сеть.', 'Изучить 10 % пакетов и 12 пт шрифт.'), 'ru'), []);
  only(ru.replace('Изучить сеть.', 'Изучить 10' + String.fromCharCode(160) + '% пакетов.'), 'ru', 'Неразрывные');
  only(ru.replace('Изучить сеть.', 'Изучить 10' + String.fromCharCode(0x202f) + 'мс.'), 'ru', 'Неразрывные');
  only(en.replace('Study the network.', 'Study 10' + String.fromCharCode(160) + 'ms of traffic.'), 'en', 'Non-breaking');
  only(ru.replace('Изучить сеть.', 'Изучить сеть ' + String.fromCharCode(0x2014) + ' быстро.'), 'ru', 'Длинное тире');
  only(en.replace('Study the network.', 'Study the network ' + String.fromCharCode(0x2014) + ' fast.'), 'en', 'long dash');
  only(ru.replace('Изучить сеть.', 'Изучить<br>сеть.'), 'ru', 'Ручной перенос');
});

test('tables: length, empty cells, reference and caption', () => {
  const rows = Array.from({ length: 31 }, (_, i) => `| ${i} | x |`).join('\n');
  only(ru.replace('| 1 | 2 |', rows), 'ru', 'длиннее');
  only(ru.replace('| 1 | 2 |', '| 1 |  |'), 'ru', 'Пустая ячейка');
  only(en.replace('| 1 | 2 |', '| | 2 |'), 'en', 'Empty table cell');
  only(ru.replace('в таблице 1', 'ниже'), 'ru', 'Нет ссылки в тексте на таблицу 1');
  only(en.replace('in table 1', 'below'), 'en', 'No reference to the table in the text 1');
  assert.deepEqual(extraErrors(`${ru.trimEnd()}\n\n| a |\n|---|\n| b |`, 'ru').slice(0, 1), ['Нет ссылки в тексте на таблицу 2']);
  assert.deepEqual(extraErrors(['Данные в таблице 1.', '', '| a |', '|---|', '| 1 |', '', 'Готово.'].join(String.fromCharCode(10)), 'ru'), []);
});

test('figures and headings', () => {
  only(ru.replace('Результат показан на рисунке 1.\n\n![', 'Результат показан на рисунке 1.\n!['), 'ru', 'пустой строкой');
  only(ru.replace('![Схема](a.png)\n\nРисунок', '![Схема](a.png)\nРисунок'), 'ru', 'пустой строкой');
  only(ru.replace('Рисунок 1 – Схема', 'Рисунок 1 – Схема.'), 'ru', 'Точка в конце подписи');
  only(ru.replace('Таблица 1 – Данные', 'Таблица 1 – Данные.'), 'ru', 'Точка в конце подписи');
  only(ru.replace('## Заключение', '## Заключение.'), 'ru', 'Точка в конце заголовка');
  assert.ok(extraErrors('![x](a.png)', 'ru').some((e) => e.includes('пустой строкой')));
  assert.ok(extraErrors('\n![x](a.png)\n', 'ru').length === 0);
  only(ru.replace('## 2 Ход работы', '## 3 Ход работы').replace('## 3 Ответы', '## 4 Ответы'), 'ru', 'не по порядку');
});

test('control questions must be n-1, n, n+1', () => {
  only(ru.replace('## 3 Ответы на контрольные вопросы', '## 3 Вопросы'), 'ru', 'Нет раздела');
  only(en.replace('Answers to the Control Questions', 'Questions'), 'en', 'No section');
  only(ru.replace('27. Третий?', '28. Третий?'), 'ru', 'n−1, n, n+1');
  only(ru.replace('25. Первый?', '24. Первый?'), 'ru', 'n−1, n, n+1');
  only(en.replace('26. Second?', '27. Second?'), 'en', 'n−1, n, n+1');
  assert.deepEqual(extraErrors(ru.replace('27. Третий?', '28. Третий?'), 'ru'), []);
  const tail = ru.slice(0, ru.indexOf('## Заключение'));
  assert.deepEqual(extraErrors(tail, 'ru', opts), []);
  assert.deepEqual(extraErrors(tail, 'ru', { variant: 1, questions: 30 }), ['Номера контрольных вопросов должны быть n−1, n, n+1 варианта']);
});

test('italics and numerals below ten', () => {
  only(ru.replace('Изучить сеть.', 'Изучить *сеть*.'), 'ru', 'Курсив');
  only(en.replace('Study the network.', 'Study _the_ network.'), 'en', 'Italics');
  assert.deepEqual(extraErrors(ru.replace('Изучить сеть.', 'Изучить **сеть** и `a_b_c`.'), 'ru'), []);
  only(ru.replace('Изучить сеть.', 'Сервер вернул 3 ошибки.'), 'ru', 'словом');
  only(ru.replace('Изучить сеть.', '3 ошибки найдено.'), 'ru', 'словом');
  assert.deepEqual(extraErrors(ru.replace('Изучить сеть.', 'Сервер Express 5 и Части 1 готовы, рисунок 2 показан, вариант 3 принят.'), 'ru'), []);
  assert.deepEqual(extraErrors(ru.replace('Изучить сеть.', 'Взято 12 записей и 500a0%.'), 'ru'), []);
});

test('an ordinal number must be a digit with an ending, quotes and question texts excepted', () => {
  only(ru.replace('Изучить сеть.', 'Передается вторым аргументом.'), 'ru', 'Порядковое');
  only(ru.replace('Изучить сеть.', 'Это первой диаграммы.'), 'ru', 'Порядковое');
  assert.deepEqual(extraErrors(ru.replace('Изучить сеть.', 'Передается 2-м аргументом, а «второй способ» цитата.'), 'ru'), []);
  assert.deepEqual(extraErrors(ru.replace('Изучить сеть.', 'Первичный и второстепенный пятно.'), 'ru'), []);
  assert.deepEqual(extraErrors(en.replace('Study the network.', 'The second way.'), 'en'), []);
  assert.deepEqual(extraErrors(ru.replace('Изучить сеть.', 'Передается вторым аргументом.'), 'ru', { ordinals: false }), []);
});

test('the words of an in-memory store are forbidden when the variant keeps data in the database', () => {
  const text = (s) => ru.replace('Изучить сеть.', s);
  only(text('Данные лежат в массиве.'), 'ru', 'массив', { database: true });
  only(text('Данные лежат в памяти.'), 'ru', 'массив', { database: true });
  only(en.replace('Study the network.', 'The data are an array in memory.'), 'en', 'array', { database: true });
  only(en.replace('Study the network.', 'The data live in-memory.'), 'en', 'array', { database: true });
  assert.deepEqual(extraErrors(text('Данные лежат в массиве.'), 'ru'), []);
  assert.deepEqual(extraErrors(text('Данные в таблице, а `массив` в коде.'), 'ru', { database: true }), []);
  assert.deepEqual(extraErrors(text('Массивная работа.'), 'ru', { database: true }), [
    'Слова «массив» или «в памяти» в отчёте о работе с базой данных (чётный вариант хранит данные в БД)',
  ]);
});

test('the repository and the branch must be named', () => {
  const link = 'https://example.org/p';
  has(extraErrors(ru, 'ru', { repository: link, branch: 'pz21' }), 'ссылки на репозиторий');
  only(ru.replace('Изучить сеть.', `Код в ${link} в ветке pz21.`), 'ru', 'Нет ссылки на репозиторий', { repository: 'https://other.org', branch: 'pz21' });
  only(ru.replace('Изучить сеть.', `Код в ${link}.`), 'ru', 'названия ветки', { repository: link, branch: 'pz21' });
  only(ru.replace('Изучить сеть.', `Код в ${link} в ветке pz210.`), 'ru', 'названия ветки', { repository: link, branch: 'pz21' });
  assert.deepEqual(extraErrors(ru.replace('Изучить сеть.', `Код в ${link} в ветке pz21.`), 'ru', { repository: link, branch: 'pz21' }), []);
});
