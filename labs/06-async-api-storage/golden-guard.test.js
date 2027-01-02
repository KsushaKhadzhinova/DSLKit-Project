// Guard of the golden files against blind updates: the count never drops, no file is empty, nothing depends on time or line endings.
// Lowering "min" in golden-manifest.json is the explicit step that allows removing golden files; raising it is welcome.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('./', import.meta.url));
const manifest = JSON.parse(readFileSync(`${ROOT}golden-manifest.json`, 'utf8'));
// A date with a time or a stamp like "generated at" makes a golden file depend on the clock.
const TIME = /\b\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}|\bgenerated (at|on)\b|\bDate\.now\b/i;

for (const [dir, { ext, min }] of Object.entries(manifest)) {
  const files = readdirSync(`${ROOT}${dir}`).filter((name) => name.includes(ext));
  test(`golden guard: ${dir} keeps at least ${min} files`, () => {
    assert.ok(
      files.length >= min,
      `${dir} has ${files.length} golden files, the manifest requires ${min}: lower "min" in golden-manifest.json only on purpose`,
    );
  });
  test(`golden guard: ${dir} files are not empty and stable`, () => {
    for (const name of files) {
      const text = readFileSync(`${ROOT}${dir}/${name}`, 'utf8');
      assert.ok(text.trim().length > 20, `${dir}/${name} is empty or a stub`);
      assert.ok(!text.includes('\r'), `${dir}/${name} has CRLF line endings`);
      assert.ok(!TIME.test(text), `${dir}/${name} contains a timestamp and depends on the clock`);
    }
  });
}

test('golden guard: update mode is never on in CI', () => {
  assert.ok(!(process.env.CI && process.env.UPDATE_GOLDEN === '1'), 'UPDATE_GOLDEN=1 must not be set in CI');
});
