import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import * as espree from 'espree';

// A ratchet for the texts that reach the page without a translation: a Russian string literal written straight into a place the
// visitor sees (textContent, innerHTML, title, placeholder, aria-label, alert, a toast) must have a partner in another language next
// to it. Russian texts inside { ru, en } tables, [ru, en] pairs and `lang ? ru : en` choices are found by the other parity tests.
// Every allowed exception is listed with its reason, so a new untranslated text fails this test.

const CYRILLIC = /[А-Яа-яЁё]/;
const SINK_PROPERTIES = new Set(['textContent', 'innerText', 'innerHTML', 'title', 'placeholder', 'ariaLabel', 'alt']);
const SINK_ATTRIBUTES = new Set(['aria-label', 'title', 'placeholder', 'alt', 'aria-description']);
const SINK_CALLS = new Set(['alert', 'confirm', 'prompt']);
const walk = (dir) => readdirSync(dir).flatMap((name) => (statSync(join(dir, name)).isDirectory() ? walk(join(dir, name)) : [join(dir, name)]));

// "file:line" of every allowed Russian text, with the reason.
const ALLOWED = new Map([]);

const hasRussian = (node) => {
  if (!node || typeof node.type !== 'string') return false;
  if (node.type === 'Literal') return typeof node.value === 'string' && CYRILLIC.test(node.value);
  if (node.type === 'TemplateLiteral') return node.quasis.some((part) => CYRILLIC.test(part.value.cooked ?? ''));
  if (node.type === 'BinaryExpression' && node.operator === '+') return hasRussian(node.left) || hasRussian(node.right);
  return false;
};

const findings = (file) => {
  const found = [];
  const report = (node) => found.push(`${relative('site/js', file).replaceAll('\\', '/')}:${node.loc.start.line}`);
  const visit = (node) => {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'AssignmentExpression' && node.left.type === 'MemberExpression' && SINK_PROPERTIES.has(node.left.property.name) && hasRussian(node.right))
      report(node);
    if (node.type === 'CallExpression') {
      const callee = node.callee;
      if (callee.type === 'Identifier' && SINK_CALLS.has(callee.name) && hasRussian(node.arguments[0])) report(node);
      if (
        callee.type === 'MemberExpression' &&
        callee.property.name === 'setAttribute' &&
        SINK_ATTRIBUTES.has(node.arguments[0]?.value) &&
        hasRussian(node.arguments[1])
      )
        report(node);
    }
    for (const key of Object.keys(node)) {
      if (key === 'loc') continue;
      const value = node[key];
      if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value.type === 'string') visit(value);
    }
  };
  visit(espree.parse(readFileSync(file, 'utf8'), { ecmaVersion: 'latest', sourceType: 'module', loc: true }));
  return found;
};

test('no Russian text is written straight into the page, a title, a placeholder or an aria-label without a translation', () => {
  const files = walk('site/js').filter((file) => file.endsWith('.js'));
  const all = files.flatMap(findings);
  assert.deepEqual(
    all.filter((place) => !ALLOWED.has(place)),
    [],
  );
  // An exception that no longer exists must leave the list.
  assert.deepEqual(
    [...ALLOWED.keys()].filter((place) => !all.includes(place)),
    [],
  );
});

test('the fallback message of a commit is the English one on an English page', () => {
  const source = readFileSync('site/js/components/editor-tools.js', 'utf8');
  assert.match(source, /noMessage: \{ ru: 'Без сообщения', en: 'No message' \}/);
});
