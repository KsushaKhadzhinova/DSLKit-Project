// Every diagram shown in the documentation and every starter template must be read by the editor without errors.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DOCS as EN } from '../site/js/docs/content.en.js';
import { DOCS as RU } from '../site/js/docs/content.ru.js';
import { NOTATION_KEYS, TEMPLATE_LANGS, parseDiagram, templateFor } from '../site/js/notations/index.js';

const strings = (value) => (typeof value === 'string' ? [value] : Object.values(value).flatMap(strings));
// The guide about fixing errors shows broken code on purpose.
const examples = (docs) =>
  strings(Object.values(docs).map((sections) => sections.filter((section) => section.id !== 'fix-errors')))
    .flatMap((body) => [...body.matchAll(/^```[^\n]*\n([\s\S]*?)\n```$/gm)].map((match) => match[1]))
    .filter((code) => /^\s*diagram [a-z]/.test(code) && !code.includes('<notation>'));
const errors = (code) => parseDiagram(code).problems.filter((item) => item.severity === 'error');

for (const [lang, docs] of Object.entries({ en: EN, ru: RU })) {
  test(`the documentation examples (${lang}) have no errors`, () => {
    const found = examples(docs);
    assert.ok(found.length > 0);
    for (const code of found) assert.deepEqual(errors(code), [], code);
  });
}

for (const lang of TEMPLATE_LANGS) {
  test(`the starter templates (${lang}) have no errors`, () => {
    for (const key of NOTATION_KEYS) assert.deepEqual(errors(templateFor(key, lang)), [], key);
  });
}
