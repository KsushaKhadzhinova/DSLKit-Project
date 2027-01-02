import { textWidth } from './common.js';

const round = (value) => Math.round(value * 10) / 10;
const same = (a, b) => Math.abs(a - b) < 0.5;

// Drops repeated points and the middle point of three points on one line.
export const polyline = (points) => {
  const kept = points.filter((point, index) => index === 0 || !(same(point.x, points[index - 1].x) && same(point.y, points[index - 1].y)));
  return kept.filter((point, index) => {
    if (index === 0 || index === kept.length - 1) return true;
    const before = kept[index - 1];
    const after = kept[index + 1];
    return !((same(before.x, point.x) && same(point.x, after.x)) || (same(before.y, point.y) && same(point.y, after.y)));
  });
};

export const segmentsOf = (points) =>
  points
    .map((point, index) => {
      if (index === 0) return `M${round(point.x)} ${round(point.y)}`;
      const before = points[index - 1];
      if (same(before.y, point.y)) return `H${round(point.x)}`;
      if (same(before.x, point.x)) return `V${round(point.y)}`;
      return `L${round(point.x)} ${round(point.y)}`;
    })
    .join('');

export const lengthsOf = (points) =>
  points.slice(1).map((point, index) => ({ a: points[index], b: point, length: Math.abs(point.x - points[index].x) + Math.abs(point.y - points[index].y) }));

export const hits = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

// Whether the axis-aligned run a-b passes through the open rectangle.
export const crosses = (a, b, rect, margin = 0) =>
  hits(
    { x0: Math.min(a.x, b.x) - 0.2, x1: Math.max(a.x, b.x) + 0.2, y0: Math.min(a.y, b.y) - 0.2, y1: Math.max(a.y, b.y) + 0.2 },
    { x0: rect.x0 - margin, x1: rect.x1 + margin, y0: rect.y0 - margin, y1: rect.y1 + margin },
  );

export const route = { crosses, hits };

const candidatesFor = (run, width, height, gap) => {
  const horizontal = same(run.a.y, run.b.y);
  const [x0, x1] = [Math.min(run.a.x, run.b.x), Math.max(run.a.x, run.b.x)];
  const [y0, y1] = [Math.min(run.a.y, run.b.y), Math.max(run.a.y, run.b.y)];
  if (horizontal) {
    const above = y0 - gap - height;
    const below = y0 + gap;
    return [
      { x0: x0 + 6, y0: above, x1: x0 + 6 + width, y1: above + height },
      { x0: (x0 + x1 - width) / 2, y0: above, x1: (x0 + x1 + width) / 2, y1: above + height },
      { x0: x1 - 6 - width, y0: above, x1: x1 - 6, y1: above + height },
      { x0: (x0 + x1 - width) / 2, y0: below, x1: (x0 + x1 + width) / 2, y1: below + height },
      { x0: x0 + 6, y0: below, x1: x0 + 6 + width, y1: below + height },
    ];
  }
  const right = x0 + gap + 2;
  const left = x0 - gap - 2 - width;
  const mid = (y0 + y1 - height) / 2;
  return [
    { x0: right, y0: mid, x1: right + width, y1: mid + height },
    { x0: left, y0: mid, x1: left + width, y1: mid + height },
    { x0: right, y0: y0 + 4, x1: right + width, y1: y0 + 4 + height },
    { x0: right, y0: y1 - 4 - height, x1: right + width, y1: y1 - 4 },
    { x0: left, y0: y0 + 4, x1: left + width, y1: y0 + 4 + height },
  ];
};

// Puts a label beside a line of an arrow, on the first spot that touches no block, no other label and no other line.
// wanted: [{ points, lines }]; fixed: rectangles that must stay clear; returns label blocks ready to be written.
// A uniform grid over rectangles: answers "does any stored rectangle satisfy test" looking only at nearby cells.
const CELL = 64;
const cellsOf = (rect) => {
  const cells = [];
  const [a, b] = [Math.floor(rect.x0 / CELL), Math.floor(rect.x1 / CELL)];
  const [c, d] = [Math.floor(rect.y0 / CELL), Math.floor(rect.y1 / CELL)];
  for (let i = a; i <= b; i += 1) for (let j = c; j <= d; j += 1) cells.push(`${i}:${j}`);
  return cells;
};
const makeGrid = (rects) => {
  const cells = new Map();
  const add = (rect) =>
    cellsOf(rect).forEach((key) => {
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(rect);
    });
  rects.forEach(add);
  return { add, some: (area, test) => cellsOf(area).some((key) => (cells.get(key) ?? []).some(test)) };
};
const runBox = (run) => ({
  x0: Math.min(run.a.x, run.b.x) - 0.2,
  x1: Math.max(run.a.x, run.b.x) + 0.2,
  y0: Math.min(run.a.y, run.b.y) - 0.2,
  y1: Math.max(run.a.y, run.b.y) + 0.2,
});

export const placeLabels = (wanted, fixed, { size, lineHeight, near = false }) => {
  const taken = makeGrid(fixed);
  const runs = wanted.flatMap((item) => lengthsOf(item.points));
  const runGrid = makeGrid(runs.map((run) => ({ ...runBox(run), run })));
  const out = [];
  wanted.forEach((item) => {
    if (item.lines.length === 0) return;
    const width = Math.max(...item.lines.map((line) => textWidth(line, size)));
    const height = item.lines.length * lineHeight;
    const byLength = (a, b) => Number(same(b.a.y, b.b.y)) - Number(same(a.a.y, a.b.y)) || b.length - a.length;
    const byPath = (a, b) => Number(a.length < 24) - Number(b.length < 24);
    const mine = lengthsOf(item.points).sort(near ? byPath : byLength);
    const spots = mine.flatMap((run) => candidatesFor(run, width, height, 3));
    const free = (spot) => !taken.some(spot, (rect) => hits(spot, rect)) && !runGrid.some(spot, (box) => crosses(box.run.a, box.run.b, spot, 0));
    const spot = spots.find(free) ?? spots[0];
    taken.add(spot);
    out.push({ lines: item.lines, x: spot.x0, y: spot.y0 + lineHeight - 3, anchor: 'start', width, height });
  });
  return out;
};
