import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';
import { showCode } from '../../site/js/components/code-lines.js';
import { initEditorProperties } from '../../site/js/components/editor-properties.js';
import { whereUsed } from '../../site/js/utils/where-used.js';

const CODE = 'diagram dfd "T"\nentity e "Client p"\nprocess p "Accept order"\nprocess pay "Pay"\nflow e -> p "pay p"\nflow p -> pay\n';

test('whereUsed lists the declaration and the uses, not quoted text, other ids or the header', () => {
  assert.deepEqual(
    whereUsed(CODE, 'p').map((use) => [use.line, use.role]),
    [
      [3, 'declaration'],
      [5, 'use'],
      [6, 'use'],
    ],
  );
  assert.deepEqual(whereUsed(CODE, 'zzz'), []);
  assert.equal(whereUsed('a.b -> a.b', 'a.b').length, 1);
});

test('whereUsed does not count a name that is only in the text of a message', () => {
  const code = 'actor user\nparticipant api\napi -> api : load user\napi->api:save user\nuser->api: go';
  assert.deepEqual(
    whereUsed(code, 'user').map((use) => use.line),
    [1, 5],
  );
  assert.equal(whereUsed('relationship A 1:N B', 'B').length, 1);
});

test('whereUsed tells apart Cyrillic identifiers that share a beginning', () => {
  const code = 'vertex Заказ "a"\nvertex Заказчик "b"\nedge Заказ -> Заказчик';
  assert.deepEqual(
    whereUsed(code, 'Заказ').map((use) => [use.line, use.role]),
    [
      [1, 'declaration'],
      [3, 'use'],
    ],
  );
  assert.deepEqual(
    whereUsed(code, 'Заказчик').map((use) => [use.line, use.role]),
    [
      [2, 'declaration'],
      [3, 'use'],
    ],
  );
});

test('the properties panel lists where the picked block is used, as links to the lines, in both languages', () => {
  ['site/app/editor.html', 'site/en/app/editor.html'].forEach((file, index) => {
    const { document, CustomEvent } = new JSDOM(readFileSync(file, 'utf8'), { url: 'http://localhost/' }).window;
    showCode(document, document.querySelector('.code__lines'), CODE);
    initEditorProperties({ root: document });
    const pick = (id) => document.querySelector('.app-page--editor').dispatchEvent(new CustomEvent('dslkit:pick', { bubbles: true, detail: { id } }));
    pick('p');
    const links = [...document.querySelectorAll('.props__used-link')];
    assert.deepEqual(
      links.map((link) => link.getAttribute('href')),
      ['#line-3', '#line-5', '#line-6'],
    );
    assert.match(links[1].textContent, index === 0 ? /^Строка 5: flow e -> p/ : /^Line 5: flow e -> p/);
    assert.equal(document.querySelector('.props__used').getAttribute('aria-labelledby'), 'props-used-heading');
    assert.equal(document.querySelector('#props-used-heading').textContent, index === 0 ? 'Где используется' : 'Where used');
    showCode(document, document.querySelector('.code__lines'), 'diagram dfd "T"\nprocess p "Accept order"\n');
    pick('p');
    assert.equal(document.querySelectorAll('.props__used-link').length, 1);
    showCode(document, document.querySelector('.code__lines'), 'diagram dfd "T"\nprocess q "Other"\n');
    pick('q');
    assert.equal(document.querySelectorAll('.props__used-link').length, 1);
  });
});
