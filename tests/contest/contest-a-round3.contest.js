// Contest A, round 3 (templates, text exports, project store, undo history): tests for defects found on the current code.
// Defects are marked `todo`: they are reported, but do not fail the run. When a defect is fixed, remove `todo` from its test.
// Not matched by the `*.test.js` glob of `npm test`; the optional workflow `contest-a-round3.yml` runs it with `node --test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { NOTATION_KEYS, NOTATIONS, parseDiagram, templateFor } from '../../site/js/notations/index.js';
import { exportText } from '../../site/js/export/text-formats.js';
import { importDiagram } from '../../site/js/utils/import-diagram.js';
import { createProjectStore, LIMIT, DAILY_LIMIT } from '../../site/js/storage/projects.js';
import { createHistory } from '../../site/js/board/history.js';

const DAY = 24 * 60 * 60 * 1000;
const memory = () => {
  const map = new Map();
  return { get: (key, fallback) => (map.has(key) ? JSON.parse(map.get(key)) : fallback), set: (key, value) => (map.set(key, JSON.stringify(value)), true) };
};
const GOST = 'diagram gost "T"\nstart s "Start"\nprocess p "Work"\nend e "End"\nflow s -> p\nflow p -> e';

// ---- Guards that pass today: they keep the good state of the data (all notations, both languages).

test('G1: every notation has a template in ru and en, without errors, in its own notation, and the ru one is Russian', () => {
  for (const key of NOTATION_KEYS) {
    for (const lang of ['ru', 'en']) {
      const source = templateFor(key, lang);
      assert.equal(typeof source, 'string', `${key}/${lang}`);
      const model = parseDiagram(source);
      assert.equal(model.notation, key, `${key}/${lang}`);
      assert.deepEqual(
        model.problems.filter((item) => item.severity === 'error'),
        [],
        `${key}/${lang}`,
      );
    }
    assert.match(templateFor(key, 'ru'), /[А-Яа-яЁё]/, `${key}: the ru template has no Russian text`);
    assert.doesNotMatch(templateFor(key, 'en'), /[А-Яа-яЁё]/, `${key}: the en template has Russian text`);
  }
});

test('G2: the ru and en templates of a notation have the same number of nodes and edges', () => {
  for (const key of NOTATION_KEYS) {
    const shape = (lang) => {
      const model = parseDiagram(templateFor(key, lang));
      return [model.nodes?.length, model.edges?.length];
    };
    assert.deepEqual(shape('ru'), shape('en'), key);
  }
});

