import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseDiagram } from '../../site/js/notations/index.js';
import { importDiagram } from '../../site/js/utils/import-diagram.js';

const flowchart = (body) => {
  const result = importDiagram(`flowchart LR\n${body}`);
  assert.equal(result.ok, true, `${body}: ${JSON.stringify(result)}`);
  const errors = parseDiagram(result.dsl).problems.filter((problem) => problem.severity === 'error');
  assert.deepEqual(errors, [], result.dsl);
  return { vertices: result.dsl.match(/^vertex .*$/gm) ?? [], edges: result.dsl.match(/^edge .*$/gm) ?? [], skipped: result.skipped };
};
const check = (rows) => {
  for (const [body, vertices, edges, skipped = []] of rows) {
    const expected = { vertices: vertices.map((item) => `vertex ${item}`), edges: edges.map((item) => `edge ${item}`), skipped };
    assert.deepEqual(flowchart(body), expected, body);
  }
};

test('a semicolon outside quotes and brackets separates statements', () => {
  check([
    ['A-->B; B-->C', ['A', 'B', 'C'], ['A -> B', 'B -> C']],
    ['A-->B;B-->C;', ['A', 'B', 'C'], ['A -> B', 'B -> C']],
    ['A["a; b"] --> B; B -->|x; y| C', ['A "a; b"', 'B', 'C'], ['A -> B', 'B -> C "x; y"']],
    ['A(one; two) --> B', ['A "one; two"', 'B'], ['A -> B']],
    ['A["#quot;q#quot;"] --> B; classDef hot fill:#f00; C', ['A "\'q\'"', 'B', 'C'], ['A -> B'], ['classDef']],
  ]);
  const oneLine = importDiagram('flowchart LR; A-->B; B-->C');
  assert.equal(oneLine.ok, true);
  assert.equal(oneLine.dsl.split('\n').filter((line) => line.startsWith('edge ')).length, 2);
});

test('an arrow inside quotes, brackets or a link label is text, not a link', () => {
  check([
    ['A["x --> y"] --> B', ['A "x --> y"', 'B'], ['A -> B']],
    ['A[x --> y] --> B', ['A "x --> y"', 'B'], ['A -> B']],
    ['A{"a ==> b"} -->|"c --> d"| B((e -.-> f))', ['A "a ==> b"', 'B "e -.-> f"'], ['A -> B "c --> d"']],
    ['A -- "c --> d" --> B', ['A', 'B'], ['A -> B "c --> d"']],
    ['A>flag] --> B["R&D & co"]', ['A "flag"', 'B "R&D & co"'], ['A -> B']],
  ]);
});

test('every form of a Mermaid link becomes one link with its label', () => {
  const bare = ['-->', '---', '--o', '--x', '<-->', 'o--o', 'x--x', '==>', '===', '==o', '<==>', '-.->', '-.-', '-.-x', '<-.->', '--->', '====>', '-..->'];
  const plain = new Set(['---', '===', '-.-']);
  const both = new Set(['<-->', 'o--o', 'x--x', '<==>', '<-.->']);
  check(bare.map((arrow) => [`A ${arrow} B`, ['A', 'B'], plain.has(arrow) ? ['A -- B'] : both.has(arrow) ? ['A -> B', 'B -> A'] : ['A -> B']]));
  check([
    ['D--o E', ['D', 'E'], ['D -> E']],
    ['E--x F', ['E', 'F'], ['E -> F']],
    ['F<-->G', ['F', 'G'], ['F -> G', 'G -> F']],
    ['A--oB', ['A', 'B'], ['A -> B']],
    ['A==hard==>D', ['A', 'D'], ['A -> D "hard"']],
    ['A == hard ==> D', ['A', 'D'], ['A -> D "hard"']],
    ['A-.no.->C', ['A', 'C'], ['A -> C "no"']],
    ['A -. maybe .-> C', ['A', 'C'], ['A -> C "maybe"']],
    ['A --text--> B', ['A', 'B'], ['A -> B "text"']],
    ['A -- well-known --- B', ['A', 'B'], ['A -- B "well-known"']],
    ['A --orders--> B', ['A', 'B'], ['A -> B "orders"']],
    ['A --o|yes| B', ['A', 'B'], ['A -> B "yes"']],
    ['A --o B --> C', ['A', 'B', 'C'], ['A -> B', 'B -> C']],
    ['x --> o', ['x', 'o'], ['x -> o']],
    ['a-b & v1.0 --x c', ['a-b', 'v1.0', 'c'], ['a-b -> c', 'v1.0 -> c']],
  ]);
});

test('an invisible link and a line with an unclosed bracket are reported, without blocks made of arrow signs', () => {
  check([
    ['A ~~~ B\nC', ['C'], [], ['~~~']],
    ['A["x --> B\nC', ['C'], [], ['A["x']],
  ]);
});

test('a long line of unfinished links is read quickly', () => {
  const started = Date.now();
  importDiagram(`flowchart LR\n${`${'a -- '.repeat(399)}\n`.repeat(90)}`);
  assert.ok(Date.now() - started < 3000);
});

test('a link with an unclosed pipe draws no edge, and a colour in a style statement does not hide the next statement', () => {
  const result = importDiagram('flowchart LR\nA --> |x B');
  assert.deepEqual(result, { ok: false, reason: 'empty' });
  check([['A --> B; linkStyle 0 stroke:#333; B --> C', ['A', 'B', 'C'], ['A -> B', 'B -> C'], ['linkStyle']]]);
});

test('a link with an unclosed |label| is reported as not carried over, not lost silently', () => {
  const result = importDiagram('flowchart LR\nA -->|yes C\nB --> C\nA -->|ok| B');
  assert.equal(result.ok, true);
  assert.deepEqual(result.skipped, ['|label|']);
  assert.deepEqual(result.dsl.match(/^edge .*$/gm), ['edge B -> C', 'edge A -> B "ok"']);
});
