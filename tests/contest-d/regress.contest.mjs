// Contest D (regression after the new notations and registry rules): optional suite, not part of `npm test`.
// Run: node --test tests/contest-d/
// Every check walks the registry (NOTATIONS, RULES), so notations merged later are covered without a change here.
// A known defect is marked `todo`: it is reported but does not fail the run.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { exportText, SUPPORTED_NOTATIONS } from '../../site/js/export/text-formats.js';
import {
  NOTATIONS,
  NOTATION_KEYS,
  TEMPLATES,
  TEMPLATES_RU,
  MESSAGES,
  formatProblem,
  generate,
  parseDiagram,
  renderNotation,
} from '../../site/js/notations/index.js';
import { RULES, levelOf } from '../../site/js/notations/rules.js';
import { erdToDdl } from '../../site/js/utils/erd-ddl.js';
import { drawioFile, htmlFile, serializeSvg, sizeOf } from '../../site/js/utils/exporters.js';
import { pdfFromJpeg } from '../../site/js/utils/pdf-file.js';
import { vsdxFile } from '../../site/js/utils/vsdx-file.js';

const root = (path) => fileURLToPath(new URL(`../../${path}`, import.meta.url));
const { window } = new JSDOM('');
const xml = (text) => new JSDOM(text, { contentType: 'text/xml' }).window.document;
const svgOf = (markup) => new JSDOM(markup, { contentType: 'image/svg+xml' }).window.document.documentElement;
const ALL = NOTATION_KEYS.flatMap((key) => [
  [`en ${key}`, key, TEMPLATES[key]],
  [`ru ${key}`, key, TEMPLATES_RU[key]],
]);
const problemsOf = (source, mode) => parseDiagram(source, mode).problems.map((item) => ({ ...item, text: formatProblem(item, 'en') }));

test('D-01 every notation has a template in ru and en, and both are recognised as that notation', () => {
  assert.deepEqual(Object.keys(TEMPLATES_RU).sort(), [...NOTATION_KEYS].sort());
  assert.deepEqual(Object.keys(TEMPLATES).sort(), [...NOTATION_KEYS].sort());
  for (const [name, key, source] of ALL) {
    const model = parseDiagram(source);
    assert.equal(model.notation, key, name);
    assert.ok(!model.empty && String(model.title ?? '').trim() !== '', `${name}: empty or untitled`);
  }
});

test('D-02 a template passes its own rules: no error or warning in the study mode and in the standard mode', () => {
  const found = ALL.flatMap(([name, , source]) =>
    ['study', 'standard'].flatMap((mode) =>
      problemsOf(source, mode)
        .filter((item) => item.severity !== 'info')
        .map((item) => `${name} [${mode}] line ${item.line}: ${item.code}: ${item.text}`),
    ),
  );
  assert.deepEqual(found, []);
});

test('D-03 the hints of a template are known rules or messages, without leftover placeholders', () => {
  const found = ALL.flatMap(([name, , source]) =>
    problemsOf(source)
      .filter((item) => (!RULES.has(item.code) && !Object.hasOwn(MESSAGES, item.code)) || /\{\w+\}/.test(item.text))
      .map((item) => `${name}: ${item.code}`),
  );
  assert.deepEqual(found, []);
});

test('D-04 every rule of the registry names real notations and a level that exists in each of them', () => {
  const bad = [];
  for (const rule of RULES.values()) {
    const named = [...rule.notations, ...Object.keys(rule.levels ?? {}), ...Object.keys(rule.standard ?? {})].filter((key) => key !== '*');
    named.filter((key) => !NOTATION_KEYS.includes(key)).forEach((key) => bad.push(`${rule.id}: unknown notation ${key}`));
    for (const key of rule.notations.filter((item) => item !== '*')) {
      for (const mode of ['study', 'standard'])
        if (!['error', 'warning', 'hint', 'off'].includes(levelOf(rule, key, mode))) bad.push(`${rule.id}/${key}/${mode}`);
    }
    if (!/\S/.test(rule.message?.ru ?? '') || !/\S/.test(rule.message?.en ?? '')) bad.push(`${rule.id}: message`);
  }
  assert.deepEqual(bad, []);
});

