import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lintReport } from './lint-report.js';

const ru = `## 1 Цель работы

Изучить сетевой обмен.

## 2 Ход работы

Результаты показаны на рисунке 1.

![Диаграмма](a.svg)

Рисунок 1 – Количество запросов

Таблица 1 – Сводные данные

| a | b |
|---|---|
| "x" | 1 |

## Заключение

Работа выполнена.

## Приложение А – Листинг программы

\`\`\`js
const a = "b";
\`\`\`
`;

const en = `## 1 Purpose of the Work

Study network traffic.

## 2 Progress

The results are shown in Figure 1.

![Chart](a.svg)

Figure 1 – Request count

Table 1 – Summary

| a | b |
|---|---|
| 1 | 2 |

## Conclusion

Done.

## Appendix A – Program listing

\`\`\`js
const a = "b";
\`\`\`
`;

const has = (errors, part) =>
  assert.ok(
    errors.some((e) => e.includes(part)),
    `${part} in ${JSON.stringify(errors)}`,
  );

test('valid reports pass', () => {
  assert.deepEqual(lintReport(ru, 'ru'), []);
  assert.deepEqual(lintReport(en, 'en'), []);
  assert.deepEqual(lintReport(ru), []);
});

test('russian rules', () => {
  has(lintReport('## Выводы\n', 'ru'), 'Цель работы');
  has(lintReport('## Выводы\n', 'ru'), 'Заключение');
  has(lintReport('## Выводы\n', 'ru'), 'нужно назвать');
  has(
    lintReport(
      `${ru}Пакеты были загружены.
`,
      'ru',
    ),
    'также',
  );
  has(lintReport(`${ru}Это видно (см. рис. 1).\n`, 'ru'), 'скобках');
  has(lintReport(`${ru}Он сказал "да".\n`, 'ru'), 'кавычки');
  assert.deepEqual(lintReport(`${ru}Слово табличка и забыли.\n`, 'ru'), []);
});

test('code, images and appendices placement', () => {
  has(lintReport(ru.replace('## Заключение', '```\nx\n```\n## Заключение'), 'ru'), 'Код в основном');
  has(lintReport(`${ru}\n![Ещё](b.svg)\n\nРисунок 2 – Ещё\n`, 'ru'), 'Рисунок в приложении');
  has(lintReport(`${ru}\n## Приложение Б Название\n`, 'ru'), 'Название приложения');
});

test('figure and table captions', () => {
  has(lintReport(ru.replace('Рисунок 1 – Количество запросов', 'Рис. 1'), 'ru'), 'Подпись рисунка 1');
  has(lintReport(ru.replace('Рисунок 1 – Количество запросов', 'Рисунок 1 – количество'), 'ru'), 'Подпись рисунка 1');
  has(lintReport(ru.replace('Результаты показаны на рисунке 1.', 'Результаты.'), 'ru'), 'Перед рисунком');
  has(lintReport(ru.replace('Таблица 1 – Сводные данные', 'Данные'), 'ru'), 'Подпись таблицы 1');
});

test('english rules', () => {
  has(lintReport('## Conclusions\n', 'en'), 'Purpose of the Work');
  has(lintReport('## Conclusions\n', 'en'), 'Conclusion');
  has(lintReport('## Conclusions\n', 'en'), 'Rename');
  has(lintReport(`${en}We also checked.\n`, 'en'), 'Filler');
  has(lintReport(`${en}Shown (see Figure 1).\n`, 'en'), 'parentheses');
  has(lintReport(en.replace('Figure 1 – Request count', 'Figure 1 – request count'), 'en'), 'Figure caption 1');
  has(lintReport(en.replace('Table 1 – Summary', 'Summary'), 'en'), 'Table caption 1');
  has(lintReport(`${en}\n## Appendix B Name\n`, 'en'), 'Appendix title');
  assert.deepEqual(lintReport(`${en}He said "yes", also fine.\n`.replace(' also', ''), 'en'), []);
});

test('captions are required even at the edges of the text', () => {
  has(lintReport('![Схема](a.svg)', 'ru'), 'Подпись рисунка 1');
  has(lintReport('![Схема](a.svg)', 'ru'), 'Перед рисунком');
  has(lintReport(['| a |', '|---|'].join('\n'), 'ru'), 'Подпись таблицы 1');
});

