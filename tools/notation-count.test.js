// The number of notations is stated in many places; the registry is the only source of the number.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { NOTATION_KEYS } from '../site/js/notations/index.js';

const FILES = [
  'AGENT-START-HERE.md',
  'docs/PROJECT-STATE.md',
  'docs/PROJECT-STATE.en.md',
  'docs/STATUS-CHECKLIST.md',
  'docs/STATUS-CHECKLIST.en.md',
  'docs/specs/00-PROJECT-SPEC.md',
  'site/index.html',
  'site/en/index.html',
  'site/compare.html',
  'site/en/compare.html',
  'site/llms.txt',
  'site/llms-full.txt',
  'site/js/docs/content.ru.js',
  'site/js/docs/content.en.js',
];
// cspell:disable-next-line
const COUNT = /(?:\b(\d{1,3}) (?:нотац|notation)|Нотаций (\d{1,3})|всего (\d{1,3})[.\s]|(\d{1,3}) notations in all)/g;
// Historical statements (mockups, later additions) name a smaller number on purpose.
const HISTORY = /в макетах|in the mockups|из них|аудит/;

test('every statement of the notation count matches the registry', () => {
  for (const file of FILES) {
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      if (HISTORY.test(line)) continue;
      for (const match of line.matchAll(COUNT)) {
        const value = Number(match.slice(1).find(Boolean));
        assert.equal(value, NOTATION_KEYS.length, `${file}: ${match[0]}`);
      }
    }
  }
});
