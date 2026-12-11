import test from 'node:test';
import assert from 'node:assert/strict';
import { exportText } from '../../site/js/export/text-formats.js';
import { formatProblem, NOTATION_KEYS, parseDiagram, TEMPLATE_LANGS, templateFor } from '../../site/js/notations/index.js';
import { importDiagram } from '../../site/js/utils/import-diagram.js';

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
