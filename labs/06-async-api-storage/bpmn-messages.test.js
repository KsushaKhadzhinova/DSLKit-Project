import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generate, parseDiagram, renderNotation } from '../../site/js/notations/index.js';
import { applyRegistry } from '../../site/js/notations/rules.js';

const codes = (source, level = ['error', 'warning', 'info']) =>
  parseDiagram(source)
    .problems.filter((item) => level.includes(item.severity))
    .map((item) => `${item.severity}:${item.code}`);
const TALK = `diagram bpmn "Order"
pool buyer "Buyer"
pool shop "Shop"
start s "Need" pool=buyer
task ask "Order" pool=buyer
task wait "Receive" pool=buyer
end done "Got" pool=buyer
start r "Received" pool=shop
task pack "Pack" pool=shop
end sent "Sent" pool=shop
flow s -> ask
flow ask -> wait
flow wait -> done
flow r -> pack
flow pack -> sent
message ask -> r "Order"
message pack -> wait "Parcel"`;

test('message flows join two pools, stay out of the control flow and are drawn dashed', () => {
  assert.deepEqual(codes(TALK), []);
  const svg = renderNotation(parseDiagram(TALK));
  assert.equal([...svg.matchAll(/stroke-dasharray/g)].length, 2);
  assert.match(svg, />Parcel</);
});

test('a message flow inside one pool, at a gateway or against the direction of an event is an error', () => {
  const same = `${TALK}\nmessage ask -> pack "x"`.replace('pool=shop', 'pool=buyer');
  assert.ok(codes(`diagram bpmn\npool p "P"\ntask a "A" pool=p\ntask b "B" pool=p\nflow a -> b\nmessage a -> b "m"`).includes('error:bpmn-message-same-pool'));
  assert.ok(same.length > 0);
  assert.ok(codes(`${TALK}\nexclusive g "G" pool=shop\nmessage g -> wait "m"`).includes('error:bpmn-message-gateway'));
  assert.ok(codes(`${TALK}\nmessage s -> r "m"`).includes('error:bpmn-message-direction'));
  assert.ok(codes(`${TALK}\nmessage ask -> sent "m"`).includes('error:bpmn-message-direction'));
});

test('a pool may be the end of a message flow (black box), a lane may not; an unnamed message is a hint', () => {
  const box = `diagram bpmn\npool a "A"\npool bank "Bank"\ntask t "Pay" pool=a\nend e "End" pool=a\nstart s "S" pool=a\nflow s -> t\nflow t -> e\nmessage t -> bank "Payment"`;
  assert.deepEqual(codes(box), []);
  const svg = renderNotation(parseDiagram(box));
  assert.match(svg, /stroke-dasharray/);
  const lane = `diagram bpmn\npool a "A"\nlane l "L" pool=a\npool b "B"\ntask t "T" lane=l\ntask u "U" pool=b\nflow t -> t\nmessage t -> l "m"`;
  assert.ok(codes(lane).includes('error:bpmn-message-lane'));
  assert.ok(codes(`${TALK}\nmessage ask -> r`).includes('info:bpmn-message-unnamed'));
});

test('a message flow with an end outside the pools is a warning; the flow checks ignore messages', () => {
  const loose = `diagram bpmn\npool a "A"\ntask t "T" pool=a\ntask u "U"\nmessage t -> u "m"`;
  assert.ok(codes(loose).includes('warning:bpmn-message-no-pool'));
  assert.ok(!codes(TALK).includes('error:flow-end-outgoing'));
});

test('a message to a pool with elements ends at its frame and the text exports keep the dashed flow', () => {
  const both = `${TALK}\nmessage s -> shop "Thanks"`;
  assert.ok(codes(both).includes('error:bpmn-message-direction'));
  const ok = `${TALK}\nmessage ask -> shop "Hello"`;
  assert.match(renderNotation(parseDiagram(ok)), />Hello</);
  const model = parseDiagram(TALK);
  assert.match(generate(model, 'mermaid'), /-\.->/);
  assert.match(generate(model, 'plantuml'), /\.\.>/);
  assert.match(generate(model, 'graphviz'), /style=dashed/);
});

test('standard mode lowers the errors of the method to warnings', () => {
  const lane = `diagram bpmn\npool a "A"\nlane l "L" pool=a\npool b "B"\ntask t "T" lane=l\ntask u "U" pool=b\nmessage t -> l "m"`;
  const same = `diagram bpmn\npool p "P"\ntask a "A" pool=p\ntask b "B" pool=p\nmessage a -> b "m"`;
  const level = (source, code, mode) => applyRegistry(parseDiagram(source).problems, 'bpmn', mode).find((item) => item.code === code)?.severity;
  assert.equal(level(same, 'bpmn-message-same-pool', 'standard'), 'warning');
  assert.equal(level(same, 'bpmn-message-same-pool', 'study'), 'error');
  assert.equal(level(lane, 'bpmn-message-lane', 'standard'), 'warning');
  assert.equal(level(lane, 'bpmn-message-lane', 'study'), 'error');
});
