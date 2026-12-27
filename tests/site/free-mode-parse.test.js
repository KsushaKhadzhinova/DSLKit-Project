import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDiagram, NOTATIONS } from '../../site/js/notations/index.js';
import { createProjectStore } from '../../site/js/storage/projects.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const text = (notation, free) => `diagram ${notation} "X"\nwidget a "A"\nzzz b\nfoo a -> b "x"\na -> c${free ? '\n// dslkit-mode: free' : ''}`;

test('free mode takes any block and link in a graph notation and creates the blocks a link names', () => {
  for (const key of ['bpmn', 'gost', 'dfd', 'orgchart', 'uml-activity', 'mindmap', 'network']) {
    const strict = parseDiagram(text(key, false));
    assert.ok(
      strict.problems.some((p) => p.severity === 'error'),
      `${key} strict`,
    );
    const free = parseDiagram(text(key, true));
    assert.deepEqual(free.problems, [], key);
    assert.deepEqual(
      free.nodes.map((n) => n.id),
      ['a', 'b', 'c'],
    );
    assert.equal(free.edges.length, 2);
    assert.equal(free.empty, false);
    assert.ok(NOTATIONS[key].render(free).length > 0);
  }
});

test('free mode still reports an unreadable line, and a repeated id', () => {
  const model = parseDiagram('diagram bpmn "X"\ntask a "A"\ntask a "B"\n???\n// dslkit-mode: free');
  assert.deepEqual(model.problems.map((p) => p.code).sort(), ['duplicate', 'syntax']);
});

test('the store keeps the mode of a project and drops it when the project goes back to strict', () => {
  const store = createProjectStore({ storage: createStorage(createMemoryBackend()), unlimited: true });
  const saved = store.save({ title: 'T', notation: 'bpmn', source: 'diagram bpmn', mode: 'free' });
  assert.equal(store.get(saved.id).mode, 'free');
  const back = store.save({ id: saved.id, title: 'T', notation: 'bpmn', source: 'diagram bpmn', mode: 'strict' });
  assert.equal(back.mode, undefined);
});
