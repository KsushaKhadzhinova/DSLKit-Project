import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NOTATIONS, TEMPLATES, TEMPLATES_RU, parseDiagram, renderNotation } from '../../site/js/notations/index.js';
import { addElement, connectElements, gate, kindName, linksFor, nextId, paletteFor, removeElement, renameId } from '../../site/js/utils/palette.js';

test('every notation gets a palette from its own statements, and an unknown one gets none', () => {
  assert.deepEqual(
    paletteFor('dfd').map((item) => item.keyword),
    ['entity', 'process', 'store'],
  );
  assert.equal(paletteFor('idef0')[0].label[0], 'Блок функции');
  assert.equal(paletteFor('uml-class').length, 3);
  assert.deepEqual(paletteFor('unknown'), []);
  assert.equal(paletteFor('gost').find((item) => item.keyword === 'offpage').label[1], 'Off-page connector');
  assert.deepEqual(kindName('zzz', 'ru'), 'zzz');
  Object.keys(NOTATIONS).forEach((key) => assert.ok(paletteFor(key).length >= 1, key));
});

test('links of a notation: its own statements or the edges of its spec', () => {
  assert.equal(linksFor('idef0')[0].make('A1', 'A2'), 'arrow A1.output -> A2.input');
  assert.equal(linksFor('erd')[0].make('A', 'B'), 'relationship A 1:N B');
  assert.equal(linksFor('graph')[0].make('A', 'B', ''), 'edge A -- B');
  assert.equal(linksFor('dfd')[0].make('a', 'b', '', 'en'), 'flow a -> b');
  assert.deepEqual(linksFor('unknown'), []);
  assert.equal(linksFor('uml-class').length, 6);
  assert.equal(linksFor('uml-sequence')[0].make('A', 'B'), 'A -> B : message');
  assert.deepEqual(linksFor('uml-timing'), []);
});

test('a new identifier is the first one that no line uses', () => {
  assert.equal(nextId('box A1 "x" {\nbox A2 "y" {', 'A'), 'A3');
  assert.equal(nextId('arrow A1.output -> A2.input', 'A'), 'A3');
  assert.equal(nextId('', 'E'), 'E1');
  assert.equal(nextId('process P1 "x"\nprocess P3 "y"', 'P'), 'P2');
});

