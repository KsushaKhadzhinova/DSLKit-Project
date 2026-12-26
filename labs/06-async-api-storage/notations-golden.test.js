// Golden SVG snapshots: three canonical diagrams per notation (English template, Russian template, empty diagram).
// The renderer is pure text, so no browser and no fonts are involved. Refresh the files with: UPDATE_GOLDEN=1 npm run test:golden
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { NOTATION_KEYS, TEMPLATES, TEMPLATES_RU, parseDiagram, renderNotation } from '../../site/js/notations/index.js';

const DIR = fileURLToPath(new URL('./golden/', import.meta.url));
const UPDATE = process.env.UPDATE_GOLDEN === '1';

const emptyHeader = (key) => (key.startsWith('uml-') ? `diagram uml ${key.slice(4)}` : `diagram ${key}`);
const variants = (key) => [
  ['en', TEMPLATES[key]],
  ['ru', TEMPLATES_RU[key]],
  ['empty', emptyHeader(key)],
];
const draw = (source) => `${renderNotation(parseDiagram(source))}\n`;

if (UPDATE) mkdirSync(DIR, { recursive: true });

for (const key of NOTATION_KEYS) {
  for (const [name, source] of variants(key)) {
    test(`golden SVG: ${key} (${name})`, () => {
      assert.equal(typeof source, 'string');
      const svg = draw(source);
      const file = `${DIR}${key}.${name}.golden.svg`;
      if (UPDATE) writeFileSync(file, svg);
      assert.ok(existsSync(file), `${file} is missing: run UPDATE_GOLDEN=1 npm run test:golden`);
      assert.equal(
        svg,
        readFileSync(file, 'utf8'),
        `${key} (${name}) differs from its golden file: run UPDATE_GOLDEN=1 npm run test:golden if the change is intended`,
      );
    });
  }
}
