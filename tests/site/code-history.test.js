// Property tests of the one history of the editor: code and canvas changes share a stack, and undo and redo are exact inverses.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as fc from 'fast-check';
import { createCodeHistory } from '../../site/js/utils/code-history.js';
import { NOTATIONS, parseDiagram } from '../../site/js/notations/index.js';
import { addElement, connectElements, linksFor, paletteFor, removeElement } from '../../site/js/utils/palette.js';

const config = { numRuns: Number(process.env.FUZZ_RUNS ?? 60), seed: Number(process.env.FUZZ_SEED ?? 20261227) };
const KEYS = Object.keys(NOTATIONS);
const text = fc.string({ maxLength: 40 });

test('history: undo of n steps and redo of n steps return the same states', () => {
  fc.assert(
    fc.property(text, fc.array(text, { maxLength: 30 }), (first, edits) => {
      const history = createCodeHistory(first, 1000);
      const pushed = [first];
      edits.forEach((edit) => {
        if (history.push(edit)) pushed.push(edit);
      });
      const back = [];
      for (let state = history.step(-1); state !== null; state = history.step(-1)) back.push(state);
      assert.deepEqual(back, pushed.slice(0, -1).reverse());
      assert.equal(history.current(), first);
      assert.equal(history.canUndo(), false);
      const forth = [];
      for (let state = history.step(1); state !== null; state = history.step(1)) forth.push(state);
      assert.deepEqual(forth, pushed.slice(1));
      assert.equal(history.canRedo(), false);
    }),
    config,
  );
});

test('history: a new change after an undo drops the redo branch, the limit keeps the newest states, merge replaces the top', () => {
  const history = createCodeHistory('a', 3);
  ['b', 'c', 'd'].forEach((state) => history.push(state));
  assert.equal(history.step(-1), 'c');
  assert.equal(history.step(-2), null);
  assert.equal(history.step(-1), 'b');
  history.push('x');
  assert.equal(history.canRedo(), false);
  assert.equal(history.push('x'), false);
  history.push('xy', true);
  assert.equal(history.current(), 'xy');
  assert.equal(history.step(-1), 'b');
  const fresh = createCodeHistory('a');
  fresh.push('b', true);
  assert.equal(fresh.step(-1), 'a');
});

test('canvas: adding an element gives the text a person would type, and undo returns the exact old code', () => {
  fc.assert(
    fc.property(fc.constantFrom(...KEYS), fc.nat(5), (key, pick) => {
      const items = paletteFor(key, 'en');
      if (items.length === 0) return;
      const item = items[pick % items.length];
      const code = `${key}\n`;
      const history = createCodeHistory(code);
      const { code: added, id } = addElement(code, key, item, null);
      assert.equal(added, `${code.trimEnd()}\n${item.make(id, code)}`);
      history.push(added);
      assert.equal(history.step(-1), code);
      assert.equal(history.step(1), added);
      // Typing the same line by hand ends in the same diagram.
      assert.deepEqual(parseDiagram(`${code}${item.make(id, code)}\n`), parseDiagram(`${added}\n`));
    }),
    config,
  );
});

test('canvas: add, connect and delete walk back through one stack to the start', () => {
  fc.assert(
    fc.property(fc.constantFrom('dfd', 'idef0', 'graph', 'erd'), (key) => {
      const [item] = paletteFor(key, 'en');
      const start = `${key}\n`;
      const history = createCodeHistory(start);
      const first = addElement(start, key, item, null);
      history.push(first.code);
      const second = addElement(first.code, key, item, null);
      history.push(second.code);
      assert.notEqual(first.id, second.id);
      const [link] = linksFor(key, 'en');
      if (link) history.push(connectElements(second.code, link, first.id, second.id, 'en'));
      history.push(removeElement(history.current(), first.id).code ?? history.current());
      const seen = [];
      for (let state = history.step(-1); state !== null; state = history.step(-1)) seen.push(state);
      assert.equal(seen.at(-1), start);
      assert.equal(history.canUndo(), false);
    }),
    config,
  );
});