test('an element is added to the end, with a place when the drawing can keep one', () => {
  const dfd = paletteFor('dfd')[1];
  const placed = addElement(TEMPLATES.dfd, 'dfd', dfd, { x: 300, y: 200 });
  assert.match(placed.code, /process P1 "Process" pos=300x200$/);
  assert.equal(placed.id, 'P1');
  assert.ok(!addElement(TEMPLATES.dfd, 'dfd', dfd, null).code.includes('pos='));
  const seq = addElement(TEMPLATES['uml-sequence'], 'uml-sequence', paletteFor('uml-sequence')[1], { x: 1, y: 2 });
  assert.ok(!seq.code.includes('pos='));
  const box = addElement(TEMPLATES.idef0, 'idef0', paletteFor('idef0')[0], { x: 400, y: 300 });
  assert.match(box.code, /box A4 "A4 function" pos=400x300 \{/);
  assert.equal(addElement('', 'dfd', dfd, null).code, '\nprocess P1 "Process"');
});

test('a port is made for the first part or classifier of the code', () => {
  const port = paletteFor('uml-composite').find((item) => item.keyword === 'port');
  assert.match(addElement(TEMPLATES['uml-composite'], 'uml-composite', port, null).code, /port P5 "Port" of=\S+/);
  assert.match(addElement('diagram uml composite "T"', 'uml-composite', port, null).code, /of=P1$/);
});

test('connecting writes the statement of the notation', () => {
  assert.equal(connectElements('code\n', linksFor('dfd')[0], 'a', 'b'), 'code\nflow a -> b');
});

test('the gate refuses a new error, tolerates unfinished work and old errors', () => {
  const before = TEMPLATES.dfd;
  const wrong = connectElements(before, linksFor('dfd')[0], 'Customer', 'Bank');
  const refused = gate(before, wrong);
  assert.equal(refused.ok, false);
  assert.match(refused.message, /не касается процесса/);
  assert.equal(refused.problem.code, 'dfd-no-process');
  assert.match(gate(before, wrong, 'en').message, /touches no process/);
  const unfinished = addElement(before, 'dfd', paletteFor('dfd')[1], null).code;
  assert.deepEqual(gate(before, unfinished), { ok: true, message: '', problem: null });
  const brokenBefore = `${before}\nflow Customer -> Bank "old"`;
  assert.equal(gate(brokenBefore, `${brokenBefore}\nprocess P9 "ok"`).ok, true);
  assert.equal(gate(brokenBefore, `${brokenBefore}\nflow Bank -> Customer "new"`).ok, false);
});

test('an element of every notation can be added without a new hard error', () => {
  const hard = new Set(['flow-multi-start', 'mm-root', 'wbs-top']);
  Object.keys(NOTATIONS).forEach((key) => {
    paletteFor(key).forEach((item) => {
      const next = addElement(TEMPLATES[key], key, item, { x: 300, y: 200 }).code;
      const verdict = gate(TEMPLATES[key], next);
      assert.ok(verdict.ok || hard.has(verdict.problem.code), `${key} ${item.keyword}: ${verdict.message}`);
      assert.ok(
        parseDiagram(next).problems.every((problem) => problem.code !== 'syntax' && problem.code !== 'syntax-short'),
        `${key} ${item.keyword} syntax`,
      );
    });
  });
});

test('every link of every notation writes one statement that names both ends', () => {
  Object.keys(NOTATIONS).forEach((key) => {
    linksFor(key).forEach((link) => {
      const line = link.make('a1', 'b2', '', 'en');
      assert.ok(line.includes('a1') && line.includes('b2'), `${key} ${link.id}`);
    });
  });
});

test('a place that is not a number is dropped and the element is still added', () => {
  const result = addElement(TEMPLATES.dfd, 'dfd', paletteFor('dfd')[1], { x: Number.NaN, y: 1 });
  assert.ok(result.code.endsWith('process P1 "Process"'));
});

test('removing an element takes its block and every link that touches it', () => {
  const box = removeElement(TEMPLATES.idef0, 'A2');
  assert.equal(box.links, 2);
  assert.ok(!box.code.includes('A2'));
  assert.ok(box.code.includes('box A1') && box.code.includes('box A3'));
  assert.deepEqual(
    parseDiagram(box.code).problems.filter((item) => item.severity === 'error'),
    [],
  );
  const process = removeElement(TEMPLATES.dfd, '2');
  assert.equal(process.links, 4);
  assert.ok(process.code.includes('Customer') && !process.code.includes('process 2'));
  assert.equal(removeElement(TEMPLATES.erd, 'Customer').links, 2);
  assert.equal(removeElement(TEMPLATES['uml-class'], 'Customer').links, 2);
  assert.equal(removeElement(TEMPLATES['uml-sequence'], 'Shop').links, 8);
});

test('removing keeps comments and quoted words, and reports an unknown element', () => {
  const code = ['diagram dfd "T"', '// flow a -> b mentions a', 'entity a "flow a -> b"', 'entity b', 'process 1 "p"', 'flow a -> 1 "x"', 'flow 1 -> b'].join(
    '\n',
  );
  const result = removeElement(code, 'a');
  assert.equal(result.links, 1);
  assert.ok(result.code.includes('// flow a -> b mentions a'));
  assert.ok(!result.code.includes('entity a'));
  assert.equal(removeElement(code, 'nope'), null);
  const open = removeElement(['diagram erd "T"', 'entity A {', '  id: int pk'].join('\n'), 'A');
  assert.equal(open.code, 'diagram erd "T"');
  assert.equal(removeElement('entity X.Y', 'X.Y').code, '');
});

test('removing keeps the messages that only mention the name in their text, and removes the ones that join it', () => {
  const code = ['actor user', 'participant api', 'participant db', 'api -> db : load user', 'user -> api : go'].join('\n');
  const result = removeElement(code, 'user');
  assert.equal(result.links, 1);
  assert.equal(result.code, 'participant api\nparticipant db\napi -> db : load user');
  const tight = removeElement('actor user\nparticipant api\napi->api:load user\nuser->api:go', 'user');
  assert.equal(tight.links, 1);
  assert.equal(tight.code, 'participant api\napi->api:load user');
  assert.equal(removeElement('vertex a-b\nvertex a\nedge a-b -- c', 'a').links, 0);
  assert.equal(removeElement('vertex a\nedge a--b', 'a').links, 1);
  assert.equal(renameId('actor user\nuser->api:ask user', 'user', 'buyer'), 'actor buyer\nbuyer->api:ask user');
  assert.equal(removeElement('entity A\nentity B\nrelationship A 1:N B', 'B').links, 1);
});

const HARD = new Set(['flow-multi-start', 'mm-root', 'wbs-top']);
const COUNTS = {
  idef0: 2,
  idef1: 1,
  idef1x: 1,
  idef3: 5,
  idef4: 1,
  idef5: 3,
  dfd: 3,
  erd: 1,
  bpmn: 9,
  petri: 2,
  gost: 26,
  graph: 1,
  dag: 1,
  'uml-class': 3,
  'uml-object': 1,
  'uml-component': 2,
  'uml-composite': 3,
  'uml-deployment': 4,
  'uml-package': 2,
  'uml-profile': 3,
  'uml-usecase': 2,
  'uml-activity': 7,
  'uml-state': 4,
  'uml-sequence': 2,
  'uml-communication': 1,
  'uml-timing': 1,
  'uml-overview': 7,
  mindmap: 2,
  orgchart: 2,
  nodetree: 2,
  c4: 9,
  network: 6,
  decision: 3,
  epc: 5,
  pert: 2,
  raci: 2,
  archimate: 13,
  wbs: 3,
  gantt: 3,
  bsc: 2,
};

test('the palette of every one of the 39 notations has the expected number of cards, each with a Russian and an English name', () => {
  assert.deepEqual(Object.keys(COUNTS).sort(), Object.keys(NOTATIONS).sort());
  Object.entries(COUNTS).forEach(([key, count]) => {
    const items = paletteFor(key);
    assert.equal(items.length, count, key);
    items.forEach((item) => {
      assert.ok(item.label[0] && item.label[1], `${key} ${item.keyword} label`);
    });
  });
});

test('every card writes valid DSL in both languages that the canvas draws', () => {
  Object.keys(NOTATIONS).forEach((key) => {
    ['ru', 'en'].forEach((lang) => {
      const base = lang === 'ru' ? TEMPLATES_RU[key] : TEMPLATES[key];
      paletteFor(key, lang).forEach((item) => {
        const added = addElement(base, key, item, null);
        const model = parseDiagram(added.code);
        assert.ok(
          model.problems.every((problem) => problem.code !== 'syntax' && problem.code !== 'syntax-short'),
          `${key} ${lang} ${item.keyword} syntax`,
        );
        assert.ok(gate(base, added.code, lang).ok || HARD.has(gate(base, added.code, lang).problem.code), `${key} ${lang} ${item.keyword} gate`);
        const svg = renderNotation(model);
        assert.match(svg, /<svg/, `${key} ${lang} ${item.keyword} render`);
        assert.ok(svg.includes(added.id) || key === 'uml-sequence' || key === 'uml-timing' || key === 'idef0', `${key} ${item.keyword} ${added.id} drawn`);
      });
    });
  });
});

test('a decision branch made on the board always carries an answer and passes the gate', () => {
  const tree = TEMPLATES.decision;
  const fresh = addElement(
    tree,
    'decision',
    paletteFor('decision').find((item) => item.keyword === 'outcome'),
    null,
  );
  const answer = linksFor('decision')[0];
  const linked = connectElements(fresh.code, answer, 'q1', fresh.id, 'en');
  assert.match(linked, new RegExp(`answer q1 -> ${fresh.id} "Answer 3"`));
  assert.equal(gate(fresh.code, linked, 'en').ok, true);
  assert.match(connectElements('question q "Q?"\noutcome a "A"', answer, 'q', 'a', 'ru'), /answer q -> a "Да"/);
  assert.match(connectElements('question q "Q?"\nanswer q -> a "Да"\noutcome b "B"', answer, 'q', 'b', 'ru'), /answer q -> b "Нет"/);

  const flow = linksFor('gost')[0];
  const chart = 'start s "Start"\ndecision d "Ok?"\nprocess p "Do"\nprocess r "Redo"\nend e "End"';
  const first = connectElements(chart, flow, 'd', 'p', 'en');
  assert.match(first, /flow d -> p "Yes"$/);
  assert.match(connectElements(first, flow, 'd', 'r', 'en'), /flow d -> r "No"$/);
  assert.match(connectElements(chart, flow, 'p', 'r', 'en'), /flow p -> r$/);
});

test('a link of a graph follows its direction', () => {
  const edge = linksFor('graph')[0];
  assert.equal(edge.make('A', 'B', 'mode directed\nvertex A'), 'edge A -> B');
  assert.equal(edge.make('A', 'B', 'mode undirected\nvertex A'), 'edge A -- B');
  assert.equal(edge.make('A', 'B', 'vertex A\nedge A -> B'), 'edge A -> B');
  assert.equal(edge.make('A', 'B', 'vertex A'), 'edge A -- B');
  const directed = 'mode directed\nvertex A\nvertex B';
  assert.equal(gate(directed, connectElements(directed, edge, 'A', 'B')).ok, true);
});

test('a new identifier never differs from a used one only in case', () => {
  assert.equal(nextId('object o1 "x"', 'O'), 'O2');
  assert.equal(nextId('task T1 "x"\ntask t2 "y"', 't'), 't3');
  Object.keys(NOTATIONS).forEach((key) =>
    paletteFor(key).forEach((item) => {
      const { code } = addElement(TEMPLATES[key], key, item);
      const clash = parseDiagram(code).problems.filter((problem) => problem.code === 'strict-id-case');
      assert.deepEqual(clash, [], `${key} ${item.keyword}`);
    }),
  );
});

const errorCodes = (code) =>
  parseDiagram(code)
    .problems.filter((problem) => problem.severity === 'error')
    .map((problem) => problem.code);

test('removing an element takes along what hangs on it, or is refused with the reason', () => {
  // UML composite: the parts and ports inside a classifier go with it, no unknown-ref is left.
  const composite = removeElement(TEMPLATES['uml-composite'], 'car');
  assert.deepEqual(composite.removed.slice(0, 2), ['car', 'engine']);
  assert.ok(['gearbox', 'wheel', 'p1', 'p4'].every((id) => composite.removed.includes(id)));
  assert.ok(!errorCodes(composite.code).includes('unknown-ref'));
  assert.equal(removeElement(TEMPLATES['uml-composite'], 'engine').removed.join(), 'engine,p1');
  // UML timing: the events of a lifeline go with it.
  const timing = removeElement(TEMPLATES['uml-timing'], 'light');
  assert.ok(!/^at \S+ light /m.test(timing.code));
  assert.equal(timing.links, 4);
  assert.deepEqual(errorCodes(timing.code), []);
  // Gantt: the tasks of a removed group stay, only the group mark goes.
  const gantt = removeElement(TEMPLATES.gantt, 'prep');
  assert.match(gantt.code, /task design "Design" days=5 done=100$/m);
  assert.ok(!errorCodes(gantt.code).includes('gantt-unknown-group'));
  // Mind map: a root with topics is refused, a lone root goes.
  const mind = removeElement(TEMPLATES.mindmap, 'r');
  assert.equal(mind.blocked, 'root');
  assert.ok(mind.ids.includes('server'));
  assert.equal(removeElement('diagram mindmap "x"\nroot r "R"', 'r').removed.join(), 'r');
  // IDEF1X: the parent of an identifying relationship is refused, the child and a free parent go.
  const parent = removeElement(TEMPLATES.idef1x, 'Order');
  assert.deepEqual([parent.blocked, parent.ids], ['parent', ['OrderLine']]);
  assert.ok(!errorCodes(removeElement(TEMPLATES.idef1x, 'OrderLine').code).includes('idef1x-dependent-orphan'));
  assert.equal(removeElement(TEMPLATES.idef1x, 'Customer').blocked, undefined);
  assert.equal(removeElement(TEMPLATES.idef1x, 'nobody'), null);
});

test('no template gets a dangling reference after the removal of any of its elements', () => {
  const dangling = /unknown|orphan|root|group|ref/;
  Object.keys(NOTATIONS).forEach((key) => {
    const base = errorCodes(TEMPLATES[key]);
    const seen = new Set();
    TEMPLATES[key].split('\n').forEach((line) => {
      const words = line.trim().split(/\s+/);
      const id = words[0] === 'abstract' ? words[2] : words[1];
      if (!id || seen.has(id)) return;
      seen.add(id);
      const result = removeElement(TEMPLATES[key], id);
      if (!result || result.blocked) return;
      const added = errorCodes(result.code).filter((code) => dangling.test(code) && !base.includes(code));
      assert.deepEqual(added, [], `${key} ${id}`);
    });
  });
});

test('an identifier is renamed in every statement, not in quoted text, comments or the text of a message', () => {
  const code = 'diagram uml class\n// Order is here\nclass Order {\n  + id: int\n}\nclass Line {\n  + order: Order\n}\nOrder --> Line "Order owns"';
  assert.equal(
    renameId(code, 'Order', 'Basket'),
    'diagram uml class\n// Order is here\nclass Basket {\n  + id: int\n}\nclass Line {\n  + order: Basket\n}\nBasket --> Line "Order owns"',
  );
  assert.equal(renameId('actor a\nparticipant b\na -> b : a calls', 'a', 'x'), 'actor x\nparticipant b\nx -> b : a calls');
  assert.equal(renameId('class Order', 'Order', 'ORDER'), 'class ORDER');
  assert.equal(renameId('class A\nclass B', 'A', 'b'), null);
  assert.equal(renameId('class A', 'A', 'two words'), null);
  assert.equal(renameId('class A', 'Z', 'Y'), null);
  assert.equal(renameId('class A', 'A', 'A'), 'class A');
  [
    ['uml-class', 'Person'],
    ['idef4', 'Vehicle'],
    ['uml-sequence', 'Customer'],
  ].forEach(([key, id]) => {
    const renamed = renameId(TEMPLATES[key], id, 'Renamed1');
    assert.ok(renamed, `${key} ${id}`);
    assert.ok(!new RegExp(`(^|[^\\w-])${id}([^\\w-]|$)`, 'm').test(renamed.replace(/"[^"]*"/g, '')), `${key} still names ${id}`);
    assert.deepEqual(errorCodes(renamed), errorCodes(TEMPLATES[key]), key);
  });
});
