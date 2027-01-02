import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NOTATIONS, parseDiagram } from '../../site/js/notations/index.js';
import { LESSONS, checkStep } from '../../site/js/lessons/engine.js';

const LANGS = ['ru', 'en'];
const FIELDS = ['title', 'text', 'task', 'hint'];
const CYRILLIC = /[\u0400-\u04FF]/;
// Words of a hint or a task that point at a screen control; every one must name a control the lessons page really has.
const CONTROLS = /кнопк|button|click|нажмит|press/i;
// Quoted strings, numbers and identifiers of code carry the same facts in both languages.
const codeTokens = (text, quoted) =>
  text.match(quoted ? /"[^"]*"|\b[A-Z]\w*-?\d+\b|\b\d[\w.:]*\b|[-.]{2}\|?>/g : /\b[A-Z]\w*-?\d+\b|\b\d[\w.:]*\b|[-.]{2}\|?>/g) ?? [];

test('the registry holds unique lessons, each with unique steps', () => {
  assert.ok(LESSONS.length >= 5);
  assert.equal(new Set(LESSONS.map((lesson) => lesson.id)).size, LESSONS.length);
  for (const lesson of LESSONS) {
    assert.ok(lesson.steps.length >= 3, lesson.id);
    assert.equal(new Set(lesson.steps.map((step) => step.id)).size, lesson.steps.length, lesson.id);
    assert.ok(NOTATIONS[lesson.notation], `${lesson.id}: unknown notation`);
    for (const lang of LANGS) assert.ok(lesson.title[lang].trim(), `${lesson.id} title ${lang}`);
  }
});

test('every text of every step exists in ru and en, ru in Cyrillic and en without it', () => {
  for (const lesson of LESSONS) {
    for (const step of lesson.steps) {
      for (const field of FIELDS) {
        const where = `${lesson.id}/${step.id}/${field}`;
        for (const lang of LANGS) assert.ok(typeof step[field][lang] === 'string' && step[field][lang].trim().length > 0, `${where} ${lang}`);
        assert.ok(!CYRILLIC.test(step[field].en), `${where}: Cyrillic in the English text`);
      }
      assert.ok(
        CYRILLIC.test(step.title.ru) && CYRILLIC.test(step.text.ru) && CYRILLIC.test(step.task.ru),
        `${lesson.id}/${step.id}: the Russian text is not Russian`,
      );
    }
  }
});

test('ru and en carry the same code, names and numbers', () => {
  for (const lesson of LESSONS) {
    for (const step of lesson.steps) {
      for (const field of FIELDS) {
        const ru = codeTokens(step[field].ru, field === 'hint').sort();
        const en = codeTokens(step[field].en, field === 'hint').sort();
        assert.deepEqual(ru, en, `${lesson.id}/${step.id}/${field}`);
      }
    }
  }
});

test('no text points at a control that the lessons page does not have', () => {
  for (const lesson of LESSONS) {
    for (const step of lesson.steps) {
      for (const field of FIELDS) {
        for (const lang of LANGS) assert.ok(!CONTROLS.test(step[field][lang]), `${lesson.id}/${step.id}/${field}/${lang} names a control`);
      }
    }
  }
});

test('the start of every step parses and draws in the current version', () => {
  for (const lesson of LESSONS) {
    for (const step of lesson.steps) {
      const where = `${lesson.id}/${step.id}`;
      const model = parseDiagram(step.start, 'study');
      assert.equal(model.empty, false, where);
      const svg = String(NOTATIONS[lesson.notation].render(model));
      assert.match(svg, /<svg[\s>]/, where);
    }
  }
});

test('the start is never accepted as an answer; an empty text and a text of another notation are not accepted either', () => {
  for (const lesson of LESSONS) {
    for (const step of lesson.steps) {
      const where = `${lesson.id}/${step.id}`;
      for (const lang of LANGS) {
        const result = checkStep(step, step.start, lang);
        assert.equal(result.done, false, where);
        assert.ok(result.messages.length <= 3, where);
      }
      assert.equal(checkStep(step, '').done, false, where);
      assert.equal(checkStep(step, '   ').done, false, where);
      assert.equal(checkStep(step, 'diagram gantt "x"').done, false, where);
      assert.equal(checkStep(step, 'not a diagram at all').done, false, where);
    }
  }
});

test('a step that asks to fix errors starts with rule faults in both languages; every start reports the same number in ru and en', () => {
  for (const lesson of LESSONS) {
    for (const step of lesson.steps) {
      const where = `${lesson.id}/${step.id}`;
      const ru = checkStep(step, step.start, 'ru').messages;
      const en = checkStep(step, step.start, 'en').messages;
      assert.equal(ru.length, en.length, where);
      if (step.id === 'errors') {
        assert.ok(ru.length > 0, `${where}: nothing to fix`);
        assert.ok(
          ru.every((message) => CYRILLIC.test(message)),
          `${where} ru`,
        );
        assert.ok(
          en.every((message) => !CYRILLIC.test(message)),
          `${where} en`,
        );
      }
    }
  }
});
