// Finds what is wrong in the geometry of a drawing: text over text, a label on a symbol or a line, symbols on symbols, a line through a foreign symbol, arrows laid on top of each other.
import { textWidth } from '../../site/js/notations/common.js';

const num = (tag, name) => {
  const match = new RegExp(`\\s${name}="(-?[\\d.]+)"`).exec(tag);
  return match ? Number(match[1]) : 0;
};
const unescape = (value) =>
  value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');

// Boxes [x1, y1, x2, y2] of the symbols of one node: rectangles, circles, ellipses, polygons and closed paths.
const shapeBoxes = (markup) => {
  const boxes = [];
  for (const [tag] of markup.matchAll(/<rect [^>]*>/g))
    boxes.push([num(tag, 'x'), num(tag, 'y'), num(tag, 'x') + num(tag, 'width'), num(tag, 'y') + num(tag, 'height')]);
  for (const [tag] of markup.matchAll(/<circle [^>]*>/g))
    boxes.push([num(tag, 'cx') - num(tag, 'r'), num(tag, 'cy') - num(tag, 'r'), num(tag, 'cx') + num(tag, 'r'), num(tag, 'cy') + num(tag, 'r')]);
  for (const [tag] of markup.matchAll(/<ellipse [^>]*>/g))
    boxes.push([num(tag, 'cx') - num(tag, 'rx'), num(tag, 'cy') - num(tag, 'ry'), num(tag, 'cx') + num(tag, 'rx'), num(tag, 'cy') + num(tag, 'ry')]);
  for (const [, points] of markup.matchAll(/<polygon points="([^"]*)"/g)) {
    const xs = points
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    const px = xs.filter((_, index) => index % 2 === 0);
    const py = xs.filter((_, index) => index % 2 === 1);
    boxes.push([Math.min(...px), Math.min(...py), Math.max(...px), Math.max(...py)]);
  }
  return boxes;
};
const union = (boxes) => boxes.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);

const textBox = (tag, content) => {
  const size = num(tag, 'font-size') || 12;
  const width = textWidth(content, size) * (/font-weight="700"/.test(tag) ? 1.08 : 1);
  const x = num(tag, 'x');
  const anchor = /text-anchor="(\w+)"/.exec(tag)?.[1] ?? 'start';
  const left = anchor === 'middle' ? x - width / 2 : anchor === 'end' ? x - width : x;
  const y = num(tag, 'y');
  const centre = /dy="0\.35em"/.test(tag) ? y : y - size * 0.3;
  return [left, centre - size * 0.5, left + width, centre + size * 0.5];
};

