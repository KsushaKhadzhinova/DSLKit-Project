import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jpegSize, pdfFromJpeg } from '../../site/js/utils/pdf-file.js';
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
