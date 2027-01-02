import assert from 'node:assert/strict';
import test from 'node:test';
import { TEMPLATES, TEMPLATES_RU, parseDiagram } from '../../site/js/notations/index.js';
import { expectedTime } from '../../site/js/notations/pert.js';

// The audit of docs/research/NOTATION-SEMANTICS-AUDIT.md: what can be checked by a machine is checked here.
const codes = (source) => parseDiagram(source).problems.map((item) => `${item.severity}:${item.code}`);

test('no starter template has an error or a warning, in both languages', () => {
  [TEMPLATES, TEMPLATES_RU].forEach((set) =>
    Object.entries(set).forEach(([key, source]) => {
      const bad = parseDiagram(source).problems.filter((item) => item.severity === 'error' || item.severity === 'warning');
      assert.deepEqual(
        bad.map((item) => item.code),
        [],
        key,
      );
    }),
  );
});

test('the Russian template of every notation keeps the same number of lines as the English one', () => {
  Object.keys(TEMPLATES).forEach((key) => {
    assert.ok(TEMPLATES_RU[key], key);
    assert.equal(TEMPLATES_RU[key].split('\n').length, TEMPLATES[key].split('\n').length, key);
  });
});

test('the rules of the ten most used notations answer a known wrong model with the error of the standard', () => {
  const cases = [
    [
      'DFD: a flow between two external entities',
      'diagram dfd\nentity A\nentity B\nprocess 1 "P"\nflow A -> B "x"\nflow A -> 1 "y"\nflow 1 -> B "z"',
      'error:dfd-no-process',
    ],
    [
      'DFD: a flow between an entity and a store',
      'diagram dfd\nentity A\nstore D1 "S"\nprocess 1 "P"\nflow A -> D1 "x"\nflow 1 -> A "y"\nflow A -> 1 "z"',
      'error:dfd-no-process',
    ],
    ['IDEF0: a box without a control', 'diagram idef0\nbox A1 "Do" {\n input: X\n output: Y\n}', 'error:idef0-no-control'],
    [
      'EPC: an event decides',
      'diagram epc\nevent e1 "E"\nxor g "x"\nfunction f1 "F"\nfunction f2 "G"\nevent e2 "H"\nevent e3 "I"\nflow e1 -> g\nflow g -> f1\nflow g -> f2\nflow f1 -> e2\nflow f2 -> e3',
      'error:epc-event-decision',
    ],
    ['Petri: an arc between two places', 'diagram petri\nplace a "A" tokens=1\nplace b "B"\narc a -> b', 'error:petri-bipartite'],
    ['UML use case: include from an actor', 'diagram uml usecase\nactor A\nusecase u "U"\nusecase v "V"\nlink A -> u\ninclude A -> v', 'error:uc-include'],
    ['UML class: the whole of a composition is many', 'diagram uml class\nclass A\nclass B\nA "2" *-- "1" B', 'error:class-composite-mult'],
    [
      'BPMN: a condition on a parallel gateway',
      'diagram bpmn\nstart s\nparallel g "p"\ntask a "A"\ntask b "B"\nend e\nflow s -> g\nflow g -> a "yes"\nflow g -> b\nflow a -> e\nflow b -> e',
      'warning:bpmn-parallel-condition',
    ],
    ['ERD: an entity without a key', 'diagram erd\nentity A {\n x: int\n}', 'error:erd-no-pk'],
    [
      'GOST 19.701: a decision with one branch',
      'diagram gost\nstart s\ndecision d "x?"\nprocess a "A"\nend e\nflow s -> d\nflow d -> a "yes"\nflow a -> e',
      'error:gost-decision',
    ],
    [
      'RACI: two accountable roles',
      'diagram raci\nrole a "A"\nrole b "B"\ntask t "T"\naccountable a -> t\naccountable b -> t\nresponsible a -> t',
      'error:raci-many-accountable',
    ],
  ];
  cases.forEach(([name, source, code]) => assert.ok(codes(source).includes(code), `${name}: ${codes(source).join()}`));
});

test('the PERT template follows te = (o + 4m + p) / 6 and the WBS template follows the 100 % rule', () => {
  assert.equal(expectedTime({ attrs: { o: '2', m: '4', p: '6' } }), 4);
  assert.equal(expectedTime({ attrs: { o: '5', m: '8', p: '17' } }), 9);
  const wbs = parseDiagram(TEMPLATES.wbs);
  assert.ok(!wbs.problems.some((item) => item.code === 'wbs-sum'));
});
