import assert from 'node:assert/strict';
import { test } from 'node:test';
import { textWidth } from '../../site/js/notations/common.js';
import { NOTATION_KEYS, TEMPLATES, parseDiagram, renderNotation } from '../../site/js/notations/index.js';

const attr = (tag, name) => {
  const found = new RegExp(`(?:^|\\s)${name}="(-?[\\d.]+)"`).exec(tag);
  return found ? Number(found[1]) : Number.NaN;
};

const extent = (markup) => {
  const xs = [];
  const ys = [];
  for (const [tag, kind] of [...markup.matchAll(/<(rect|circle|ellipse)\b[^>]*>/g)].map((item) => [item[0], item[1]])) {
    if (kind === 'rect') {
      const [x, y, w, h] = [attr(tag, 'x'), attr(tag, 'y'), attr(tag, 'width'), attr(tag, 'height')];
      if ([x, y, w, h].every(Number.isFinite) && w < 4000) {
        xs.push(x, x + w);
        ys.push(y, y + h);
      }
    } else {
      const rx = kind === 'circle' ? attr(tag, 'r') : attr(tag, 'rx');
      const ry = kind === 'circle' ? rx : attr(tag, 'ry');
      const [cx, cy] = [attr(tag, 'cx'), attr(tag, 'cy')];
      if ([cx, cy, rx, ry].every(Number.isFinite)) {
        xs.push(cx - rx, cx + rx);
        ys.push(cy - ry, cy + ry);
      }
    }
  }
  return xs.length === 0 ? null : { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
};

const blocksOf = (svg) =>
  [...svg.matchAll(/<g class="[^"]*notation__node[^"]*" data-id="([^"]+)"[^>]*>(.*?)<\/g>/gs)]
    .map((item) => ({ id: item[1], box: extent(item[2]), markup: item[2] }))
    .filter((item) => item.box);

const touches = (a, b) => a.x0 < b.x1 - 1 && b.x0 < a.x1 - 1 && a.y0 < b.y1 - 1 && b.y0 < a.y1 - 1;

test('no two blocks of a starter template overlap', () => {
  for (const key of NOTATION_KEYS) {
    const blocks = blocksOf(renderNotation(parseDiagram(TEMPLATES[key])));
    const clashes = [];
    blocks.forEach((a, index) =>
      blocks.slice(index + 1).forEach((b) => {
        if (touches(a.box, b.box)) clashes.push(`${a.id}/${b.id}`);
      }),
    );
    assert.deepEqual(clashes, [], `${key}: overlapping blocks`);
  }
});

test('the text of a block of a starter template fits inside the block', () => {
  for (const key of NOTATION_KEYS) {
    for (const { id, box, markup } of blocksOf(renderNotation(parseDiagram(TEMPLATES[key])))) {
      const shape = [...markup.matchAll(/<(?:rect)\b[^>]*>/g)][0]?.[0];
      if (!shape || !/<text\b/.test(markup)) continue;
      const width = attr(shape, 'width');
      if (!Number.isFinite(width)) continue;
      for (const line of markup.matchAll(/(<(?:text|tspan)\b[^>]*font-size="(\d+)"[^>]*>)([^<]+)</g)) {
        const size = Number(line[2]);
        const y = attr(line[1], 'y');
        if (size < 12 || !line[3].trim() || !(y > box.y0 && y < box.y1)) continue;
        assert.ok(textWidth(line[3], size) <= box.x1 - box.x0 + 1 || width > 4000, `${key} ${id}: "${line[3]}" runs past its block`);
      }
    }
  }
});
