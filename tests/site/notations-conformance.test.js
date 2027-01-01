import test from 'node:test';
import assert from 'node:assert/strict';
import { exportText } from '../../site/js/export/text-formats.js';
import { formatProblem, NOTATIONS, NOTATION_KEYS, parseDiagram, renderNotation, TEMPLATE_LANGS, templateFor } from '../../site/js/notations/index.js';
import { importDiagram } from '../../site/js/utils/import-diagram.js';
import { ruleOf } from '../../site/js/notations/rules.js';

const codes = (source) => parseDiagram(source).problems.map((item) => item.code);
const has = (source, code) => assert.ok(codes(source).includes(code), `${code} expected in ${codes(source).join()}`);
const lacks = (source, code) => assert.ok(!codes(source).includes(code), `${code} not expected`);

test('every template passes the checks of its own notation in both languages', () => {
  for (const key of NOTATION_KEYS)
    for (const lang of TEMPLATE_LANGS) {
      const found = parseDiagram(templateFor(key, lang)).problems.filter((item) => item.severity !== 'info');
      assert.deepEqual(
        found.map((item) => formatProblem(item, lang)),
        [],
        `${key} ${lang}`,
      );
    }
});

test('two branches of a decision cannot share a guard; a parallel gateway has no conditions', () => {
  const activity = 'diagram uml activity\nstart s\ndecision d\nend a\nend b\nflow s -> d\nflow d -> a "да"\nflow d -> b';
  has(`${activity} "Да"`, 'flow-same-guard');
  lacks(`${activity} "нет"`, 'flow-same-guard');
  lacks(activity, 'flow-same-guard');
  has('diagram uml overview\nstart s\ndecision d\nend e\nflow s -> d\nflow d -> e "x"\nflow d -> e "x"', 'flow-same-guard');
  has('diagram bpmn\nstart s\nparallel p\nend a\nend b\nflow s -> p\nflow p -> a "x"\nflow p -> b', 'bpmn-parallel-condition');
});

test('state machine: the initial transition and the choice pseudostate', () => {
  const start = 'diagram uml state\ninitial i\nstate a\ntransition i -> a';
  has(`${start} "pay"`, 'state-initial-trigger');
  lacks(`${start} "/ reset"`, 'state-initial-trigger');
  has('diagram uml state\ninitial i\nchoice c\ntransition i -> c', 'state-choice-flow');
  has('diagram uml state\nchoice c\nstate a\ntransition c -> a', 'state-choice-flow');
  const choice = 'diagram uml state\ninitial i\nchoice c\nstate a\nstate b\ntransition i -> c\ntransition c -> a "[x]"\ntransition c -> b';
  has(choice, 'flow-unlabelled-branch');
  has(`${choice} "[x]"`, 'flow-same-guard');
  lacks('diagram uml state\ninitial i\nchoice c\nstate a\ntransition i -> c\ntransition c -> a', 'state-choice-flow');
});

test('eEPC: events do not decide, connectors split or join, events and functions alternate', () => {
  has('diagram epc\nevent a\nxor x\nfunction f\nfunction g\nflow a -> x\nflow x -> f\nflow x -> g', 'epc-event-decision');
  has('diagram epc\nevent a\nand n\nor x\nfunction f\nfunction g\nflow a -> n\nflow n -> x\nflow x -> f\nflow x -> g', 'epc-event-decision');
  lacks('diagram epc\nevent a\nand x\nfunction f\nfunction g\nflow a -> x\nflow x -> f\nflow x -> g', 'epc-event-decision');
  has('diagram epc\nevent a\nfunction f\nfunction g\nflow a -> f\nflow a -> g', 'epc-single-flow');
  has('diagram epc\nevent a\nevent b\nand c\nfunction f\nfunction g\nflow a -> c\nflow b -> c\nflow c -> f\nflow c -> g', 'epc-connector');
  has('diagram epc\nevent a\nand c\nevent b\nflow a -> c\nflow c -> b', 'epc-alternate-connector');
  // A ring of connectors ends the walk instead of looping.
  lacks('diagram epc\nevent a\nxor x\nxor y\nflow a -> x\nflow x -> y\nflow y -> x', 'epc-alternate-connector');
});

