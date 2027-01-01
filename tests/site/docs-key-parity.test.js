import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DOCS as DOCS_EN } from '../../site/js/docs/content.en.js';
import { DOCS as DOCS_RU } from '../../site/js/docs/content.ru.js';
import { LABELS, LAYOUT } from '../../site/js/docs/nav.js';
import { LANGUAGES } from '../../site/js/utils/lang.js';

// The keys of the Russian and English documentation and of the navigation labels must be the same; any difference fails.

const CYRILLIC = /[А-Яа-яЁё]/;
const ids = (docs, kind) => docs[kind].map((section) => section.id);
const sorted = (list) => [...list].sort();

test('both documentation files have the same kinds, and every kind has the same section ids in the same order', () => {
  assert.deepEqual(Object.keys(DOCS_EN), Object.keys(DOCS_RU));
  for (const kind of Object.keys(DOCS_RU)) assert.deepEqual(ids(DOCS_EN, kind), ids(DOCS_RU, kind), kind);
});

test('the section ids are unique, and every section has the same keys and a non-empty title and body in both languages', () => {
  for (const docs of [DOCS_RU, DOCS_EN]) {
    const all = Object.keys(docs).flatMap((kind) => ids(docs, kind));
    assert.equal(new Set(all).size, all.length, `duplicate ids: ${all.filter((id, at) => all.indexOf(id) !== at)}`);
    for (const kind of Object.keys(docs))
      for (const section of docs[kind]) {
        assert.deepEqual(Object.keys(section), ['id', 'title', 'body'], section.id);
        assert.ok(section.title.trim() && section.body.trim(), section.id);
      }
  }
});

test('the navigation has the same groups and the same short labels in every language, for exactly the ids of the documentation', () => {
  const [source, ...others] = LANGUAGES;
  const known = Object.keys(DOCS_RU).flatMap((kind) => ids(DOCS_RU, kind));
  assert.deepEqual(sorted(Object.keys(LABELS)), sorted(LANGUAGES));
  for (const code of others) {
    assert.deepEqual(sorted(Object.keys(LABELS[code].groups)), sorted(Object.keys(LABELS[source].groups)), `${code} groups`);
    assert.deepEqual(sorted(Object.keys(LABELS[code].short)), sorted(Object.keys(LABELS[source].short)), `${code} short labels`);
  }
  for (const code of LANGUAGES) {
    assert.deepEqual(sorted(Object.keys(LABELS[code].short)), sorted(known), `${code}: a label without a section or a section without a label`);
    for (const text of [...Object.values(LABELS[code].groups), ...Object.values(LABELS[code].short)]) {
      assert.ok(text.trim(), code);
      if (code !== 'ru') assert.doesNotMatch(text, CYRILLIC, `${code}: ${text}`);
    }
  }
});

test('the layout of the navigation names only groups with labels and only existing sections, each once', () => {
  const placed = [];
  for (const [kind, groups] of Object.entries(LAYOUT)) {
    assert.ok(DOCS_RU[kind], kind);
    for (const { id, ids: list } of groups) {
      for (const code of LANGUAGES) assert.ok(LABELS[code].groups[id], `${code} group ${id}`);
      for (const one of list) assert.ok(ids(DOCS_RU, kind).includes(one), `${kind}: ${one} is not a section`);
      placed.push(...list);
    }
  }
  assert.equal(new Set(placed).size, placed.length);
  for (const code of LANGUAGES) assert.ok(LABELS[code].groups.more, `${code}: the group of the rest`);
});
