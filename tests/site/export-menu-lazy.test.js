import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// Regression for PR 598 (T073): the heavy export writers must stay behind dynamic import() so the editor bundle does not carry them.
const source = readFileSync(new URL('../../site/js/components/export-menu.js', import.meta.url), 'utf8');
const HEAVY = ['drawio-shapes', 'vsdx-file', 'pdf-file', 'model-docs', 'zip-writer'];

test('export menu does not import the heavy writers statically', () => {
  for (const name of HEAVY) {
    const staticImport = new RegExp(`^import .* from '[^']*${name}\\.js';`, 'm');
    assert.equal(staticImport.test(source), false, `${name} must be loaded with import()`);
  }
});

test('export menu loads the heavy writers on demand', () => {
  for (const name of ['drawio-shapes', 'vsdx-file', 'pdf-file', 'model-docs']) {
    assert.ok(source.includes(`import('../utils/${name}.js')`), `${name} has a dynamic import`);
  }
});
