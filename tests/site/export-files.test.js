import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jpegSize, MAX_PAGE_POINTS, pdfFromJpeg } from '../../site/js/utils/pdf-file.js';
import { crc32, zipFiles } from '../../site/js/utils/zip-writer.js';

const text = (bytes) => new TextDecoder().decode(bytes);

test('crc32 of a known string', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});

test('a ZIP lists the files with their names, sizes and checksums, and reads back', () => {
  const bytes = zipFiles([
    { name: 'a.txt', data: 'hello' },
    { name: 'папка/б.bin', data: Uint8Array.from([1, 2, 3]) },
  ]);
  const view = new DataView(bytes.buffer);
  assert.equal(view.getUint32(bytes.length - 22, true), 0x06054b50);
  assert.equal(view.getUint16(bytes.length - 22 + 10, true), 2);
  const centralAt = view.getUint32(bytes.length - 22 + 16, true);
  assert.equal(view.getUint32(centralAt, true), 0x02014b50);
  assert.equal(view.getUint32(0, true), 0x04034b50);
  assert.equal(text(bytes.subarray(30, 35)), 'a.txt');
  assert.equal(text(bytes.subarray(35, 40)), 'hello');
  assert.equal(view.getUint32(14, true), crc32(new TextEncoder().encode('hello')));
  assert.deepEqual(zipFiles([{ name: 'a.txt', data: 'hello' }]), zipFiles([{ name: 'a.txt', data: 'hello' }]));
});

// SOI, an APP0 segment of 4 bytes, SOF0 with height 30 and width 50.
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0, 0, 0xff, 0xc0, 0x00, 0x0b, 8, 0x00, 0x1e, 0x00, 0x32, 3, 0, 0, 0, 0xff, 0xd9]);

test('the size of a JPEG is read from its frame header, other bytes give null', () => {
  assert.deepEqual(jpegSize(JPEG), { width: 50, height: 30 });
  assert.equal(jpegSize(Uint8Array.from([1, 2, 3, 4])), null);
  assert.equal(jpegSize(Uint8Array.from([0xff, 0xd8, 0x00, 0x00, 0, 0, 0, 0, 0, 0, 0, 0])), null);
  assert.equal(jpegSize(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0, 0, 0xff, 0xe0, 0x00, 0x02])), null);
});

test('a PDF holds one page with the picture and a table of the objects', () => {
  const pdf = text(pdfFromJpeg({ jpeg: JPEG, width: 400.4, height: 300 }));
  assert.match(pdf, /^%PDF-1\.4/);
  assert.match(pdf, /\/MediaBox \[0 0 400 300\]/);
  assert.match(pdf, /\/Width 50 \/Height 30/);
  assert.match(pdf, /\/Filter \/DCTDecode/);
  assert.match(pdf, /%%EOF\n$/);
  const start = Number(/startxref\n(\d+)/.exec(pdf)[1]);
  assert.equal(pdf.slice(start, start + 4), 'xref');
  assert.throws(() => pdfFromJpeg({ jpeg: Uint8Array.from([1, 2, 3, 4]), width: 1, height: 1 }), /not a JPEG/);
});

test('the page stream is valid: cm has exactly six numbers and the matrix fills the page', () => {
  const pdf = text(pdfFromJpeg({ jpeg: JPEG, width: 400.4, height: 300 }));
  const stream = /stream\n(q [^\n]*Q)\nendstream/.exec(pdf)[1];
  const tokens = stream.split(' ');
  const at = tokens.indexOf('cm');
  const numbers = tokens.slice(tokens.lastIndexOf('q', at) + 1, at);
  assert.equal(numbers.length, 6);
  assert.deepEqual(numbers.map(Number), [400, 0, 0, 300, 0, 0]);
  assert.deepEqual(tokens.slice(at + 1), ['/Im0', 'Do', 'Q']);
});

test('a PDF page larger than the viewer limit is scaled down with the same proportions', () => {
  const pdf = text(pdfFromJpeg({ jpeg: JPEG, width: 28940, height: 14470 }));
  assert.match(pdf, new RegExp(`/MediaBox \\[0 0 ${MAX_PAGE_POINTS} ${MAX_PAGE_POINTS / 2}\\]`));
  assert.match(pdf, new RegExp(`q ${MAX_PAGE_POINTS} 0 0 ${MAX_PAGE_POINTS / 2} 0 0 cm`));
});

test('a JPEG size is found past fill bytes and markers without a length', () => {
  const filled = Uint8Array.from([
    0xff, 0xd8, 0xff, 0xff, 0xff, 0xe0, 0x00, 0x04, 0, 0, 0xff, 0x01, 0xff, 0xd0, 0xff, 0xc0, 0x00, 0x0b, 8, 0x00, 0x1e, 0x00, 0x32, 3, 0, 0, 0, 0xff, 0xd9,
  ]);
  assert.deepEqual(jpegSize(filled), { height: 30, width: 50 });
});

test('a JPEG whose scan or end comes before any frame header has no size', () => {
  const scan = Uint8Array.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x04, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const end = Uint8Array.from([0xff, 0xd8, 0xff, 0xd9, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(jpegSize(scan), null);
  assert.equal(jpegSize(end), null);
});