const strictRu = [
  '## 1 Цель работы',
  '',
  'Текст.',
  '',
  '## Заключение',
  '',
  'Готово, листинг в приложении А.',
  '',
  '## Приложение А (обязательное) server.js',
  '',
  'Текст приложения.',
  '',
].join('\n');
const strictEn = [
  '## 1 Purpose of the Work',
  '',
  'Text.',
  '',
  '## Conclusion',
  '',
  'Done, the listing is in appendix A.',
  '',
  '## Appendix A (mandatory) server.js',
  '',
  'Appendix text.',
  '',
].join('\n');

test('strict mode accepts the appendix format from the teacher in both languages', () => {
  assert.deepEqual(lintReport(strictRu, 'ru', { strict: true }), []);
  assert.deepEqual(lintReport(strictEn, 'en', { strict: true }), []);
});

test('strict mode rejects the old appendix title, a missing appendix and a missing reference', () => {
  has(lintReport(strictRu.replace(' (обязательное)', ' –'), 'ru', { strict: true }), 'обязательное');
  has(lintReport(strictEn.replace(' (mandatory)', ' –'), 'en', { strict: true }), 'mandatory');
  has(lintReport(['## 1 Цель работы', '', '## Заключение', ''].join('\n'), 'ru', { strict: true }), 'хотя бы одно приложение');
  has(lintReport(['## 1 Purpose of the Work', '', '## Conclusion', ''].join('\n'), 'en', { strict: true }), 'At least one appendix');
  has(lintReport(strictRu.replace('в приложении А', 'ниже'), 'ru', { strict: true }), 'Нет ссылки в тексте на приложение А');
  has(lintReport(strictEn.replace('in appendix A', 'below'), 'en', { strict: true }), 'No reference to the appendix in the text A');
});

test('strict mode rejects semicolons and sentences that start with a figure or table reference', () => {
  has(lintReport(strictRu.replace('Текст.', 'Первое; второе.'), 'ru', { strict: true }), 'Точка с запятой');
  has(lintReport(strictEn.replace('Text.', 'First; second.'), 'en', { strict: true }), 'Semicolon');
  has(lintReport(strictRu.replace('Текст.', 'Рисунок 2 показывает всё.'), 'ru', { strict: true }), 'начинается со ссылки');
  has(lintReport(strictEn.replace('Text.', 'Works. Table 3 shows all.'), 'en', { strict: true }), 'starts with a figure or table reference');
  // A reference with a two-digit number is found too, and a caption with a two-digit number is not taken for a sentence start.
  has(lintReport(strictRu.replace('Текст.', 'Рисунок 12 показывает всё.'), 'ru', { strict: true }), 'начинается со ссылки');
  const caption = strictRu.replace('Текст.', ['Текст.', '', 'Рисунок 10 – Подпись'].join(String.fromCharCode(10)));
  assert.ok(!lintReport(caption, 'ru', { strict: true }).some((e) => e.includes('начинается со ссылки')));
});

test('the default mode keeps the old appendix format and ignores the strict rules', () => {
  assert.deepEqual(lintReport(strictRu.replace(' (обязательное)', ' –').replace('Текст.', 'Первое; второе.'), 'ru'), []);
});

test('strict mode adds the level A and B rules and checks the control questions on request', () => {
  has(lintReport(strictRu.replace('Текст.', 'Видно см. рис. 1.'), 'ru', { strict: true }), 'см.');
  has(lintReport(strictRu.replace('Текст.', 'Изучить  сеть.'), 'ru', { strict: true }), 'Лишние пробелы');
  const questions = ['## 2 Ответы на контрольные вопросы', '', '25. А?', '', '26. Б?', '', '27. В?', ''].join(String.fromCharCode(10));
  const withQuestions = strictRu.replace('## Заключение', `${questions}\n## Заключение`);
  assert.deepEqual(lintReport(withQuestions, 'ru', { strict: true, variant: 26 }), []);
  has(lintReport(withQuestions.replace('27. В?', '28. В?'), 'ru', { strict: true, variant: 26, questions: 30 }), 'n−1, n, n+1');
  assert.deepEqual(lintReport(withQuestions.replace('27. В?', '28. В?'), 'ru', { strict: true }), []);
});

