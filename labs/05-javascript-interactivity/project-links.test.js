import assert from 'node:assert/strict';
import { test } from 'node:test';
import { idef0Links, usedInProjects } from '../../site/js/utils/project-links.js';

const project = (id, title, notation, source) => ({ id, title, notation, source, updated: 1 });
const A0 = project('p0', 'Make pizza', 'idef0', 'diagram idef0 "Make pizza"\nbox A0 "Make pizza" {\n output: Pizza\n}');
const A1 = project('p1', 'Bake', 'idef0', 'diagram idef0 "Bake"\nbox A1 "Heat oven" {\n output: Heat\n}');
const PARENT = project('p2', 'Kitchen', 'idef0', 'diagram idef0 "Kitchen"\nbox A1 "Bake" {\n output: Pizza\n}\nbox A2 "Serve"');

test('an element is found in the other diagrams of the same notation, not in the open one', () => {
  const dfd = project('d1', 'Flow', 'dfd', 'diagram dfd "Flow"\nentity user "User"');
  const other = project('d2', 'Flow 2', 'dfd', 'diagram dfd "Flow 2"\nentity user "User"\nflow user -> user');
  const none = project('d3', 'Flow 3', 'dfd', 'diagram dfd "Flow 3"\nentity api "Api"');
  const mixed = project('e1', 'Model', 'er', 'diagram er "Model"\nentity user "User"');
  const found = usedInProjects([dfd, other, none, mixed], 'd1', 'dfd', 'user');
  assert.deepEqual(
    found.map((item) => [item.id, item.title, item.uses.map((use) => use.line)]),
    [['d2', 'Flow 2', [2, 3]]],
  );
});

test('a box is decomposed by the diagram that is named like it', () => {
  const links = idef0Links([A0, A1, PARENT], 'p0', A0.source, 'A0');
  assert.deepEqual(links.children, []);
});

test('the box A1 of a parent finds the diagram with its name, and the context box finds its parent', () => {
  assert.deepEqual(idef0Links([A0, A1, PARENT], 'p2', PARENT.source, 'A1').children, [{ id: 'p1', title: 'Bake' }]);
  assert.deepEqual(idef0Links([A0, A1, PARENT], 'p1', 'diagram idef0 "Bake"\nbox A0 "Bake"', 'A0').parents, [{ id: 'p2', title: 'Kitchen', box: 'A1' }]);
});

test('names are compared without case and extra spaces; a box that is not the context has no parent', () => {
  const loose = project('p3', 'x', 'idef0', 'diagram idef0 "  BAKE  "');
  assert.equal(idef0Links([loose], 'p2', PARENT.source, 'A1').children.length, 1);
  assert.deepEqual(idef0Links([PARENT], 'p1', A1.source, 'A1').parents, []);
});

test('an unknown box, an untitled diagram and other notations give nothing', () => {
  assert.deepEqual(idef0Links([A1], 'p0', A0.source, 'A9'), { children: [], parents: [] });
  assert.deepEqual(idef0Links([PARENT], 'p0', 'box A0 "Bake"', 'A0'), { children: [], parents: [] });
  const dfd = project('d1', 'Bake', 'dfd', 'diagram dfd "Bake"');
  assert.deepEqual(idef0Links([dfd], 'p2', PARENT.source, 'A1'), { children: [], parents: [] });
});