test('G3: every generator of every template gives text without undefined, NaN or [object]', () => {
  for (const key of NOTATION_KEYS) {
    for (const lang of ['ru', 'en']) {
      const model = parseDiagram(templateFor(key, lang));
      for (const [format, generate] of Object.entries(NOTATIONS[key].generators)) {
        const text = generate(model);
        assert.ok(typeof text === 'string' && text.trim() !== '', `${key}/${lang}/${format}`);
        assert.doesNotMatch(text, /undefined|NaN|\[object/, `${key}/${lang}/${format}`);
      }
    }
  }
});

test('G4: notations of the contest list that are in the build (ArchiMate, SysML, DMN, SSP, C4, Gantt) have both templates', (t) => {
  const wanted = ['archimate', 'sysml', 'dmn', 'ssp', 'c4', 'gantt'];
  const missing = wanted.filter((key) => !NOTATION_KEYS.includes(key));
  if (missing.length > 0) t.diagnostic(`not in this build yet: ${missing.join(', ')}`);
  for (const key of wanted.filter((item) => NOTATION_KEYS.includes(item))) {
    assert.ok(templateFor(key, 'ru') && templateFor(key, 'en'), key);
  }
});

test('G5: C4 exported to Mermaid and edited by hand is read back as edited', () => {
  const text = NOTATIONS.c4.generators.mermaid(parseDiagram(templateFor('c4', 'en'))).replace('Mail service', 'Billing service');
  const imported = importDiagram(text);
  assert.equal(imported.ok, true);
  assert.match(imported.dsl, /Billing service/);
});

// ---- Defects.

test('A3-1: a project of free mode keeps the mode after "keep mine" in the conflict dialog', { todo: 'known defect A3-1' }, () => {
  // The call has the shape of editor-projects.js (the conflict answers): `{ id, source, title, notation, force: true }`, without `mode`.
  const store = createProjectStore({ storage: memory() });
  const made = store.save({ title: 'Free', notation: 'gost', source: GOST, mode: 'free' });
  assert.equal(made.mode, 'free');
  const kept = store.save({ id: made.id, title: 'Free', notation: 'gost', source: `${GOST}\n`, force: true });
  assert.equal(kept.mode, 'free', 'the mode is lost, the project is strict again');
});

test('A3-2: a project that stayed in the trash for 30 days cannot be restored by a stale tab', { todo: 'known defect A3-2' }, () => {
  let at = 1_800_000_000_000;
  const store = createProjectStore({ storage: memory(), now: () => at });
  const made = store.save({ title: 'Old', notation: 'gost', source: GOST });
  store.trash(made.id);
  at += 31 * DAY;
  assert.equal(store.listTrash().length, 0, 'it is gone from the trash list');
  assert.equal(store.restore(made.id), false, 'but restore() brings it back');
  assert.equal(store.list().length, 0);
});

test(
  'A3-3: trashing a project that is already in the trash does not extend its 30 days (the server keeps the first date)',
  { todo: 'known defect A3-3' },
  () => {
    let at = 1_800_000_000_000;
    const store = createProjectStore({ storage: memory(), now: () => at });
    const made = store.save({ title: 'T', notation: 'gost', source: GOST });
    store.trash(made.id);
    const first = store.raw(made.id).trashedAt;
    at += 20 * DAY;
    store.trash(made.id);
    assert.equal(store.raw(made.id).trashedAt, first);
  },
);

test('A3-4: save() refuses a blank title like rename() does', { todo: 'known defect A3-4' }, () => {
  const store = createProjectStore({ storage: memory() });
  assert.equal(store.rename(store.save({ title: 'A', notation: 'gost', source: GOST }).id, '   '), null);
  const saved = store.save({ title: '   ', notation: 'gost', source: GOST });
  assert.ok(!saved || saved.title.trim() !== '', `stored title: ${JSON.stringify(saved?.title)}`);
});

test('A3-5: a record of an unchanged state does not wipe the redo of the history', { todo: 'known defect A3-5' }, () => {
  const history = createHistory();
  history.record('a');
  history.record('b');
  assert.equal(history.undo('c'), 'b');
  assert.equal(history.size().redo, 1);
  history.record('a');
  assert.equal(history.size().redo, 1, 'redo is dropped although nothing changed');
});

test('A3-6: the limit of projects of the browser store equals the Free limit of the server', { todo: 'known defect A3-6' }, () => {
  const limits = JSON.parse(readFileSync(new URL('../../server/limits.json', import.meta.url), 'utf8'));
  assert.equal(LIMIT, limits.projectsPerUser, 'the server lets a Free account keep more projects than the browser can hold');
});

test('A3-7: the Mermaid export of a Gantt task keeps the text of its name (no doubled spaces)', { todo: 'known defect A3-7' }, () => {
  const source = 'diagram gantt "T"\ntask a "Phase: one" days=3\ntask b "Fix [bug] #1; now" days=2\ndepends a -> b';
  const text = NOTATIONS.gantt.generators.mermaid(parseDiagram(source));
  assert.doesNotMatch(text, /\S {2,}\S/, text);
});

test('A3-8: the daily limit of the browser store renews at 00:00 UTC (guard)', () => {
  let at = Date.UTC(2027, 0, 1, 23, 59, 59);
  const store = createProjectStore({ storage: memory(), now: () => at });
  for (let i = 0; i < DAILY_LIMIT; i += 1) assert.ok(store.save({ title: `p${i}`, notation: 'gost', source: '' }));
  assert.equal(store.save({ title: 'extra', notation: 'gost', source: '' }), null);
  at = Date.UTC(2027, 0, 2, 0, 0, 1);
  assert.ok(store.save({ title: 'next', notation: 'gost', source: '' }));
});

test('A3-9: text export refuses C4 and Gantt with a reason, not with a guess (guard)', () => {
  assert.deepEqual([exportText(templateFor('c4', 'en'), 'mermaid').reason, exportText(templateFor('gantt', 'en'), 'mermaid').reason], ['notation', 'notation']);
});
