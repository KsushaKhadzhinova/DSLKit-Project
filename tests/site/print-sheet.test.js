import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SHEETS, orientationFor, printPage } from '../../site/js/utils/print-sheet.js';

const base = { title: 'A & B', svgText: '<?xml version="1.0"?>\n<svg viewBox="0 0 10 10"></svg>', width: 400, height: 200 };

test('the sheet size and orientation set the page of the printer', () => {
  assert.match(printPage({ ...base, sheet: 'A3' }), /size:420mm 297mm/, 'a wide drawing lies');
  assert.match(printPage({ ...base, width: 100, height: 300 }), /size:210mm 297mm/, 'a tall drawing stands');
  assert.match(printPage({ ...base, orientation: 'portrait' }), /size:210mm 297mm/);
  assert.match(printPage({ ...base, orientation: 'landscape', sheet: 'Letter' }), /size:279mm 216mm/);
  assert.match(printPage({ ...base, sheet: 'unknown', orientation: 'nonsense' }), /size:297mm 210mm/, 'unknown values fall back');
  assert.equal(orientationFor('portrait', 1, 2), 'portrait');
  assert.deepEqual(Object.keys(SHEETS), ['A5', 'A4', 'A3', 'A2', 'Letter']);
});

test('the frame is none, simple or with a title block, in both languages', () => {
  assert.doesNotMatch(printPage({ ...base, frame: 'none' }), /border:0\.5mm solid #000}|<table/);
  const simple = printPage(base);
  assert.match(simple, /border:0\.5mm solid #000/);
  assert.doesNotMatch(simple, /<table/);
  const stamp = printPage({ ...base, frame: 'stamp', notation: 'BPMN', date: '2026-12-27', sheet: 'A4' });
  assert.match(stamp, /<th>Наименование<\/th><td>A &amp; B<\/td><th>Нотация<\/th><td>BPMN<\/td>/);
  assert.match(stamp, /<td>2026-12-27<\/td>/);
  assert.match(printPage({ ...base, frame: 'stamp', lang: 'en' }), /<th>Title<\/th>/);
  assert.doesNotMatch(stamp, /<\?xml/);
  assert.match(printPage({ ...base, title: '' }), /<title>Без названия<\/title>/);
  assert.match(printPage({ ...base, title: '', lang: 'en' }), /<title>Untitled<\/title>/);
});

test('a title block of an untitled drawing names it untitled, and the language of the page is normalised', () => {
  assert.match(printPage({ ...base, title: '', frame: 'stamp', lang: 'en' }), /<td>Untitled<\/td>/);
  assert.match(printPage({ ...base, lang: 'de' }), /<html lang="ru">/);
});
