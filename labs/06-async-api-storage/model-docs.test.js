import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inflateRawSync } from 'node:zlib';
import { JSDOM } from 'jsdom';
import { TEMPLATES } from '../../site/js/notations/index.js';
import { docModel, docxFile, markdownDoc, sheetSvg } from '../../site/js/utils/model-docs.js';

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47]);
const unzip = (bytes) => {
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  const files = {};
  let at = 0;
  while (view.getUint32(at, true) === 0x04034b50) {
    const size = view.getUint32(at + 18, true);
    const nameLength = view.getUint16(at + 26, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 30, at + 30 + nameLength));
    const body = bytes.subarray(at + 30 + nameLength, at + 30 + nameLength + size);
    files[name] = view.getUint16(at + 8, true) === 8 ? inflateRawSync(body) : body;
    at += 30 + nameLength + size;
  }
  return files;
};
const text = (bytes) => new TextDecoder().decode(bytes);
const xml = (string) => new JSDOM(string, { contentType: 'text/xml' }).window.document;

test('the model has the title, the notation and the tables of blocks and links', () => {
  const model = docModel(TEMPLATES.gost, 'ru', '27.12.2026');
  assert.equal(model.title, 'Sum of numbers');
  assert.equal(model.blocks.length, 8);
  assert.deepEqual(model.blocks[0], ['s', 'start', 'Start']);
  assert.deepEqual(model.links[0], ['Start', 'Input n', 'нет']);
  const bare = docModel('diagram gost "T"\nprocess a ""\nprocess b "B"\nflow a -> b', 'en');
  assert.deepEqual(bare.blocks[0], ['a', 'process', 'none']);
  assert.deepEqual(bare.links[0], ['a', 'B', 'none']);
  assert.equal(docModel('', 'xx').words.untitled, 'Без названия');
  assert.equal(docModel('', 'en').title, 'Untitled');
});

test('the Markdown has captions in the form of GOST 7.32 and escapes the bars of tables', () => {
  const ru = markdownDoc(docModel(TEMPLATES.gost, 'ru'), 'sum.svg');
  assert.match(ru, /^# Sum of numbers/);
  assert.match(ru, /!\[Рисунок 1 – Sum of numbers\]\(sum\.svg\)\n\n\*Рисунок 1 – Sum of numbers\*/);
  assert.match(ru, /\*\*Таблица 1 – Блоки диаграммы\*\*\n\n\| Идентификатор \| Тип \| Текст \|/);
  assert.match(ru, /\*\*Таблица 2 – Связи диаграммы\*\*/);
  assert.match(ru, /## Код диаграммы\n\n```\n/);
  const en = markdownDoc(docModel('diagram gost "A|B"\nprocess a "x|y"', 'en'));
  assert.match(en, /x\\\|y/);
  assert.match(en, /Table 1 – Blocks of the diagram/);
  assert.doesNotMatch(en, /!\[/);
});

test('the PDF sheet has the frame 20 and 5 mm, the title block and the caption', () => {
  const model = docModel(TEMPLATES.gost, 'en', '27.12.2026');
  const wide = xml(sheetSvg(model, '<?xml version="1.0"?>\n<svg viewBox="0 0 10 10"></svg>', 1500, 600)).documentElement;
  assert.equal(wide.getAttribute('width'), String(297 * (96 / 25.4)));
  const frame = wide.querySelectorAll('rect')[1];
  assert.equal(Number(frame.getAttribute('x')).toFixed(2), (20 * (96 / 25.4)).toFixed(2));
  assert.equal(Number(frame.getAttribute('y')).toFixed(2), (5 * (96 / 25.4)).toFixed(2));
  const texts = [...wide.querySelectorAll('text')].map((node) => node.textContent);
  assert.ok(texts.includes('Figure 1 – Sum of numbers'));
  assert.ok(texts.includes('Title') && texts.includes('Sheet') && texts.includes('27.12.2026'));
  assert.equal(wide.querySelectorAll('svg').length, 1);
  const tall = xml(sheetSvg(model, '<svg></svg>', 400, 900)).documentElement;
  assert.equal(tall.getAttribute('width'), String(210 * (96 / 25.4)));
});

test('a drawing that already has width and height gives valid XML with one size on the inner svg', () => {
  const model = docModel(TEMPLATES.gost, 'en', '27.12.2026');
  const drawing = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200" x="5" viewBox="0 0 300 200"><rect/></svg>';
  const sheet = xml(sheetSvg(model, drawing, 300, 200)).documentElement;
  const inner = sheet.querySelectorAll('svg')[0];
  assert.equal(inner.getAttribute('viewBox'), '0 0 300 200');
  assert.equal(inner.attributes.length, 7);
  const bare = xml(sheetSvg(model, '<svg width="50" height="50"></svg>', 50, 50)).documentElement;
  assert.equal(bare.querySelector('svg').getAttribute('viewBox'), '0 0 50 50');
});

test('a long title is wrapped in the title block and stays inside the sheet', () => {
  const words = `${'Word '.repeat(12)}end`;
  for (const title of ['x'.repeat(200), words, `${'y'.repeat(40)} tail`, 'short', `${'z'.repeat(30)}${' '.repeat(3)}${'q'.repeat(5)}`]) {
    const model = { ...docModel(TEMPLATES.gost, 'en', '27.12.2026'), title };
    const sheet = xml(sheetSvg(model, '<svg></svg>', 400, 300)).documentElement;
    const cell = [...sheet.querySelectorAll('text')].find((node) => node.querySelector('tspan'));
    const lines = [...cell.querySelectorAll('tspan')].map((node) => node.textContent);
    assert.ok(lines.length <= 2);
    assert.ok(
      lines.every((line) => line.length <= 48),
      lines.join('|'),
    );
  }
});

test('the Word file has the frame, the title block in the footer, the figure and the captions', () => {
  const model = docModel(TEMPLATES.gost, 'ru', '27.12.2026');
  const files = unzip(docxFile(model, PNG, 1500, 600));
  assert.deepEqual(Object.keys(files), [
    '[Content_Types].xml',
    '_rels/.rels',
    'word/document.xml',
    'word/styles.xml',
    'word/footer1.xml',
    'word/_rels/document.xml.rels',
    'word/media/figure.png',
  ]);
  for (const [name, bytes] of Object.entries(files)) if (!name.endsWith('.png')) assert.equal(xml(text(bytes)).querySelector('parsererror'), null, name);
  const document = text(files['word/document.xml']);
  assert.match(document, /Рисунок 1 – Sum of numbers/);
  assert.match(document, /Таблица 1 – Блоки диаграммы/);
  assert.match(document, /Таблица 2 – Связи диаграммы/);
  assert.ok(document.indexOf('Таблица 1') < document.indexOf('<w:tbl>'), 'the caption of a table is above it');
  assert.ok(document.indexOf('<w:drawing>') < document.indexOf('Рисунок 1'), 'the caption of a figure is under it');
  assert.match(document, /<w:pgBorders w:offsetFrom="text">/);
  assert.match(document, /w:left="1134"/);
  const footer = text(files['word/footer1.xml']);
  assert.match(footer, /Наименование/);
  assert.match(footer, /27\.12\.2026/);
  assert.match(footer, /PAGE/);
  assert.deepEqual([...files['word/media/figure.png']], [...PNG]);
  const small = text(unzip(docxFile(docModel(TEMPLATES.gost, 'en'), PNG, 100, 50))['word/document.xml']);
  assert.match(small, /Figure 1 – Sum of numbers/);
  assert.match(small, /cx="952500"/);
});
