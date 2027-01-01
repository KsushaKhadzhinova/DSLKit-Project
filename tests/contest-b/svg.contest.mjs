// Contest B (security): optional suite, not part of `npm test`. Run: node --test tests/contest-b/
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { sanitizeSvg } from '../../site/js/utils/dataParser.js';

const { DOMParser } = new JSDOM('').window;
const parser = new DOMParser();
const NS = 'xmlns="http://www.w3.org/2000/svg"';

test('B-05 an imported SVG cannot carry a filter that freezes the page', { todo: 'open: heavy filter primitives are allowed with any size' }, () => {
  const svg = sanitizeSvg(
    `<svg ${NS}><filter id="f"><feMorphology radius="100000"/><feTurbulence baseFrequency="0.01" numOctaves="1000"/></filter><rect width="9" height="9" filter="url(#f)"/></svg>`,
    parser,
  );
  const morph = svg.querySelector('feMorphology');
  const turb = svg.querySelector('feTurbulence');
  assert.ok(!morph || Number(morph.getAttribute('radius')) <= 50, 'radius must be dropped or clamped');
  assert.ok(!turb || Number(turb.getAttribute('numoctaves') ?? turb.getAttribute('numOctaves')) <= 8, 'numOctaves must be dropped or clamped');
});

test('B-06 a link in an imported SVG that opens a new tab carries rel=noopener noreferrer', { todo: 'open: rel is not forced' }, () => {
  const svg = sanitizeSvg(`<svg ${NS}><a href="https://example.org" target="_blank"><text>x</text></a></svg>`, parser);
  const link = svg.querySelector('a');
  assert.match(link.getAttribute('rel') ?? '', /noopener/);
});