test('D-05 every template is drawn as well-formed SVG that has a size, in both languages', () => {
  for (const [name, , source] of ALL) {
    const markup = renderNotation(parseDiagram(source));
    const doc = xml(markup);
    assert.equal(doc.querySelector('parsererror'), null, name);
    const { width, height } = sizeOf(doc.documentElement);
    assert.ok(width > 0 && height > 0, `${name}: size`);
  }
});

test('D-06 every template leaves the editor as SVG, draw.io and HTML files without a parse error', () => {
  for (const [name, , source] of ALL) {
    const svg = svgOf(renderNotation(parseDiagram(source)));
    const text = serializeSvg(svg, window, source);
    assert.equal(xml(text).querySelector('parsererror'), null, `${name}: svg`);
    const { width, height } = sizeOf(svg);
    const drawio = drawioFile({ title: name, svgText: text, width, height, source });
    assert.equal(xml(drawio).querySelector('parsererror'), null, `${name}: draw.io`);
    const html = htmlFile({ title: name, svgText: text, source, lang: name.startsWith('ru') ? 'ru' : 'en' });
    assert.match(html, /^<!doctype html>/, `${name}: html`);
  }
});

test('D-07 every template becomes a Visio file, or is refused cleanly when it has no blocks', () => {
  for (const [name, , source] of ALL) {
    const svg = svgOf(renderNotation(parseDiagram(source)));
    const { width, height } = sizeOf(svg);
    const bytes = vsdxFile({ title: name, svg, width, height });
    assert.ok(bytes === null || (bytes instanceof Uint8Array && bytes[0] === 0x50 && bytes[1] === 0x4b), `${name}: vsdx`);
  }
});

test('D-08 the PDF page of every template has the size of its drawing', () => {
  // A 1x1 JPEG stands for the picture: the canvas of the browser is not available here.
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0, 1, 0, 1, 3, 1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0, 0xff, 0xd9]);
  for (const [name, , source] of ALL) {
    const { width, height } = sizeOf(svgOf(renderNotation(parseDiagram(source))));
    const pdf = new TextDecoder().decode(pdfFromJpeg({ jpeg, width, height }));
    assert.match(pdf, /^%PDF-1\.4/, name);
    assert.match(pdf, /%%EOF\n$/, name);
  }
});

test('D-09 every text generator of every notation gives a non-empty text for the template in both languages', () => {
  for (const [name, key, source] of ALL) {
    const model = parseDiagram(source);
    for (const format of Object.keys(NOTATIONS[key].generators)) {
      const text = generate(model, format);
      assert.ok(typeof text === 'string' && text.trim().length > 10, `${name}: ${format}`);
      assert.doesNotMatch(text, /undefined|\[object Object\]|NaN/, `${name}: ${format}`);
    }
  }
});

test('D-10 the Mermaid and PlantUML export gives a file for each template of a supported notation, and refuses the others with a reason', () => {
  for (const [name, key, source] of ALL) {
    for (const format of ['mermaid', 'plantuml']) {
      const result = exportText(source, format);
      if (SUPPORTED_NOTATIONS.includes(key)) {
        assert.equal(result.ok, true, `${name}: ${format}: ${result.reason}`);
        assert.match(result.text, /dslkit-source/, name);
      } else {
        assert.deepEqual([result.ok, result.reason], [false, 'notation'], `${name}: ${format}`);
      }
    }
  }
});

