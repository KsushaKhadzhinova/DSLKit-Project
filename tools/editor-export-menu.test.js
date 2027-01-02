// The export menu keeps every format but is split into short titled groups (audit 26.12.2026: 10 flat items).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';

const FORMATS = [
  'copy-png',
  'copy-svg',
  'doc-docx',
  'doc-md',
  'doc-pdf',
  'drawio',
  'html',
  'jpeg',
  'mmd',
  'pdf',
  'png',
  'prisma',
  'puml',
  'sequelize',
  'svg',
  'vsdx',
  'zip',
];
const groupsOf = (file) => [...new JSDOM(readFileSync(file, 'utf8')).window.document.querySelectorAll('.editor-menu--export .editor-menu__group')];

for (const file of ['site/app/editor.html', 'site/en/app/editor.html']) {
  test(`${file}: export formats are grouped by meaning and none is lost`, () => {
    const groups = groupsOf(file);
    assert.equal(groups.length, 6);
    for (const group of groups) {
      assert.ok(group.querySelector('.editor-menu__title').textContent.trim());
      assert.ok(group.querySelectorAll('[data-export]').length <= 4);
    }
    const found = groups.flatMap((group) => [...group.querySelectorAll('[data-export]')].map((node) => node.dataset.export));
    assert.deepEqual([...found].sort(), FORMATS);
  });
}
