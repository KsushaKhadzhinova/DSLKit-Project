import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RULES,
  buildRegistry,
  RULE_MESSAGES,
  LEVELS,
  ruleFaults,
  ruleOf,
  ruleProblem,
  describeRule,
  applyStrictness,
  STRICTNESS,
  MODES,
  DEFAULT_MODE,
  levelOf,
  isStudyRule,
  applyRegistry,
} from '../../site/js/notations/rules.js';
import { MESSAGES, formatProblem } from '../../site/js/notations/messages.js';
import { JSDOM } from 'jsdom';
import { showProblems } from '../../site/js/components/problems-panel.js';
import { parseDiagram } from '../../site/js/notations/index.js';

const good = {
  id: 'x-rule',
  notations: ['bpmn'],
  level: 'warning',
  source: { doc: 'Doc', clause: null, verified: false, origin: 'method' },
  message: { ru: 'р', en: 'e' },
  fix: { ru: 'р', en: 'e' },
};

test('every registered rule is well formed with RU and EN texts and a fix', () => {
  assert.ok(RULES.size >= 30);
  RULES.forEach((rule) => {
    assert.deepEqual(ruleFaults(rule), [], rule.id);
    assert.ok(LEVELS.includes(rule.level));
    assert.equal(MESSAGES[rule.id], RULE_MESSAGES[rule.id]);
  });
});

test('ruleFaults names each fault of a malformed rule', () => {
  assert.deepEqual(ruleFaults(good), []);
  assert.deepEqual(ruleFaults({}).sort(), ['fix.en', 'fix.ru', 'id', 'level', 'message.en', 'message.ru', 'notations', 'origin', 'source']);
  assert.deepEqual(ruleFaults({ ...good, level: 'fatal', notations: [] }).sort(), ['level', 'notations']);
  assert.deepEqual(ruleFaults({ ...good, source: { doc: 'D', origin: 'method' } }), ['source']);
  assert.deepEqual(ruleFaults({ ...good, source: { ...good.source, origin: 'standard' } }), ['origin-standard']);
  assert.deepEqual(ruleFaults({ ...good, source: { ...good.source, origin: 'opinion' } }), ['origin']);
  assert.deepEqual(ruleFaults({ ...good, source: { doc: 'D', clause: '1', verified: true, origin: 'standard' } }), []);
});

test('ruleProblem takes the severity from the registry', () => {
  assert.deepEqual(ruleProblem('strict-self-loop', 3, { id: 'a' }), { line: 3, severity: 'error', code: 'strict-self-loop', params: { id: 'a' } });
  assert.equal(ruleProblem('strict-dup-label', 1).severity, 'info');
  assert.equal(ruleProblem('flow-same-guard', 1).severity, 'warning');
  assert.equal(ruleOf('strict-pos').level, 'error');
  assert.throws(() => ruleProblem('no-such-rule', 1), /Unknown rule/);
});

test('registered problems render in both languages', () => {
  const item = ruleProblem('uc-cycle', 2, { kind: 'include', path: 'a -> b -> a' });
  assert.match(formatProblem(item, 'en'), /include/);
  assert.match(formatProblem(item, 'ru'), /include/);
});

test('a diagram that breaks a registered rule reports it with the registry level', () => {
  const model = parseDiagram('diagram dag\ntask a "A"\ndepend a -> a');
  const found = model.problems.find((item) => item.code === 'strict-self-loop');
  assert.ok(found);
  assert.equal(found.severity, ruleOf('strict-self-loop').level);
});

test('BPMN allows a loop on one element (owner decision 19.12.2026)', () => {
  const code = 'diagram bpmn\nstart s\ntask a\nend e\nflow s -> a\nflow a -> a\nflow a -> e';
  assert.equal(
    parseDiagram(code).problems.some((item) => item.code === 'strict-self-loop'),
    false,
  );
});

test('buildRegistry refuses a malformed or repeated rule', () => {
  assert.equal(buildRegistry([good]).get('x-rule').level, 'warning');
  assert.throws(() => buildRegistry([{ ...good, level: 'fatal' }]), /x-rule: level/);
  assert.throws(() => buildRegistry([good, good]), /defined twice/);
  assert.throws(() => buildRegistry([{ ...good, source: null }]), /source/);
  assert.throws(() => buildRegistry([{ ...good, message: null, fix: null }]), /message\.ru/);
});

test('describeRule gives the rule, source and fix in both languages and nothing for syntax errors', () => {
  const id = [...RULES.keys()][0];
  const rule = RULES.get(id);
  const ru = describeRule(id, 'ru');
  assert.equal(ru.id, id);
  assert.match(ru.rule, /^Правило: /);
  assert.ok(ru.source.includes(rule.source.doc));
  assert.ok(ru.fix.endsWith(rule.fix.ru));
  assert.ok(describeRule(id, 'en').fix.endsWith(rule.fix.en));
  assert.ok(describeRule(id, 'en').source.includes('not confirmed'));
  assert.ok(describeRule(id, 'ru').source.includes('не подтверждён'));
  const sure = buildRegistry([{ ...good, id: 'sure-rule', source: { doc: 'Doc', clause: '3.1', verified: true, origin: 'standard' } }]);
  assert.equal(describeRule('sure-rule', 'en', sure).source, 'Source: Doc, 3.1');
  assert.equal(describeRule('syntax', 'ru'), null);
});

