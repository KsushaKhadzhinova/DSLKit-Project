import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatProblem, generate, parseDiagram, renderNotation } from '../../site/js/notations/index.js';
import { applyRegistry } from '../../site/js/notations/rules.js';

const codes = (source, level = ['error', 'warning']) =>
  parseDiagram(source)
    .problems.filter((item) => level.includes(item.severity))
    .map((item) => `${item.severity}:${item.code}`);
const SHOP = `diagram bpmn "Orders"
pool shop "Shop"
lane sales "Sales" pool=shop
lane stock "Warehouse" pool=shop
start s "Order" lane=sales
task a "Check" lane=sales
exclusive g "In stock?" lane=sales
task b "Ship" lane=stock
task c "Notify" lane=sales
exclusive m "Merge" lane=sales
end e "Done" lane=sales
flow s -> a
flow a -> g
flow g -> b "yes"
flow g -> c "no"
flow b -> m
flow c -> m
flow m -> e`;

test('a pool with lanes is clean, draws swim lanes with rotated names and keeps every element', () => {
  assert.deepEqual(codes(SHOP), []);
  const svg = renderNotation(parseDiagram(SHOP));
  assert.equal([...svg.matchAll(/class="notation__frame"/g)].length, 3);
  assert.equal([...svg.matchAll(/rotate\(-90/g)].length, 3);
  assert.equal([...svg.matchAll(/class="notation__node"/g)].length, 7);
});

test('the text exports leave the pools out and keep the flow', () => {
  const model = parseDiagram(SHOP);
  ['graphviz', 'mermaid', 'plantuml'].forEach((format) => {
    const text = generate(model, format);
    assert.ok(text.includes('Check'), format);
    assert.ok(!text.includes('Warehouse'), format);
  });
});

test('pools without lanes, loose elements and an element of a pool beside its lanes are drawn in their own rows', () => {
  const source = `diagram bpmn
pool a "A"
pool b "B"
lane l "L" pool=b
start s lane=l
task t pool=b
task u pool=a
task free
end e pool=a
flow s -> t
flow u -> e`;
  const svg = renderNotation(parseDiagram(source));
  assert.equal([...svg.matchAll(/class="notation__frame"/g)].length, 3);
  assert.match(renderNotation(parseDiagram('diagram bpmn\npool p "Empty"')), /^<svg /);
  const orphan = parseDiagram('diagram bpmn\nlane l "L"\nstart s lane=l\nend e\nflow s -> e');
  assert.equal([...renderNotation(orphan).matchAll(/class="notation__node"/g)].length, 2);
});

test('an element names a pool or a lane that exists, in the pool of the lane', () => {
  assert.ok(codes(`${SHOP}\ntask x lane=nowhere`).includes('error:bpmn-home-unknown'));
  assert.ok(codes(`${SHOP}\ntask x pool=sales`).includes('error:bpmn-home-unknown'));
  assert.ok(codes(`${SHOP}\ntask x lane`).includes('error:bpmn-home-unknown'));
  assert.ok(codes(`${SHOP}\nlane z "Z" pool=sales`).includes('error:bpmn-home-unknown'));
  assert.ok(codes(`${SHOP}\npool other "Other"\ntask x lane=sales pool=other`).includes('error:bpmn-lane-mismatch'));
  assert.ok(!codes(`${SHOP}\ntask x lane=sales pool=shop`).some((code) => code.includes('bpmn-')));
  assert.ok(codes(`${SHOP}\nlane free "Free"`).includes('warning:bpmn-lane-orphan'));
});

test('a flow joins elements: not a pool or a lane, and not across the boundary of a pool', () => {
  assert.ok(codes(`${SHOP}\nflow s -> shop`).includes('error:bpmn-flow-container'));
  assert.ok(codes(`${SHOP}\nflow sales -> a`).includes('error:bpmn-flow-container'));
  const two = `${SHOP}\npool other "Other"\ntask x pool=other\nflow e -> x`;
  assert.ok(codes(two).includes('error:bpmn-cross-pool'));
  const hint = parseDiagram(two).problems.find((item) => item.code === 'bpmn-cross-pool');
  assert.match(formatProblem(hint, 'en'), /message flows/);
});

test('an empty pool and an element outside the pools are study warnings and are off by the standard', () => {
  const source = `${SHOP}\npool box "Black box"\ntask loose`;
  assert.ok(codes(source).includes('warning:bpmn-pool-empty'));
  assert.ok(codes(source).includes('warning:bpmn-outside-pool'));
  const standard = applyRegistry(parseDiagram(`${source}\npool o2 "O"\ntask y pool=o2\nflow e -> y`).problems, 'bpmn', 'standard');
  const codesOf = standard.map((item) => item.code);
  assert.ok(!codesOf.includes('bpmn-pool-empty'));
  assert.ok(!codesOf.includes('bpmn-outside-pool'));
  assert.equal(standard.find((item) => item.code === 'bpmn-cross-pool').severity, 'warning');
});