// The geometry of a drawing: nodes with their symbols, free texts (labels), and the points of every line.
export const geometry = (svg) => {
  const nodes = [];
  const body = svg.replace(/<defs>[\s\S]*?<\/defs>/, '');
  let rest = body;
  for (const match of body.matchAll(/<g class="[^"]*notation__node[^"]*"([^>]*)>([\s\S]*?)<\/g>(?=<g |<path |<text |<\/svg>|<rect |<line )/g)) {
    const shapes = shapeBoxes(match[2]);
    if (shapes.length > 0) nodes.push({ id: /data-id="([^"]*)"/.exec(match[1])?.[1] ?? '?', box: union(shapes), markup: match[2] });
  }
  for (const node of nodes) rest = rest.replace(node.markup, '');
  const texts = [];
  for (const [, tag, content] of rest.matchAll(/<text ([^>]*)>([^<]*)<\/text>/g)) {
    const text = unescape(content);
    texts.push({ text, box: textBox(` ${tag}`, text), edgeLabel: false });
  }
  const own = [];
  for (const node of nodes)
    for (const [, tag, content] of node.markup.matchAll(/<text ([^>]*)>([^<]*)<\/text>/g))
      own.push({ text: unescape(content), box: textBox(` ${tag}`, unescape(content)), node: node.id });
  const lines = [];
  for (const [, id, d] of body.matchAll(/<path class="[^"]*notation__edge[^"]*"(?: id="([^"]*)")? d="([^"]*)"/g)) lines.push({ id, points: pathPoints(d) });
  return { nodes, texts, own, lines };
};

// Points of a path of the edges: M, L, H, V and Q are enough, a curve is cut into short pieces.
const pathPoints = (d) => {
  const points = [];
  let x = 0;
  let y = 0;
  for (const [, command, args] of d.matchAll(/([MLHVQ])([^MLHVQZ]*)/g)) {
    const values = args
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    if (command === 'M' || command === 'L') [x, y] = values;
    else if (command === 'H') [x] = values;
    else if (command === 'V') [y] = values;
    else {
      const [cx, cy, ex, ey] = values;
      for (let t = 0.1; t < 1; t += 0.1)
        points.push([(1 - t) ** 2 * x + 2 * (1 - t) * t * cx + t * t * ex, (1 - t) ** 2 * y + 2 * (1 - t) * t * cy + t * t * ey]);
      [x, y] = [ex, ey];
    }
    points.push([x, y]);
  }
  return points;
};

const overlap = (a, b, gap = 0) => a[0] < b[2] - gap && b[0] < a[2] - gap && a[1] < b[3] - gap && b[1] < a[3] - gap;
const inside = (outer, inner) => outer[0] <= inner[0] && outer[1] <= inner[1] && outer[2] >= inner[2] && outer[3] >= inner[3];
const near = (box, [x, y], margin) => x > box[0] - margin && x < box[2] + margin && y > box[1] - margin && y < box[3] + margin;
const segments = (points) => points.slice(1).map((point, index) => [points[index], point]);
const along = ([[ax, ay], [bx, by]], step = 3) => {
  const length = Math.hypot(bx - ax, by - ay);
  return Array.from({ length: Math.floor(length / step) + 1 }, (_, index) => [
    ax + ((bx - ax) * index * step) / Math.max(length, 1),
    ay + ((by - ay) * index * step) / Math.max(length, 1),
  ]);
};

export const defects = (svg) => {
  const { nodes, texts, own, lines } = geometry(svg);
  const found = [];
  // The text of one node does not meet another text, and a free label does not meet any text.
  const all = [...own.map((item) => ({ ...item, from: item.node })), ...texts.map((item) => ({ ...item, from: null }))];
  all.forEach((a, i) =>
    all.slice(i + 1).forEach((b) => {
      if (overlap(a.box, b.box, -1)) found.push(`text "${a.text}" overlaps text "${b.text}"`);
    }),
  );
  // A free label does not lie on a symbol of any node.
  texts.forEach((label) =>
    nodes.forEach((node) => {
      if (overlap(label.box, node.box, 1) && !inside(node.box, label.box)) found.push(`label "${label.text}" crosses node ${node.id}`);
    }),
  );
  // Nodes do not lie on each other, except a node that contains the other whole (a package, a boundary).
  nodes.forEach((a, i) =>
    nodes.slice(i + 1).forEach((b) => {
      if (overlap(a.box, b.box, 1) && !inside(a.box, b.box) && !inside(b.box, a.box)) found.push(`nodes ${a.id} and ${b.id} overlap`);
    }),
  );
  // A line does not pass through a node that is not at its ends and does not contain it.
  lines.forEach((line) => {
    const ends = [line.points[0], line.points.at(-1)];
    nodes.forEach((node) => {
      if (ends.some((end) => near(node.box, end, 3))) return;
      if (ends.every((end) => near(node.box, end, 0))) return;
      const shrunk = [node.box[0] + 3, node.box[1] + 3, node.box[2] - 3, node.box[3] - 3];
      if (shrunk[0] >= shrunk[2] || shrunk[1] >= shrunk[3]) return;
      if (segments(line.points).some((segment) => along(segment).some((point) => near(shrunk, point, 0))))
        found.push(`line ${line.id} passes through node ${node.id}`);
    });
  });
  // A label has a white halo and may lie on the line it describes (the nearest one), but not on any other line.
  texts.forEach((label) => {
    const centre = [(label.box[0] + label.box[2]) / 2, (label.box[1] + label.box[3]) / 2];
    const box = [label.box[0] + 1, label.box[1] + 2, label.box[2] - 1, label.box[3] - 2];
    const hit = lines.filter((line) =>
      segments(line.points).some((segment) => along(segment, 2).some(([x, y]) => x > box[0] && x < box[2] && y > box[1] && y < box[3])),
    );
    const gap = (line) => Math.min(...segments(line.points).map((segment) => distance(centre, segment)));
    const own = hit.length > 0 ? hit.reduce((one, two) => (gap(two) < gap(one) ? two : one)) : null;
    hit.filter((line) => line !== own).forEach((line) => found.push(`label "${label.text}" lies on line ${line.id}`));
  });
  // Two lines do not run along each other (merged arrows).
  lines.forEach((a, i) =>
    lines.slice(i + 1).forEach((b) => {
      const close = segments(a.points)
        .flatMap((segment) => along(segment, 2))
        .filter((point) => segments(b.points).some((other) => distance(point, other) < 2.5));
      if (close.length > 6) found.push(`lines ${a.id} and ${b.id} run along each other`);
    }),
  );
  return found;
};

const distance = ([x, y], [[ax, ay], [bx, by]]) => {
  const dx = bx - ax;
  const dy = by - ay;
  const t = dx === 0 && dy === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
};