test('include, generalization and stereotype cycles', () => {
  const cases = 'diagram uml usecase\nusecase a\nusecase b';
  has(`${cases}\ninclude a -> b\ninclude b -> a`, 'uc-cycle');
  has(`${cases}\ngeneralize a -> b\ngeneralize b -> a`, 'uc-cycle');
  lacks(`${cases}\ninclude a -> b`, 'uc-cycle');
  has('diagram uml profile\nstereotype a\nstereotype b\ngeneralize a -> b\ngeneralize b -> a', 'class-cycle');
});

test('communication numbers, loop limits, probabilities and port owners', () => {
  const talk = 'diagram uml communication\nobject a\nobject b\nmessage a -> b "1: x"\nmessage b -> a';
  has(`${talk} "1: y"`, 'uml-comm-same-number');
  lacks(`${talk} "2: y"`, 'uml-comm-same-number');
  lacks(`${talk} "answer"`, 'uml-comm-same-number');
  has('diagram gost\nstart s\nloopstart l\nend e\nflow s -> l\nflow l -> e', 'gost-loop-pair');
  has('diagram gost\nstart s\nloopend l\nend e\nflow s -> l\nflow l -> e', 'gost-loop-pair');
  const chance = 'diagram decision\nchance c\noutcome a\noutcome b\nanswer c -> a "0,5"\nanswer c -> b';
  has(`${chance} "30%"`, 'dt-probability');
  lacks(`${chance} "50%"`, 'dt-probability');
  lacks(`${chance} "p=0.5"`, 'dt-probability');
  lacks(`${chance} "maybe"`, 'dt-probability');
  lacks('diagram decision\nchance c', 'dt-probability');
  has('diagram uml composite\nclassifier c\nport p of=c\nport q of=p', 'uml-cs-port-owner');
});

test('class diagram: multiplicity order, composite end and interfaces', () => {
  const two = 'diagram uml class\nclass A\nclass B\ninterface I';
  has(`${two}\nA "3..1" -- B`, 'class-mult-order');
  has(`${two}\nA "1..*" *-- B`, 'class-composite-mult');
  lacks(`${two}\nA "0..1" *-- "1..3" B`, 'class-composite-mult');
  has(`${two}\nA --|> I`, 'class-generalize-interface');
  lacks(`${two}\nA --|> B`, 'class-generalize-interface');
});

test('IDEF0 boxes need names, and the names differ', () => {
  has('diagram idef0\nbox A1 "" {\n}', 'idef0-no-name');
  has('diagram idef0\nbox A1 "Ship" {\n}\nbox A2 "ship" {\n}', 'idef0-same-name');
});

test('IDEF0 ICOM roles and balance between the levels', () => {
  has('diagram idef0\nbox A1 "Ship" {\n  input: Order\n  control: Order\n}', 'idef0-icom-name');
  lacks('diagram idef0\nbox A1 "Ship" {\n  input: Order\n  control: Rules\n}', 'idef0-icom-name');
  const parent = 'diagram idef0\nbox A0 "Run" {\n  input: Order\n  output: Parcel\n  control: Rules\n  mechanism: Clerk\n}\n';
  const ok = `${parent}box A1 "Pack" {\n  input: Order\n  control: Rules\n  mechanism: Clerk\n  output: Box\n}\nbox A2 "Send" {\n  input: Box\n  control: Rules\n  output: Parcel\n}`;
  for (const code of ['idef0-balance-in', 'idef0-balance-out', 'idef0-balance-unused']) lacks(ok, code);
  has(ok.replace('input: Order\n  control: Rules\n  mechanism', 'input: Goods\n  control: Rules\n  mechanism'), 'idef0-balance-in');
  has(ok.replace('output: Parcel\n}', 'output: Parcel\n  output: Waste\n}'), 'idef0-balance-out');
  has(
    ok.replace('output: Parcel\n  control: Rules\n  mechanism: Clerk\n}', 'output: Parcel\n  output: Bill\n  control: Rules\n  mechanism: Clerk\n}'),
    'idef0-balance-unused',
  );
  lacks('diagram idef0\nbox A1 "Pack" {\n  input: Goods\n}', 'idef0-balance-in');
});

