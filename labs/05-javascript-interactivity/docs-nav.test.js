import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DOCS as EN } from '../../site/js/docs/content.en.js';
import { DOCS as RU } from '../../site/js/docs/content.ru.js';
import { groupOf, navGroups } from '../../site/js/docs/nav.js';

const brief = (docs, kind) => docs[kind].map(({ id, title }) => ({ id, title }));
const LANGS = [
  ['ru', RU],
  ['en', EN],
];

test('every section of every kind and language sits in exactly one group, and no group is empty', () => {
  for (const [lang, docs] of LANGS)
    for (const kind of ['project', 'guides', 'code']) {
      const groups = navGroups(lang, kind, brief(docs, kind));
      const ids = groups.flatMap(({ items }) => items.map(({ id }) => id));
      assert.deepEqual([...ids].sort(), docs[kind].map(({ id }) => id).sort());
      assert.equal(new Set(ids).size, ids.length);
      assert.ok(groups.length >= 3 && groups.length <= 6, `${lang}/${kind}: ${groups.length} groups`);
      assert.ok(groups.every(({ items, title }) => items.length > 0 && title.length > 0));
      assert.ok(!groups.some(({ id }) => id === 'more'));
    }
});

test('labels are short', () => {
  for (const [lang, docs] of LANGS)
    for (const kind of ['project', 'guides', 'code'])
      for (const item of navGroups(lang, kind, brief(docs, kind)).flatMap(({ items }) => items)) assert.ok(item.label.length <= 26, item.label);
});

test('a section without a group goes to the last group, an unknown kind has only that group, a missing section is dropped', () => {
  const extra = [...brief(RU, 'project'), { id: 'brand-new', title: 'Новый раздел' }];
  const groups = navGroups('ru', 'project', extra);
  assert.equal(groups.at(-1).id, 'more');
  assert.deepEqual(groups.at(-1).items, [{ id: 'brand-new', title: 'Новый раздел', label: 'Новый раздел', search: 'новый раздел новый раздел' }]);
  const unknown = navGroups('en', 'other', [{ id: 'x', title: 'X' }]);
  assert.deepEqual(
    unknown.map(({ id }) => id),
    ['more'],
  );
  const partial = navGroups('en', 'project', [{ id: 'trash', title: 'Trash (30 days)' }]);
  assert.equal(partial.length, 1);
  assert.equal(partial[0].items[0].label, 'Trash');
});

test('groupOf finds the group of a section or gives null', () => {
  const groups = navGroups('ru', 'project', brief(RU, 'project'));
  assert.equal(groupOf(groups, 'trash'), 'projects');
  assert.equal(groupOf(groups, 'nope'), null);
});
