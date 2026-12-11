import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseXml } from '../../site/js/utils/diagram-file-import.js';

test('a broken file of unclosed marks is read in linear time', () => {
  const started = performance.now();
  ['<', '<a', '<!--', '<?', '<![CDATA[', '<!', '<!x[', '<a x="'].forEach((unit) => parseXml(unit.repeat(32768 / unit.length)));
  // The old single expression needed about 40 s for these; the wide limit keeps a slow runner green.
  assert.ok(performance.now() - started < 5000);
});

test('comments, CDATA, declarations and instructions are told apart from tags', () => {
  const tree = parseXml(
    '<?xml version="1.0"?><!DOCTYPE a [ <!ENTITY b "c"> ]><!-- <x/> --><p:a k = "1" m=\'2\'><![CDATA[<raw>]]>t &amp; u<b /></p:a><!x><!y [ ><?z',
  );
  assert.deepEqual(
    tree.children.map((node) => node.name),
    ['a'],
  );
  const [a] = tree.children;
  assert.deepEqual(a.attrs, { k: '1', m: '2' });
  assert.equal(a.text, '<raw>t & u');
  assert.equal(a.children[0].name, 'b');
});

test('a mark that is never closed leaves the rest as text', () => {
  assert.equal(parseXml('<a>x<!--y').children[0].text, 'x!--y');
  assert.equal(parseXml('<![CDATA[no end').text, '![CDATA[no end');
  assert.equal(parseXml('<!d [ ] ').text, '!d [ ] ');
});