test('Russian names stay in Mermaid and PlantUML, and come back on import', () => {
  const sources = [
    'diagram uml class\nclass Клиент {\n + имя: Строка\n}\nclass Заказ\nКлиент --> Заказ',
    'diagram erd\nentity Клиент {\n код Целое pk\n}\nentity Заказ {\n код int pk\n}\nrelationship Клиент 1:N Заказ',
    'diagram uml sequence\nparticipant Клиент\nparticipant Банк\nКлиент -> Банк : платёж',
  ];
  for (const source of sources)
    for (const format of ['mermaid', 'plantuml']) {
      const result = exportText(source, format);
      assert.equal(result.ok, true);
      assert.match(result.text, /Клиент/);
      assert.doesNotMatch(result.text, /__/);
    }
  for (const text of [
    'flowchart LR\n Начало[Старт] --> Конец',
    'sequenceDiagram\n participant Клиент\n Клиент->>Банк: платёж',
    'stateDiagram-v2\n state Новый\n Новый : описание\n [*] --> Новый',
  ]) {
    const result = importDiagram(text);
    assert.equal(result.ok, true);
    assert.deepEqual(result.skipped, []);
    assert.match(result.dsl, /Начало|Клиент|Новый/);
  }
});

test('a split must be closed by a join of the matching kind (BPMN and UML activity)', () => {
  const bpmn = (split, join) =>
    `diagram bpmn\nstart s\n${split} g1\ntask a\ntask b\n${join} g2\nend e\nflow s -> g1\nflow g1 -> a "x"\nflow g1 -> b "y"\nflow a -> g2\nflow b -> g2\nflow g2 -> e`;
  has(bpmn('exclusive', 'parallel'), 'flow-gateway-mismatch');
  has(bpmn('inclusive', 'parallel'), 'flow-gateway-mismatch');
  has(bpmn('parallel', 'exclusive').replace(/ "[xy]"/g, ''), 'flow-gateway-mismatch');
  lacks(bpmn('exclusive', 'exclusive'), 'flow-gateway-mismatch');
  lacks(bpmn('exclusive', 'inclusive'), 'flow-gateway-mismatch');
  const activity = (split, join) =>
    `diagram uml activity\nstart s\n${split} g1\naction a\naction b\n${join} g2\nend e\nflow s -> g1\nflow g1 -> a "x"\nflow g1 -> b "y"\nflow a -> g2\nflow b -> g2\nflow g2 -> e`;
  has(activity('fork', 'merge').replace(/ "[xy]"/g, ''), 'flow-gateway-mismatch');
  has(activity('decision', 'join'), 'flow-gateway-mismatch');
  lacks(activity('decision', 'merge'), 'flow-gateway-mismatch');
  lacks(activity('fork', 'join').replace(/ "[xy]"/g, ''), 'flow-gateway-mismatch');
  // Branches that never meet have no join to check; a loop back is not a join of the split.
  lacks('diagram bpmn\nstart s\nexclusive g\nend a\nend b\nflow s -> g\nflow g -> a "x"\nflow g -> b "y"', 'flow-gateway-mismatch');
});

test('composition and aggregation cannot form a cycle', () => {
  const classes = 'diagram uml class\nclass A\nclass B\nclass C\n';
  has(`${classes}A "1" *-- "1" B\nB "1" *-- "1" A`, 'class-composition-cycle');
  has(`${classes}A "1" *-- "1" B\nB o-- C\nC o-- A`, 'class-composition-cycle');
  lacks(`${classes}A "1" *-- "1" B\nB "1" *-- "1" C`, 'class-composition-cycle');
});

test('GOST: two exits of a decision cannot carry the same label', () => {
  const chart = (second) => `diagram gost\nstart s\ndecision d "x?"\nprocess a\nend e\nflow s -> d\nflow d -> a "Yes"\nflow d -> e "${second}"\nflow a -> e`;
  has(chart('yes'), 'flow-same-guard');
  lacks(chart('No'), 'flow-same-guard');
});

test('IDEF0: the names of the output and of the input an arrow joins must agree', () => {
  const model = (input) =>
    `diagram idef0\nbox A1 "Do a" {\n input: Raw\n control: Rule\n output: Alpha\n}\nbox A2 "Do b" {\n input: ${input}\n control: R\n output: X\n}\narrow A1.output -> A2.input`;
  has(model('Beta'), 'idef0-arrow-label');
  lacks(model('alpha'), 'idef0-arrow-label');
  lacks(model('Beta').replace('input: Beta', ''), 'idef0-arrow-label');
});

test('the graph analysis says "да" and "нет" in the Russian text and "yes" and "no" in the English one (UI-11)', () => {
  const info = parseDiagram('diagram graph "G"\nmode directed\nvertex A\nvertex B\nedge A -> B').problems.filter((item) => item.code === 'graph-summary');
  assert.equal(info.length, 1);
  assert.match(formatProblem(info[0], 'ru'), /ориентированный: да, взвешенный: нет/);
  assert.match(formatProblem(info[0], 'en'), /directed: yes, weighted: no/);
});