test('D-11 the DDL of an entity-relationship template builds in both dialects and both languages', () => {
  for (const key of NOTATION_KEYS.filter((item) => item === 'erd')) {
    for (const source of [TEMPLATES[key], TEMPLATES_RU[key]]) {
      for (const dialect of ['postgres', 'sqlite']) {
        for (const lang of ['ru', 'en']) {
          const { ok, ddl } = erdToDdl(source, lang, dialect);
          assert.equal(ok, true, `${dialect}/${lang}`);
          assert.match(ddl, /CREATE TABLE/, `${dialect}/${lang}`);
        }
      }
    }
  }
});

test('D-12 golden SVG files: one for each notation and variant, and none left over for a removed notation', () => {
  const dir = root('labs/06-async-api-storage/golden/');
  const expected = new Set(NOTATION_KEYS.flatMap((key) => ['en', 'ru', 'empty'].map((variant) => `${key}.${variant}.golden.svg`)));
  const present = new Set(readdirSync(dir));
  assert.deepEqual(
    [...expected].filter((file) => !present.has(file)),
    [],
    'missing',
  );
  // The C4 views (containers, components, code, dynamic, deployment) have their own files besides the three of the notation.
  assert.deepEqual(
    [...present].filter((file) => !expected.has(file) && !/^c4-[a-z]+\.golden\.svg$/.test(file)),
    [],
    'orphans',
  );
});

test('D-13 golden export files: a file for each generator of each notation, and none left over', () => {
  const dir = root('labs/06-async-api-storage/golden-export/');
  const expected = NOTATION_KEYS.flatMap((key) => Object.keys(NOTATIONS[key].generators).map((format) => `${key}.${format}.golden.txt`));
  const present = readdirSync(dir).filter((file) => /\.golden\.txt$/.test(file) && !/\.mermaid\.file\.|\.plantuml\.file\./.test(file));
  assert.deepEqual(
    expected.filter((file) => !present.includes(file)),
    [],
    'missing',
  );
  const known = new Set(expected);
  const stray = present.filter((file) => !known.has(file) && NOTATION_KEYS.includes(file.split('.')[0]) === false);
  assert.deepEqual(stray, [], 'orphans');
});

test('D-14 the count of notations in the current docs and pages equals the registry', () => {
  const files = [
    'README.md',
    'docs/PROJECT-STATE.md',
    'docs/PROJECT-STATE.en.md',
    'docs/STATUS-CHECKLIST.md',
    'docs/STATUS-CHECKLIST.en.md',
    'site/index.html',
    'site/en/index.html',
    'site/compare.html',
    'site/en/compare.html',
    'site/js/docs/content.ru.js',
    'site/js/docs/content.en.js',
    'site/llms.txt',
    'site/llms-full.txt',
  ];
  const claim = /(?:\b(\d{2})\s+(?:нотаци|notation)|(?:Все|All|всего|in all)\s+(\d{2})\b)/gi;
  const wrong = [];
  let seen = 0;
  for (const file of files.filter((item) => existsSync(root(item)))) {
    for (const match of readFileSync(root(file), 'utf8').matchAll(claim)) {
      seen += 1;
      const count = Number(match[1] ?? match[2]);
      if (count !== NOTATION_KEYS.length) wrong.push(`${file}: says ${count}, the registry has ${NOTATION_KEYS.length}`);
    }
  }
  assert.ok(seen >= 8, 'the scan found too few claims');
  assert.deepEqual(wrong, []);
});

test(
  'D-15 the list of notation names in the docs of the editor covers every notation of the registry',
  { todo: 'open: the Gantt chart is missing from the list of names' },
  () => {
    const text = readFileSync(root('site/js/docs/content.en.js'), 'utf8');
    const line = text.split('\n').find((item) => /^\d+ notations:/.test(item)) ?? '';
    const missing = NOTATION_KEYS.map((key) => NOTATIONS[key].short.split(' ')[0].toLowerCase()).filter((word) => !line.toLowerCase().includes(word));
    assert.deepEqual([...new Set(missing)], []);
  },
);
