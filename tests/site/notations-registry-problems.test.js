import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { MESSAGES } from '../../site/js/notations/messages.js';
import { NOTATIONS, TEMPLATES, TEMPLATES_RU, parseDiagram } from '../../site/js/notations/index.js';
import { RULES, applyRegistry, levelOf, ruleFaults } from '../../site/js/notations/rules.js';

const SEVERITY = { error: 'error', warning: 'warning', hint: 'info' };
const PARSE_ONLY = new Set(['syntax', 'did-you-mean', 'syntax-short']);
const DIR = 'site/js/notations/';

test('every text of a problem belongs to a rule of the registry, so the panel has one source', () => {
  assert.deepEqual(
    Object.keys(MESSAGES).filter((code) => !RULES.has(code) && !PARSE_ONLY.has(code)),
    [],
  );
  assert.deepEqual(
    [...RULES.keys()].filter((code) => !MESSAGES[code]),
    [],
  );
});

test('every rule names real notations and no clause is guessed: an unconfirmed clause stays null', () => {
  RULES.forEach((rule) => {
    rule.notations.forEach((name) => assert.ok(name === '*' || name in NOTATIONS, `${rule.id}: ${name}`));
    Object.keys(rule.levels ?? {}).forEach((name) => assert.ok(name in NOTATIONS, `${rule.id}: ${name}`));
    if (!rule.source.verified) assert.equal(rule.source.clause, null, rule.id);
  });
});

test('the severity written at a call site never differs from the level of the registry', () => {
  const found = new Map();
  readdirSync(DIR)
    .filter((file) => file.endsWith('.js'))
    .forEach((file) => {
      const text = readFileSync(DIR + file, 'utf8');
      for (const match of text.matchAll(/problem\([^,]+, *'(error|warning|info)', *'([a-z0-9-]+)'/g)) found.set(`${file}:${match[2]}`, [match[2], match[1]]);
    });
  assert.ok(found.size > 100);
  found.forEach(([code, severity], where) => {
    const rule = RULES.get(code);
    if (PARSE_ONLY.has(code)) return;
    assert.ok(rule, where);
    const levels = [rule.level, ...Object.values(rule.levels ?? {})].map((level) => SEVERITY[level]);
    assert.ok(levels.includes(severity), `${where}: ${severity} is not in ${levels}`);
  });
});

test('the problems of every template carry the severity of the registry in RU and EN', () => {
  [TEMPLATES, TEMPLATES_RU].forEach((set) =>
    Object.entries(set).forEach(([key, code]) => {
      const model = parseDiagram(code);
      model.problems.forEach((item) => {
        const rule = RULES.get(item.code);
        if (PARSE_ONLY.has(item.code)) return;
        assert.ok(rule, `${key}: ${item.code}`);
        assert.equal(item.severity, SEVERITY[levelOf(rule, model.notation ?? 'idef0')], `${key}: ${item.code}`);
        assert.ok(rule.notations.includes('*') || rule.notations.includes(model.notation), `${key}: ${item.code} is not a rule of ${model.notation}`);
      });
    }),
  );
});

test('applyRegistry takes the level of the notation and leaves codes that are not rules alone', () => {
  const list = [
    { line: 1, severity: 'error', code: 'erd-no-pk', params: {} },
    { line: 2, severity: 'error', code: 'not-a-rule', params: {} },
  ];
  assert.equal(applyRegistry(list, 'erd')[0].severity, 'error');
  assert.equal(applyRegistry(list, 'idef1')[0].severity, 'warning');
  assert.equal(applyRegistry(list, 'idef1')[1], list[1]);
  assert.equal(levelOf(RULES.get('flow-dead-end'), 'uml-state'), 'warning');
});

const codesOf = (source) => parseDiagram(source).problems.map((item) => `${item.severity}:${item.code}`);

test('owner decision: a BPMN diagram without a start or an end is an error', () => {
  const result = codesOf('diagram bpmn\ntask a "A"\ntask b "B"\nflow a -> b');
  assert.ok(result.includes('error:flow-no-start'), result.join());
  assert.ok(result.includes('error:flow-no-end'), result.join());
  assert.equal(RULES.get('flow-no-start').level, 'error');
  assert.equal(RULES.get('flow-no-end').level, 'error');
});

test('owner decision: a BPMN flow into the same element is allowed, other notations still refuse it', () => {
  const bpmn = codesOf('diagram bpmn\nstart s\ntask a "A"\nend e\nflow s -> a\nflow a -> a\nflow a -> e');
  assert.ok(!bpmn.some((item) => item.endsWith('strict-self-loop')), bpmn.join());
  const dfd = codesOf('diagram dfd\nentity E\nprocess 1 "A"\nflow E -> 1 "x"\nflow 1 -> 1 "x"');
  assert.ok(
    dfd.some((item) => item.endsWith('strict-self-loop')),
    dfd.join(),
  );
});

test('owner decision: a UML activity diagram does not need a final node', () => {
  const result = codesOf('diagram uml activity\nstart s\naction a "A"\nflow s -> a');
  assert.ok(!result.some((item) => item.endsWith('flow-no-end')), result.join());
});

test('a rule with a wrong level for one notation is refused', () => {
  const rule = { ...RULES.get('flow-dead-end'), id: 'x-levels' };
  assert.deepEqual(ruleFaults(rule), []);
  assert.deepEqual(ruleFaults({ ...rule, levels: { bpmn: 'fatal' } }), ['levels']);
  assert.deepEqual(ruleFaults({ ...rule, levels: undefined }), []);
});
