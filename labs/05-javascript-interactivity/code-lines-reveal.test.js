import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { revealLine, showCode } from '../../site/js/components/code-lines.js';

test('revealLine marks one line, moves the mark and refuses a line that is not there', () => {
  const { document } = new JSDOM('<ol class="code__lines"></ol>').window;
  const list = document.querySelector('.code__lines');
  showCode(document, list, ['a', 'b', 'c'].join(String.fromCharCode(10)));
  let scrolled = 0;
  list.children[1].scrollIntoView = () => (scrolled += 1);
  assert.equal(revealLine(list, 2), true);
  assert.equal(scrolled, 1);
  assert.equal(revealLine(list, 3), true);
  assert.equal(list.querySelectorAll('.code__line--found').length, 1);
  assert.equal(list.querySelector('.code__line--found').textContent, 'c');
  assert.equal(revealLine(list, 9), false);
  assert.equal(list.querySelectorAll('.code__line--found').length, 0);
});
