import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crosses, hits, lengthsOf, placeLabels } from '../../site/js/notations/routing.js';

const build = (count) => {
  const wanted = [];
  const fixed = [];
  for (let i = 0; i < count; i += 1) {
    const x = (i % 40) * 90;
    const y = Math.floor(i / 40) * 70;
    wanted.push({
      points: [
        { x, y },
        { x: x + 60, y },
        { x: x + 60, y: y + 40 },
      ],
      lines: ['edge'],
    });
    if (i % 3 === 0) fixed.push({ x0: x + 10, y0: y - 30, x1: x + 40, y1: y - 10 });
  }
  return { wanted, fixed };
};

// The previous implementation, pair by pair, as the reference for the layout.
const naive = (wanted, fixed, measure, lineHeight) => {
  const taken = [...fixed];
  const runs = wanted.flatMap((item) => lengthsOf(item.points));
  return wanted.map((item) => {
    const width = measure(item.lines[0]);
    const height = lineHeight;
    const mine = lengthsOf(item.points).sort((a, b) => Number(b.a.y === b.b.y) - Number(a.a.y === a.b.y) || b.length - a.length);
    const spots = mine.flatMap((run) => {
      const [x0, x1] = [Math.min(run.a.x, run.b.x), Math.max(run.a.x, run.b.x)];
      const [y0, y1] = [Math.min(run.a.y, run.b.y), Math.max(run.a.y, run.b.y)];
      if (run.a.y === run.b.y) {
        const above = y0 - 3 - height;
        const below = y0 + 3;
        return [
          { x0: x0 + 6, y0: above, x1: x0 + 6 + width, y1: above + height },
          { x0: (x0 + x1 - width) / 2, y0: above, x1: (x0 + x1 + width) / 2, y1: above + height },
          { x0: x1 - 6 - width, y0: above, x1: x1 - 6, y1: above + height },
          { x0: (x0 + x1 - width) / 2, y0: below, x1: (x0 + x1 + width) / 2, y1: below + height },
          { x0: x0 + 6, y0: below, x1: x0 + 6 + width, y1: below + height },
        ];
      }
      const right = x0 + 5;
      const left = x0 - 5 - width;
      const mid = (y0 + y1 - height) / 2;
      return [
        { x0: right, y0: mid, x1: right + width, y1: mid + height },
        { x0: left, y0: mid, x1: left + width, y1: mid + height },
        { x0: right, y0: y0 + 4, x1: right + width, y1: y0 + 4 + height },
        { x0: right, y0: y1 - 4 - height, x1: right + width, y1: y1 - 4 },
        { x0: left, y0: y0 + 4, x1: left + width, y1: y0 + 4 + height },
      ];
    });
    const spot = spots.find((s) => !taken.some((r) => hits(s, r)) && !runs.some((r) => crosses(r.a, r.b, s, 0))) ?? spots[0];
    taken.push(spot);
    return { x: spot.x0, y: spot.y0 };
  });
};

test('placeLabels: the grid gives the same layout as the pair-by-pair search', () => {
  const { wanted, fixed } = build(120);
  const out = placeLabels(wanted, fixed, { size: 12, lineHeight: 14 });
  const want = naive(wanted, fixed, () => out[0].width, 14);
  assert.deepEqual(
    out.map((l) => ({ x: l.x, y: l.y - 14 + 3 })),
    want,
  );
});

test('placeLabels: 2000 edges are placed in well under the quadratic time', () => {
  const { wanted, fixed } = build(2000);
  const started = performance.now();
  const out = placeLabels(wanted, fixed, { size: 12, lineHeight: 14 });
  const took = performance.now() - started;
  assert.equal(out.length, 2000);
  assert.ok(took < 20000, `took ${took} ms`);
});
