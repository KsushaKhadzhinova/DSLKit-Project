import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generate, parseDiagram } from '../../site/js/notations/index.js';

test('Mermaid output of a class keeps static and abstract marks of fields and methods, typed or not', () => {
  const source = [
    'diagram uml class',
    'class A {',
    '  {static} + f1: Integer',
    '  {abstract} + f2: Integer',
    '  {static} + f3',
    '  {abstract} + f4',
    '  {static} + m1(): Integer',
    '  {abstract} + m2(): Integer',
    '  {static} + m3()',
    '  {abstract} + m4()',
    '}',
    '',
  ].join('\n');
  const out = generate(parseDiagram(source), 'mermaid');
  ['Integer f1$', 'Integer f2*', 'f3$', 'f4*', 'm1()$ Integer', 'm2()* Integer', 'm3()$', 'm4()*'].forEach((part) =>
    assert.ok(out.includes(part), `${part} in ${out}`),
  );
});
