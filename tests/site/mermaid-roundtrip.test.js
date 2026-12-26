import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NOTATIONS, TEMPLATES, parseDiagram } from '../../site/js/notations/index.js';
import { importDiagram } from '../../site/js/utils/import-diagram.js';

const roundTrip = (source) => {
  const before = parseDiagram(source);
  const key = before.notation;
  const text = NOTATIONS[key].generators.mermaid(before);
  const result = importDiagram(text);
  assert.equal(result.ok, true, text);
  const after = parseDiagram(result.dsl);
  assert.deepEqual(
    after.problems.filter((item) => item.severity === 'error'),
    [],
    result.dsl,
  );
  return { before, after, result };
};
const shape = (model) => ({
  notation: model.notation,
  title: model.title,
  nodes: model.nodes.map((node) => [node.id, node.kind, node.label]),
  edges: model.edges.map((edge) => [edge.from, edge.to, edge.kind, edge.label]),
});

const CASES = {
  bpmn: `diagram bpmn "Обработка заказа"
start s "Заказ получен"
task t1 "Проверить заказ"
exclusive g "Всё в порядке?"
parallel p
inclusive i
intermediate m "Ждём"
end e "Готово"
flow s -> t1
flow t1 -> g
flow g -> p "да"
flow p -> i
flow i -> m
flow m -> e
flow g -> e "нет"`,
  dfd: `diagram dfd "Поток данных"
entity клиент "Клиент"
process p1 "Принять заказ"
store d1 "Заказы"
flow клиент -> p1 "заказ"
flow p1 -> d1 "запись"`,
  gost: `diagram gost "Алгоритм"
start s "Начало"
process a "Ввод"
decision d "x > 0?"
io o "Вывод"
end e "Конец"
flow s -> a
flow a -> d
flow d -> o "да"
flow d -> e "нет"
flow o -> e`,
  'uml-activity': `diagram uml activity "Действия"
start s
action a "Сделать"
decision d "Ок?"
fork f
join j
end e
flow s -> a
flow a -> d
flow d -> f "да"
flow f -> j
flow j -> e
flow d -> e "нет"`,
};

for (const [key, source] of Object.entries(CASES)) {
  test(`${key}: title and kinds of nodes survive a Mermaid round trip`, () => {
    const { before, after } = roundTrip(source);
    assert.deepEqual(shape(after), shape(before));
    assert.notEqual(before.title, '');
  });
}

test('idef3 and every template of a graph notation keep their kinds', () => {
  const keys = Object.keys(TEMPLATES).filter((key) => NOTATIONS[key]?.nodes && NOTATIONS[key].generators.mermaid);
  assert.ok(keys.includes('idef3'));
  keys.forEach((key) => {
    const before = parseDiagram(TEMPLATES[key]);
    const text = NOTATIONS[before.notation].generators.mermaid(before);
    if (!text.startsWith('flowchart')) return;
    const result = importDiagram(text);
    assert.equal(result.ok, true, key);
    const after = parseDiagram(result.dsl);
    assert.equal(after.notation, before.notation, key);
    assert.deepEqual(
      after.nodes.map((node) => [node.id, node.kind]),
      before.nodes.map((node) => [node.id, node.kind]),
      key,
    );
    assert.equal(after.title, before.title, key);
  });
});

test('a colour and an id with a dash survive', () => {
  const { after } = roundTrip('diagram bpmn "Цвет"\nstart a-1 "Старт" color=#ff8800\nend b.2 "Конец"\nflow a-1 -> b.2');
  assert.equal(after.nodes[0].id, 'a-1');
  assert.equal(after.nodes[0].attrs.color, '#ff8800');
});

test('a damaged or foreign dslkit comment falls back to the plain graph', () => {
  const bad = [
    '%% dslkit {not json}',
    '%% dslkit {"notation":"nope","nodes":{},"edges":[]}',
    '%% dslkit {"notation":"bpmn","nodes":{"n0":{"id":"a","word":"evil"}},"edges":[]}',
    '%% dslkit {"notation":"bpmn","nodes":{"n0":{"id":"a b","word":"task"}},"edges":[]}',
    '%% dslkit {"notation":"bpmn","nodes":{"n0":{"id":"a","word":"task"}},"edges":["evil"]}',
    '%% dslkit {"notation":"bpmn","nodes":null,"edges":[]}',
    '%% dslkit {"notation":"bpmn","nodes":{"n0":{"id":"a","word":"task"}},"edges":["flow"]}',
    '%% dslkit null',
    '%% dslkit {"notation":"__proto__","nodes":{},"edges":[]}',
  ];
  bad.forEach((line) => {
    const result = importDiagram(`flowchart LR\n  ${line}\n  n0("A")\n  n1("B")\n  n0 --> n1`);
    assert.equal(result.ok, true, line);
    assert.ok(result.dsl.startsWith('diagram graph'), line);
  });
});

test('a bad colour in the comment is dropped, a missing title gets the default', () => {
  const line = '%% dslkit {"notation":"bpmn","nodes":{"n0":{"id":"a","word":"task","color":"red\\" x"}},"edges":[]}';
  const result = importDiagram(`flowchart LR\n  ${line}\n  n0("A")`);
  assert.equal(result.dsl, 'diagram bpmn "Imported flowchart"\ntask a "A"');
});

test('Cyrillic is kept by the class, ER and sequence exports', () => {
  const cls = parseDiagram('diagram uml class "Тест"\nclass Клиент {\n  +имя: Строка\n}\nclass Заказ\nКлиент --> Заказ : владеет');
  const classText = NOTATIONS['uml-class'].generators.mermaid(cls);
  ['Клиент', 'Заказ', 'Строка', 'имя', 'владеет'].forEach((word) => assert.ok(classText.includes(word), word));
  assert.ok(!/class _+\[/.test(classText));
  const er = parseDiagram('diagram erd "Т"\nentity Клиент {\n  код: цел pk\n  имя: текст\n}\nentity Заказ {\n  код: цел pk\n}');
  const erText = NOTATIONS.erd.generators.mermaid(er);
  ['Клиент', 'Заказ', 'код', 'цел', 'имя', 'текст'].forEach((word) => assert.ok(erText.includes(word), word));
  const seq = parseDiagram('diagram uml sequence "Т"\nparticipant Клиент\nparticipant Банк\nКлиент -> Банк : запрос\nБанк --> Клиент : ответ');
  const seqText = NOTATIONS['uml-sequence'].generators.mermaid(seq);
  const back = importDiagram(seqText);
  assert.equal(back.ok, true);
  const after = parseDiagram(back.dsl);
  assert.deepEqual(
    after.participants.map((item) => item.label),
    ['Клиент', 'Банк'],
  );
  assert.deepEqual(
    after.messages.map((item) => item.text),
    ['запрос', 'ответ'],
  );
});

test('odd values in the comment are ignored: a title that is not text, an empty node, a node without a label', () => {
  const line = '%% dslkit {"notation":"bpmn","title":5,"nodes":{"n0":{"id":"a","word":"task"}},"edges":[]}';
  assert.equal(importDiagram(`flowchart LR\n  ${line}\n  n0`).dsl, 'diagram bpmn "Imported flowchart"\ntask a "a"');
  const empty = importDiagram('flowchart LR\n  %% dslkit {"notation":"bpmn","nodes":{"n0":null},"edges":[]}\n  n0("A")');
  assert.ok(empty.dsl.startsWith('diagram graph'));
});
