import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { initCodeInput } from '../site/js/components/code-input.js';
import { generate, parseDiagram } from '../site/js/notations/index.js';

const idef0 = (extra) =>
  parseDiagram(`diagram idef0 "x"\nbox A1 "a" {\n control: c\n output: o\n}\n${extra}`).problems.filter((item) => item.severity === 'error');

test('IDEF0 takes comment lines and suggests the word of a typo', () => {
  assert.deepEqual(idef0('// a note'), []);
  for (const typo of ['arow', 'arrrow', 'arrov', 'arorw'])
    assert.deepEqual(idef0(`${typo} A1 -> A1`)[0], { line: 6, severity: 'error', code: 'did-you-mean', params: { word: 'arrow' } }, typo);
  assert.equal(idef0('something else')[0].code, 'syntax-short');
  assert.equal(idef0('arrow ???')[0].code, 'syntax-short');
});

test('ERD export to Mermaid keeps a.b and a-b apart', () => {
  const model = parseDiagram('diagram erd "x"\nentity a.b {\n id: int pk\n}\nentity a-b {\n id: int pk\n}\nrelationship a.b 1:N a-b "r"');
  const text = generate(model, 'mermaid');
  assert.match(text, /^ {2}a_b \{/m);
  assert.match(text, /^ {2}a_b_2 \{/m);
  assert.match(text, /a_b \S+ a_b_2 : "r"/);
});

test('Tab indents a selection and keeps its text', () => {
  const { window } = new JSDOM(readFileSync('site/en/app/editor.html', 'utf8'));
  const root = window.document;
  initCodeInput({ root, setTimer: () => 1, clearTimer: () => {} });
  const input = root.querySelector('.code__input');
  input.value = 'one\ntwo\nthree';
  input.setSelectionRange(1, 6);
  input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Tab', cancelable: true }));
  assert.equal(input.value, '  one\n  two\nthree');
  assert.equal(input.value.slice(input.selectionStart, input.selectionEnd), 'ne\n  tw');
  window.close();
});

test('the canvas state is out of the grid flow so it cannot cover the diagram path', () => {
  const css = readFileSync('site/css/editor.css', 'utf8');
  const last = css.lastIndexOf('.canvas__state {');
  assert.match(css.slice(last, css.indexOf('}', last)), /position: absolute;/);
});
