import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluate, ratio } from './helpers/contrast.mjs';

test('contrast of the reference pair is computed per WCAG', () => {
  assert.equal(Math.round(ratio('#000000', '#ffffff')), 21);
});

test('every token pair meets AA in all themes (4.5 text, 3 borders and controls)', () => {
  const rows = evaluate();
  assert.ok(rows.length > 100);
  const bad = rows.filter((r) => r.ratio < r.min).map((r) => `${r.theme} ${r.fg} on ${r.bg}: ${r.ratio.toFixed(2)} < ${r.min}`);
  assert.deepEqual(bad, []);
});