test('strict final refuses placeholder figures, plain strict only reports them as data', () => {
  const placeholders = ['figures/owner-403.png'];
  assert.deepEqual(lintReport(strictRu, 'ru', { strict: true, placeholders }), []);
  assert.deepEqual(lintReport(strictRu, 'ru', { strict: 'final', placeholders: [] }), []);
  has(lintReport(strictRu, 'ru', { strict: 'final', placeholders }), 'заглушки вместо снимков: figures/owner-403.png');
  has(lintReport(strictEn, 'en', { strict: 'final', placeholders }), 'Placeholder figures are left in the final report');
});

test('strict mode passes the database, repository and branch rules on', () => {
  const link = 'https://example.org/p';
  has(lintReport(strictRu.replace('Текст.', 'Данные в массиве.'), 'ru', { strict: true, database: true }), 'массив');
  has(lintReport(strictRu, 'ru', { strict: true, repository: link, branch: 'pz21' }), 'репозиторий');
  assert.deepEqual(lintReport(strictRu.replace('Текст.', `Код в ${link} в ветке pz21.`), 'ru', { strict: true, repository: link, branch: 'pz21' }), []);
});

test('strict mode applies the language rules of the owner: no «я, мы, вы», no imperative, little Latin', () => {
  const strict = { strict: true };
  has(lintReport(strictRu.replace('Текст.', 'Мы проверили сервер.'), 'ru', strict), 'первого и второго лица');
  has(lintReport(strictRu.replace('Текст.', 'Затем реализуем маршрут.'), 'ru', strict), 'Глагол первого лица');
  has(lintReport(strictRu.replace('Текст.', 'Запустите сервер и откройте страницу.'), 'ru', strict), 'Повелительное наклонение');
  has(lintReport(strictRu.replace('Текст.', 'Здесь middleware вызывает handler и пишет request в журнал.'), 'ru', strict), 'латиницы');
  // quotations, identifiers in code marks and the allowed terms are not counted, the short passive participle is the style
  assert.deepEqual(
    lintReport(strictRu.replace('Текст.', 'Пакет установлен, а ответ «What happened» разобран для API и JSON через `request`.'), 'ru', strict),
    [],
  );
  assert.deepEqual(lintReport(`${ru}Мы запустите.`, 'ru'), []);
});

test('the language rules reach tables, captions, headings and answers to the questions, not the listings and the quoted questions', () => {
  const strict = { strict: true };
  const answers = ['## 2 Ответы на контрольные вопросы', '', '25. Что такое связи, как вы их реализуете?', '', '    Ответ.', ''].join(String.fromCharCode(10));
  const withAnswers = strictRu.replace('## Заключение', answers + String.fromCharCode(10) + '## Заключение');
  // a quoted question may hold «вы», the answer may not
  assert.deepEqual(lintReport(withAnswers, 'ru', strict), []);
  has(lintReport(withAnswers.replace('    Ответ.', '    Мы реализовали связи.'), 'ru', strict), 'первого и второго лица');
  has(lintReport(withAnswers.replace('    Ответ.', '    Связь была реализована.'), 'ru', strict), 'краткими страдательными причастиями');
  const table = ['| Поле | Значение |', '| --- | --- |', '| а | Запустите сервер |'].join(String.fromCharCode(10));
  has(lintReport(strictRu.replace('Текст.', 'Текст.' + String.fromCharCode(10, 10) + table), 'ru', strict), 'Повелительное наклонение');
  has(lintReport(strictRu.replace('Текст.', 'Рисунок 1 – Мы запустили сервер'), 'ru', strict), 'первого и второго лица');
  // the English version has the same rules
  has(lintReport(strictEn.replace('Text.', 'We started the server and the answer was returned.'), 'en', strict), 'First or second person');
  has(lintReport(strictEn.replace('Text.', 'The server was started.'), 'en', strict), 'Filler words');
  has(lintReport(strictEn.replace('Text.', 'Open the page.'), 'en', strict), 'Imperative');
  // listings are not checked
  assert.deepEqual(
    lintReport(
      strictRu.replace('Текст приложения.', ['Текст приложения.', '', '```', '// we was here, запустите', '```'].join(String.fromCharCode(10))),
      'ru',
      strict,
    ),
    [],
  );
});

test('a work not yet rewritten keeps the earlier words rule', () => {
  for (const [lang, word] of [
    ['ru', 'было'],
    ['en', 'was'],
  ]) {
    const errors = (legacy) => lintReport(word, lang, { strict: true, legacy }).length;
    assert.ok(errors(true) < errors(false));
  }
});
