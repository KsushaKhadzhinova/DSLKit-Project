import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDiagram, NOTATIONS } from '../../site/js/notations/index.js';
import { TEMPLATES } from '../../site/js/notations/templates.js';
import { RULES } from '../../site/js/notations/rules.js';

const HEAD = 'diagram uml sequence "T"\nparticipant A\nparticipant B\nparticipant C\n';
const parse = (body) => parseDiagram(HEAD + body);
const codes = (model) => model.problems.map((item) => item.code);
const entry = NOTATIONS['uml-sequence'];

test('the template is clean and draws fragments, a creation, a destruction and activations', () => {
  const model = parseDiagram(TEMPLATES['uml-sequence']);
  assert.deepEqual(model.problems, []);
  assert.equal(model.fragments.length, 2);
  assert.deepEqual(model.fragments.map((item) => item.kind).sort(), ['alt', 'loop']);
  const svg = entry.render(model);
  assert.match(svg, /notation__fragment/);
  assert.match(svg, /data-kind="alt"/);
  assert.match(svg, /notation__activation/);
  assert.match(svg, /«create»/);
  assert.match(svg, /payment accepted/);
  assert.ok(!svg.includes('&quot;payment'));
});

test('every sequence rule names the element of the standard in the doc and has the origin method', () => {
  [...RULES.values()]
    .filter((rule) => rule.id.startsWith('seq-'))
    .forEach((rule) => {
      assert.equal(rule.source.origin, 'method', rule.id);
      assert.match(rule.source.doc, /Interactions/, rule.id);
    });
});

test('fragments: nesting, operands and rows', () => {
  const model = parse('par\n  A -> B : x\nand\n  A -> C : y\nend\nopt "ok"\n  alt "a"\n    A -> B : 1\n  else\n    B -> C : 2\n  end\nend');
  assert.deepEqual(model.problems, []);
  assert.equal(model.fragments.length, 3);
  const par = model.fragments.find((item) => item.kind === 'par');
  assert.equal(par.operands.length, 2);
  assert.equal(entry.render(model).match(/notation__fragment/g).length, 3);
});

test('fragment faults', () => {
  assert.ok(codes(parse('alt "x"\nA -> B : m\nelse\nB -> A : n')).includes('seq-fragment-open'));
  assert.ok(codes(parse('end')).includes('seq-fragment-stray'));
  assert.ok(codes(parse('opt "x"\nA -> B : m\nelse "y"\nend')).includes('seq-operand-kind'));
  assert.ok(codes(parse('else')).includes('seq-operand-kind'));
  assert.ok(codes(parse('alt "x"\nA -> B : m\nand\nend')).includes('seq-operand-kind'));
  assert.ok(codes(parse('alt "x"\nA -> B : m\nend')).includes('seq-alt-operands'));
  assert.ok(codes(parse('opt "x"\nend')).includes('seq-fragment-empty'));
  assert.ok(codes(parse('loop\nA -> B : m\nend')).includes('seq-guard-missing'));
  assert.ok(!codes(parse('par\nA -> B : m\nend')).includes('seq-guard-missing'));
  assert.ok(!codes(parse('opt unquoted guard\nA -> B : m\nend')).includes('seq-guard-missing'));
});

test('creation and destruction', () => {
  const ok = parse('A -> B : hi\ncreate C\nA -> C : make\nC --> A : done\ndestroy C');
  assert.deepEqual(
    ok.problems.filter((item) => item.severity === 'error'),
    [],
  );
  assert.equal(ok.messages[1].create, true);
  const svg = entry.render(ok);
  assert.match(svg, /«create»/);
  assert.match(svg, /stroke-width="2"/);
  assert.ok(codes(parse('create C\nA -> B : x')).includes('seq-create-target'));
  assert.ok(codes(parse('create C')).includes('seq-create-target'));
  assert.ok(codes(parse('create C\ncreate B\nA -> B : x')).includes('seq-create-target'));
  assert.ok(codes(parse('create C\ncreate C\nA -> C : x')).includes('seq-create-twice'));
  assert.ok(codes(parse('create C\nA -> B : x\nA -> C : y')).includes('seq-create-target'));
  assert.ok(codes(parse('A -> C : early\ncreate C\nA -> C : make')).includes('seq-before-create'));
  assert.ok(codes(parse('destroy C\nA -> C : late')).includes('seq-after-destroy'));
  assert.ok(codes(parse('destroy C\nC -> A : late')).includes('seq-after-destroy'));
  assert.ok(codes(parse('destroy C\ndestroy C')).includes('seq-after-destroy'));
  assert.ok(codes(parse('create Z')).includes('unknown-ref'));
  assert.ok(codes(parse('destroy Z')).includes('unknown-ref'));
  assert.ok(codes(parse('A -> Z : x')).includes('unknown-ref'));
});

