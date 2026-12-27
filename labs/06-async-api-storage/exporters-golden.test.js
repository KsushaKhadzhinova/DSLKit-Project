// Golden files of what leaves the editor: the text generators of every notation, the Mermaid and PlantUML export with the embedded code,
// the draw.io file and the stand-alone HTML file of three reference diagrams. Pure text, no browser.
// Refresh: UPDATE_GOLDEN=1 npm run test:golden. Review the diff of every changed file before the commit.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { exportText, SUPPORTED_NOTATIONS, TEXT_FORMATS } from '../../site/js/export/text-formats.js';
import { NOTATIONS, NOTATION_KEYS, TEMPLATES, generate, parseDiagram, renderNotation } from '../../site/js/notations/index.js';
import { drawioFile, htmlFile } from '../../site/js/utils/exporters.js';

const DIR = fileURLToPath(new URL('./golden-export/', import.meta.url));
const UPDATE = process.env.UPDATE_GOLDEN === '1';
if (UPDATE) mkdirSync(DIR, { recursive: true });

const same = (name, actual) => {
  const file = `${DIR}${name}`;
  const text = actual.endsWith('\n') ? actual : `${actual}\n`;
  if (UPDATE) writeFileSync(file, text);
  assert.ok(existsSync(file), `${name} is missing: run UPDATE_GOLDEN=1 npm run test:golden`);
  assert.equal(text, readFileSync(file, 'utf8'), `${name} differs from its golden file: run UPDATE_GOLDEN=1 npm run test:golden if the change is intended`);
};

for (const key of NOTATION_KEYS) {
  for (const format of Object.keys(NOTATIONS[key].generators)) {
    test(`golden export: ${key} as ${format}`, () => {
      same(`${key}.${format}.golden.txt`, generate(parseDiagram(TEMPLATES[key]), format));
    });
  }
}

for (const key of SUPPORTED_NOTATIONS) {
  for (const format of Object.keys(TEXT_FORMATS)) {
    test(`golden export file: ${key} as ${format} with its embedded code`, () => {
      const result = exportText(TEMPLATES[key], format);
      assert.equal(result.ok, true);
      same(`${key}.${format}.file.golden.txt`, result.text);
    });
  }
}

for (const key of ['idef0', 'bpmn', 'uml-class']) {
  const source = TEMPLATES[key];
  const svgText = renderNotation(parseDiagram(source));
  const [, width, height] = /viewBox="0 0 (\d+) (\d+)"/.exec(svgText);
  test(`golden export file: ${key} as draw.io`, () => {
    same(`${key}.drawio.golden.xml`, drawioFile({ title: key, svgText, width: Number(width), height: Number(height), source }));
  });
  for (const lang of ['ru', 'en']) {
    test(`golden export file: ${key} as HTML (${lang})`, () => {
      same(`${key}.${lang}.golden.html`, htmlFile({ title: key, svgText, source, lang }));
    });
  }
}
