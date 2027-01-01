import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generate, parseDiagram, renderNotation } from '../../site/js/notations/index.js';

const codes = (source) => parseDiagram(source).problems.map((item) => `${item.severity}:${item.code}`);
const BASE = `diagram bpmn "Claim"
start s "Claim received"
task check "Check claim"
subprocess pay "Payment"
task wait "Escalate"
end done "Closed"
end late "Escalated"
dataobject form "Claim form"
boundary timer1 "48 h" on=check type=timer
flow s -> check
flow check -> pay
flow pay -> done
flow timer1 -> wait
flow wait -> late
association form -> check`;

test('data objects, a boundary event and a sub-process give a clean diagram', () => {
  assert.deepEqual(codes(BASE), []);
  const svg = renderNotation(parseDiagram(BASE));
  assert.match(svg, />Claim form</);
  assert.match(svg, />Payment</);
  assert.match(svg, /stroke-dasharray/);
});

test('boundary events need a task or sub-process host, no incoming flow and a known type', () => {
  assert.ok(codes(BASE.replace(' on=check', '')).includes('error:bpmn-boundary-host'));
  assert.ok(codes(BASE.replace('on=check', 'on=form')).includes('error:bpmn-boundary-host'));
  assert.ok(codes(`${BASE}\nflow check -> timer1`).includes('error:bpmn-boundary-incoming'));
  assert.ok(codes(BASE.replace('type=timer', 'type=magic')).includes('warning:bpmn-boundary-type'));
  assert.ok(codes(BASE.replace('type=timer', '')).every((item) => !item.includes('boundary-type')));
});

test('a boundary event without a handler is a dead end', () => {
  assert.ok(codes(BASE.replace('flow timer1 -> wait\n', '')).some((item) => item.endsWith('flow-dead-end')));
});

test('data objects are joined by associations only', () => {
  assert.ok(codes(`${BASE}\ndataobject lone "Lone"`).includes('warning:bpmn-data-unlinked'));
  assert.ok(codes(`${BASE}\nassociation check -> pay`).includes('error:bpmn-association-ends'));
  assert.ok(codes(`${BASE}\ndataobject d2 "D2"\nassociation d2 -> form`).includes('error:bpmn-association-ends'));
  assert.ok(codes(`${BASE}\nflow form -> check`).includes('error:bpmn-data-flow'));
  assert.ok(codes(`${BASE}\nflow check -> form`).includes('error:bpmn-data-flow'));
});

test('pools keep data objects and associations out of the flow rules', () => {
  const pooled = `diagram bpmn
pool p "P"
start s "S" pool=p
task t "T" pool=p
end e "E" pool=p
dataobject d "D" pool=p
flow s -> t
flow t -> e
association d -> t`;
  assert.deepEqual(codes(pooled), []);
  assert.match(renderNotation(parseDiagram(pooled)), />D</);
});

test('text exports carry the new elements', () => {
  const model = parseDiagram(BASE);
  ['graphviz', 'mermaid', 'plantuml'].forEach((format) => assert.match(generate(model, format), /Claim form/));
});