test('activations: from calls with replies and explicit ones', () => {
  const auto = parse('A -> B : call\nB --> A : back\nA -> A : self\nA ->> B : fire');
  assert.deepEqual(auto.activations, [{ id: 'B', from: 0, to: 1 }]);
  const explicit = parse('A -> B : go\nactivate B\nB -> C : more\nactivate B\nB -> C : again\ndeactivate B\ndeactivate B');
  assert.equal(explicit.activations.length, 2);
  assert.equal(explicit.problems.filter((item) => item.severity === 'error').length, 0);
  assert.ok(codes(parse('A -> B : x\ndeactivate B')).includes('seq-activation'));
  assert.ok(codes(parse('A -> B : x\nactivate B')).includes('seq-activation-open'));
  assert.ok(codes(parse('activate Z')).includes('unknown-ref'));
  const nested = parse('A -> B : x\nB -> C : y\nactivate C\nactivate C\nB -> C : z\ndeactivate C\ndeactivate C\nC --> B : r\nB --> A : q');
  assert.match(entry.render(nested), /notation__activation/);
});

test('a reply without a call and silent participants are still reported', () => {
  assert.ok(codes(parse('A --> B : r')).includes('seq-return'));
  assert.ok(codes(parse('A -> B : x')).includes('isolated'));
  assert.ok(codes(parse('what is this')).includes('syntax'));
  assert.ok(codes(parse('participant A')).includes('duplicate'));
});

test('generators write fragments, creation and destruction', () => {
  const model = parseDiagram(TEMPLATES['uml-sequence']);
  const mermaid = entry.generators.mermaid(model);
  assert.match(mermaid, /alt payment accepted/);
  assert.match(mermaid, /else payment declined/);
  assert.match(mermaid, /create participant pCourier as Courier/);
  assert.match(mermaid, /destroy pCourier/);
  assert.ok(!/participant pCourier as Courier\n {2}actor/.test(mermaid));
  const plant = entry.generators.plantuml(model);
  assert.match(plant, /^alt payment accepted$/m);
  assert.match(plant, /^else payment declined$/m);
  assert.match(plant, /^create pCourier$/m);
  assert.match(plant, /^destroy pCourier$/m);
  assert.match(plant, /^end$/m);
  const par = parse('par\nA -> B : x\nand "second"\nA -> C : y\nend');
  assert.match(entry.generators.mermaid(par), /\n {2}and second/);
  assert.match(entry.generators.plantuml(par), /^else second$/m);
  assert.match(entry.generators.plantuml(par), /^par$/m);
});

test('an empty diagram and self messages inside a fragment still draw', () => {
  assert.match(entry.render(parseDiagram('diagram uml sequence')), /<svg/);
  const model = parse('opt "x"\nA -> A : self\nend\nloop "empty"\nend');
  assert.match(entry.render(model), /data-kind="opt"/);
});

test('a created lifeline to the left, a creation without text and a diagram without a title', () => {
  const model = parseDiagram('diagram uml sequence\nparticipant A\nparticipant B\ncreate A\nB -> A');
  assert.deepEqual(
    model.problems.filter((item) => item.severity === 'error'),
    [],
  );
  assert.match(entry.render(model), /«create»<\/text>/);
  assert.ok(!entry.generators.plantuml(model).includes('title'));
});

test('import reads fragments, creation, destruction and activation from both languages', async () => {
  const { importDiagram } = await import('../../site/js/utils/import-diagram.js');
  const mermaid = importDiagram(
    'sequenceDiagram\nparticipant A\nparticipant B\nA->>B: hi\nalt ok\nB-->>A: yes\nelse no\nB-)A: no\nend\npar one\nA->>B: x\nand two\nA->>B: y\nend\nloop\nA->>B: z\nend\nend\ncreate participant C as Cat\nA->>C: make\nactivate C\ndeactivate C\ndestroy C\nelse\nrubbish',
  );
  assert.deepEqual(mermaid.skipped, ['else', 'rubbish']);
  const dsl = mermaid.dsl;
  ['alt "ok"', 'else "no"', 'par "one"', 'and "two"', '\nloop\n', 'create C', 'activate C', 'deactivate C', 'destroy C'].forEach((part) =>
    assert.ok(dsl.includes(part), part),
  );
  assert.deepEqual(
    parseDiagram(dsl).problems.filter((item) => item.severity === 'error'),
    [],
  );
  const plant = importDiagram(
    '@startuml\nparticipant A\nparticipant B\nopt maybe\nA -> B : x\nend\nalt a\nA -> B : y\nelse\nA -> B : z\nend\nactivate Z\nactivate "New one"\n@enduml',
  );
  assert.ok(plant.dsl.includes('opt "maybe"') && plant.dsl.includes('\nelse\n') && plant.dsl.includes('activate Z'));
  assert.ok(plant.dsl.includes('participant Z'));
});