test('the Problems panel shows the rule, source and fix of a registered problem only', () => {
  const window = new JSDOM('<!doctype html><main><ul class="problems__list"></ul></main>').window;
  const main = window.document.querySelector('main');
  const id = [...RULES.keys()][0];
  showProblems({
    root: window.document,
    page: main,
    problems: [
      { line: 1, severity: 'error', code: id, params: { id: 'A', value: 'x', name: 'A' } },
      { line: 2, severity: 'error', code: 'syntax', params: { text: 'zz' } },
    ],
    lang: 'en',
    file: 'x.dsl',
  });
  const items = main.querySelectorAll('.problems__item');
  assert.equal(items[0].querySelector('.problems__rule').dataset.rule, id);
  assert.match(items[0].querySelector('.problems__rule').textContent, /Rule: .*Source: .*How to fix: /);
  assert.equal(items[1].querySelector('.problems__rule'), null);
});

test('strictness: strict keeps the levels, relaxed turns errors into warnings, advice makes everything a hint', () => {
  const list = [{ severity: 'error' }, { severity: 'warning' }, { severity: 'info' }];
  assert.deepEqual(STRICTNESS, ['strict', 'relaxed', 'advice']);
  assert.equal(applyStrictness(list, 'strict'), list);
  assert.equal(applyStrictness(list, 'other'), list);
  assert.deepEqual(
    applyStrictness(list, 'relaxed').map((item) => item.severity),
    ['warning', 'warning', 'info'],
  );
  assert.deepEqual(
    applyStrictness(list, 'advice').map((item) => item.severity),
    ['info', 'info', 'info'],
  );
});

test('rule check modes: the study mode keeps every level, the standard mode relaxes only DSLKit study rules', () => {
  assert.deepEqual(MODES, ['study', 'standard']);
  assert.equal(DEFAULT_MODE, 'study');
  const noEnd = ruleOf('flow-no-end');
  assert.equal(levelOf(noEnd, 'bpmn'), 'error');
  assert.equal(levelOf(noEnd, 'bpmn', 'study'), 'error');
  assert.equal(levelOf(noEnd, 'bpmn', 'standard'), 'warning');
  assert.equal(levelOf(noEnd, 'gost', 'standard'), 'warning');
  assert.equal(isStudyRule(noEnd, 'bpmn'), true);
  assert.equal(isStudyRule(noEnd, 'gost'), true);
  assert.equal(isStudyRule(ruleOf('gost-decision-input'), 'gost'), false);
  assert.equal(levelOf(ruleOf('gost-decision-input'), 'gost', 'standard'), levelOf(ruleOf('gost-decision-input'), 'gost'));
  assert.equal(levelOf(ruleOf('flow-dead-end'), 'gost', 'standard'), 'warning');
  assert.equal(levelOf(ruleOf('strict-dup-label'), 'dag', 'standard'), 'hint');
  assert.equal(levelOf(ruleOf('flow-dead-end'), 'bpmn', 'standard'), 'warning');
});

test('rule check modes: BPMN start and end are always errors in the study mode, a warning by the standard', () => {
  const code = 'diagram bpmn\ntask t';
  const level = (mode, id) => parseDiagram(code, mode).problems.find((item) => item.code === id)?.severity;
  assert.equal(level(undefined, 'flow-no-start'), 'error');
  assert.equal(level('study', 'flow-no-end'), 'error');
  assert.equal(level('standard', 'flow-no-start'), 'warning');
  assert.equal(level('standard', 'flow-no-end'), 'warning');
  const header = parseDiagram('task a\ntask b', 'standard');
  assert.ok(header.problems.length > 0);
  assert.equal(parseDiagram('diagram gost\nprocess p', 'standard').problems.find((item) => item.code === 'flow-no-start').severity, 'warning');
});

test('rule check modes: a level "off" drops the problem, a bad standard level is refused', () => {
  const quiet = buildRegistry([{ ...good, id: 'quiet-rule', standard: { '*': 'off' } }]).get('quiet-rule');
  assert.equal(levelOf(quiet, 'bpmn', 'standard'), 'off');
  assert.deepEqual(ruleFaults({ ...good, standard: { bpmn: 'fatal' } }), ['standard']);
  assert.deepEqual(ruleFaults({ ...good, standard: { bpmn: 'warning' } }), []);
  const kept = applyRegistry([{ line: 1, severity: 'error', code: 'syntax' }], 'bpmn', 'standard');
  assert.equal(kept.length, 1);
});

test('describeRule says a study rule is a DSLKit rule, not the standard', () => {
  assert.equal(describeRule('flow-no-end', 'en', RULES, 'bpmn').note, 'a DSLKit rule, not a requirement of the standard');
  assert.equal(describeRule('flow-no-end', 'ru', RULES, 'bpmn').note, 'правило DSLKit, не требование стандарта');
  assert.equal(describeRule('flow-no-end', 'en', RULES, 'gost').note, 'a DSLKit rule, not a requirement of the standard');
  assert.equal(describeRule('gost-decision-input', 'en', RULES, 'gost').note, undefined);
  assert.equal(describeRule('class-mult', 'ru').origin, 'методика, не сверено со стандартом');
  assert.equal(describeRule('class-mult', 'en').origin, 'a method, not checked against a standard');
  assert.equal(describeRule('strict-dup-label', 'en').origin, 'a DSLKit check, not a notation rule');
  assert.equal(describeRule('gost-decision-input', 'ru').origin, 'стандарт');
  assert.equal(describeRule('flow-no-end', 'en').note, undefined);
});

test('BPMN has no sub-process or handler, so no start or end is demanded inside one', () => {
  const sub = 'diagram bpmn\nstart s\ntask sub "Sub-process"\nintermediate h "Handler"\nend e\nflow s -> sub\nflow sub -> e';
  const codes = parseDiagram(sub).problems.map((item) => item.code);
  assert.equal(codes.includes('flow-no-start'), false);
  assert.equal(codes.includes('flow-no-end'), false);
});