test('class diagram: multiplicities by UML 2.5.1, 7.5.3', () => {
  const two = 'diagram uml class\nclass A\nclass B';
  ['0..*', '1..*', '*', '3', '2..5', '2..*', 'n', 'm', '1..n', '0..n', '0..1, 3..5', '0,1'].forEach((value) =>
    lacks(`${two}\nA "${value}" -- B`, 'class-mult'),
  );
  ['', 'x y', '1..', '..2', '*..3', '1...2', '1;2', '-1'].forEach((value) => value !== '' && has(`${two}\nA "${value}" -- B`, 'class-mult'));
  has(`${two}\nA "0..1, 5..3" -- B`, 'class-mult-order');
  lacks(`${two}\nA "1..n" -- B`, 'class-mult-order');
});

test('class diagram: members by UML 2.5.1 (visibility, static, abstract, derived, multiplicity, default)', () => {
  const model = parseDiagram(
    'diagram uml class\nclass A <<entity>> {\n - /total: Money [0..1] = 0\n {static} # count: int\n static ~ make()\n {abstract} + run(): void\n abstract static + stop()\n}',
  );
  const [total, count, make, run, stop] = model.classes[0].members;
  assert.equal(model.classes[0].tag, 'entity');
  assert.deepEqual([total.vis, total.derived, total.type, total.mult, total.def], ['-', true, 'Money', '0..1', '0']);
  assert.deepEqual([count.vis, count.isStatic, make.vis, make.isStatic, make.method], ['#', true, '~', true, true]);
  assert.deepEqual([run.isAbstract, stop.isAbstract, stop.isStatic], [true, true, true]);
  has('diagram uml class\nclass A {\n x: int [1..]\n}', 'class-mult');
  lacks('diagram uml class\nclass A {\n x: int [0..*]\n}', 'class-mult');
  assert.match(exportText('diagram uml class\nclass A {\n - /t: int [0..1] = 0\n}', 'plantuml').text, /-\/t: int \[0\.\.1\] = 0/);
});

test('class diagram: abstract and static members, interface visibility', () => {
  const head = 'diagram uml class\n';
  has(`${head}class A {\n {abstract} + run()\n}`, 'class-abstract-member');
  lacks(`${head}abstract class A {\n {abstract} + run()\n}`, 'class-abstract-member');
  lacks(`${head}interface A {\n + run()\n}`, 'class-abstract-member');
  has(`${head}abstract class A {\n {abstract} x: int\n}`, 'class-abstract-attr');
  has(`${head}abstract class A {\n abstract static run()\n}`, 'class-static-abstract');
  has(`${head}interface A {\n - run()\n}`, 'class-iface-visibility');
  lacks(`${head}interface A {\n + run()\n}`, 'class-iface-visibility');
});

test('class diagram: roles and ends of relations', () => {
  const two = 'diagram uml class\nclass A {\n owner: int\n}\nclass B';
  const rel = parseDiagram(`${two}\nA "1 : boss" --> "0..* : - items" B`).relations[0];
  assert.deepEqual([rel.fromMult, rel.fromRole, rel.toMult, rel.toRole], ['1', 'boss', '0..*', '- items']);
  has(`${two}\nA "1 : 9x" --> B`, 'class-role');
  lacks(`${two}\nA "1 : boss" --> B`, 'class-role');
  has(`${two}\nA "1" ..> B`, 'class-end-on-nonassoc');
  has(`${two}\nA --|> "x : r" B`, 'class-end-on-nonassoc');
  lacks(`${two}\nA --|> B`, 'class-end-on-nonassoc');
  has(`${two}\nA --> "1 : owner" B`, 'class-role-dup');
  has(`${two}\nA --> "1 : item" B\nA --> "1 : item" B`, 'class-role-dup');
  lacks(`${two}\nA --> "1 : item" B\nA --> "1 : other" B\nB --> "1: pal" A`, 'class-role-dup');
});

test('class diagram: SVG and exports show modifiers, stereotypes and roles', () => {
  const source =
    'diagram uml class\nabstract class A <<entity>> {\n {static} + n: int\n {abstract} + run()\n}\ninterface I\nclass B\nB "1 : b" --|> I\nA "1 : who" --> "0..* : items" B : has';
  const svg = renderNotation(parseDiagram(source));
  assert.match(svg, /text-decoration="underline"/);
  assert.match(svg, /font-style="italic"/);
  assert.match(svg, /«abstract, entity»/);
  assert.match(svg, /items 0\.\.\*/);
  const dot = NOTATIONS['uml-class'].generators.graphviz(parseDiagram(source));
  assert.match(dot, /<U>\+n: int<\/U>/);
  assert.match(dot, /<I>\+run\(\)<\/I>/);
  assert.match(dot, /headlabel="items 0\.\.\*"/);
  assert.match(exportText(source, 'plantuml').text, /\{static\} \+n: int/);
  assert.match(exportText(source, 'plantuml').text, /\{abstract\} \+run\(\)/);
  const mermaid = exportText(source, 'mermaid').text;
  assert.match(mermaid, /\+int n\$/);
  assert.match(mermaid, /\+run\(\)\*/);
  assert.match(mermaid, /<<entity>>/);
});

test('IDEF0 by FIPS 183: box numbers, the first box A1 and reserved words as names', () => {
  const box = (id, name = 'Ship', port = 'Parcel') => `box ${id} "${name}" {\n input: ${port}\n control: Rule\n output: Result\n}`;
  has(`diagram idef0\n${box('A7')}`, 'idef0-id');
  has(`diagram idef0\n${box('A4')}\n${box('A5')}\n${box('A6')}`, 'idef0-first-box');
  const ok = `diagram idef0\n${box('A1')}\n${box('A2')}\n${box('A3')}`;
  lacks(ok, 'idef0-first-box');
  lacks(ok, 'idef0-id');
  lacks(`diagram idef0\n${box('A-0')}`, 'idef0-first-box');
  has(`diagram idef0\n${box('A1', 'Function')}`, 'idef0-forbidden-name');
  has(`diagram idef0\n${box('A1', 'Ship', 'Input')}`, 'idef0-forbidden-name');
  lacks(`diagram idef0\n${box('A1', 'Process orders')}`, 'idef0-forbidden-name');
  assert.equal(ruleOf('idef0-forbidden-name').source.verified, true);
  assert.equal(ruleOf('idef0-first-box').source.origin, 'standard');
});

test('activity diagram: fork, join, start and decision by UML 2.5.1', () => {
  const head = 'diagram uml activity\nstart s\n';
  const two = 'action a\naction b\nend e\n';
  has(`${head}fork f\n${two}flow s -> f\nflow f -> a "x"\nflow f -> b\nflow a -> e\nflow b -> e`, 'activity-fork-guard');
  lacks(`${head}fork f\n${two}flow s -> f\nflow f -> a\nflow f -> b\nflow a -> e\nflow b -> e`, 'activity-fork-guard');
  has(`${head}start t\nfork f\naction a\nend e\nflow s -> f\nflow t -> f\nflow f -> a\nflow a -> e`, 'activity-fork-inputs');
  has(`${head}join j\naction a\naction b\nend e\nflow s -> j\nflow j -> a\nflow j -> b\nflow a -> e\nflow b -> e`, 'activity-join-outputs');
  has(`${head}${two}flow s -> a\nflow s -> b\nflow a -> e\nflow b -> e`, 'activity-start-branch');
  const decision = (x, y) => `${head}decision d\n${two}flow s -> d\nflow d -> a${x}\nflow d -> b${y}\nflow a -> e\nflow b -> e`;
  has(decision(' "yes"', ' "no"'), 'activity-no-else');
  lacks(decision(' "yes"', ''), 'activity-no-else');
  lacks(decision(' "yes"', ' "[else]"'), 'activity-no-else');
  lacks(decision(' "yes"', ' "иначе"'), 'activity-no-else');
});

test('state diagram: choice without [else], repeated state names', () => {
  const choice = (x, y) =>
    `diagram uml state\ninitial i\nchoice c\nstate a\nstate b\nfinal f\ntransition i -> c\ntransition c -> a${x}\ntransition c -> b${y}\ntransition a -> f\ntransition b -> f`;
  has(choice(' "x > 0"', ' "x < 0"'), 'state-choice-else');
  lacks(choice(' "x > 0"', ' "else"'), 'state-choice-else');
  lacks(choice(' "x > 0"', ''), 'state-choice-else');
  const names = (second) =>
    `diagram uml state\ninitial i\nstate a "Idle"\nstate b "${second}"\nfinal f\ntransition i -> a\ntransition a -> b\ntransition b -> f`;
  has(names('idle'), 'state-duplicate-name');
  lacks(names('Busy'), 'state-duplicate-name');
});
