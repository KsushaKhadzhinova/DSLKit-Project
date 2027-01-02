import { escapeXml, textWidth } from './common.js';
import { INK, MUTED, applyPositions, lineAttr, paint, svgDocument } from './svg.js';
import { crosses, placeLabels, polyline, segmentsOf } from './routing.js';
import { BAND_GAP, wrapRanks } from './wrap.js';
import { backEdgesOf, edgesAmong, rankOf } from './layers.js';

const MARGIN = 40;
const TITLE_BAND = 32;
const ROW_GAP = 64;
const COLUMN_GAP = 72;
const LANE_GAP = 26;
const LANE_STEP = 12;
const PAIR_OFFSET = 14;
const LABEL_SIZE = 11;
const LINE_HEIGHT = 13;
const round = (value) => Math.round(value * 10) / 10;

// The first branch of a node stays in its column, the others open new columns to the right; a node is placed once, so two blocks never share a cell.
const columnsOf = (nodes, edges, back) => {
  const kids = new Map(nodes.map((node) => [node.id, new Set()]));
  edges.forEach((edge) => back.has(edge) || kids.get(edge.from).add(edge.to));
  const column = new Map();
  let widest = -1;
  const visit = (id, at) => {
    column.set(id, at);
    widest = Math.max(widest, at);
    [...kids.get(id)].forEach((kid, index) => column.has(kid) || visit(kid, index === 0 ? at : widest + 1));
  };
  nodes.forEach((node) => column.has(node.id) || visit(node.id, widest + 1));
  return column;
};

const DROP = {
  box: () => 0,
  ellipse: (off, half) => half * (1 - Math.sqrt(Math.max(0, 1 - (off / half) ** 2))),
  diamond: (off, half, other) => Math.abs(off) * (other / half),
};

// A point in the middle of a side, moved along the side by off (parallel arrows) and back onto the outline.
const portOf = (item, side, off) => {
  const { x, y, w, h, cx, cy, outline } = item;
  if (side === 'top') return { x: cx + off, y: y + DROP[outline](off, w / 2, h / 2) };
  if (side === 'bottom') return { x: cx + off, y: y + h - DROP[outline](off, w / 2, h / 2) };
  if (side === 'left') return { x: x + DROP[outline](off, h / 2, w / 2), y: cy + off };
  return { x: x + w - DROP[outline](off, h / 2, w / 2), y: cy + off };
};

const FORWARD = [
  ['bottom', 'top'],
  ['right', 'top'],
  ['left', 'top'],
  ['right', 'left'],
  ['left', 'right'],
  ['right', 'right'],
  ['left', 'left'],
];
const BACK = [
  ['top', 'bottom'],
  ['right', 'right'],
  ['left', 'left'],
  ['left', 'right'],
  ['right', 'left'],
];
const PREFERENCE = [
  ['bottom', 'right', 'left'],
  ['right', 'left', 'bottom'],
  ['left', 'right', 'bottom'],
];

const boundsOf = (item, margin = 0) => ({ x0: item.x - margin, y0: item.y - margin, x1: item.x + item.w + margin, y1: item.y + item.h + margin });
const runsOf = (points) => points.slice(1).map((point, index) => [points[index], point]);
const cuts = (p, q, r, s) => {
  const vertical = Math.abs(p.x - q.x) < 0.5;
  if (vertical === Math.abs(r.x - s.x) < 0.5) return false;
  const [v0, v1] = vertical ? [p, q] : [r, s];
  const [h0, h1] = vertical ? [r, s] : [p, q];
  return v0.x > Math.min(h0.x, h1.x) && v0.x < Math.max(h0.x, h1.x) && h0.y > Math.min(v0.y, v1.y) && h0.y < Math.max(v0.y, v1.y);
};
const shares = (p, q, r, s) => {
  const vertical = Math.abs(p.x - q.x) < 0.5 && Math.abs(r.x - s.x) < 0.5 && Math.abs(p.x - r.x) < 1;
  const horizontal = Math.abs(p.y - q.y) < 0.5 && Math.abs(r.y - s.y) < 0.5 && Math.abs(p.y - r.y) < 1;
  if (vertical) return Math.min(Math.max(p.y, q.y), Math.max(r.y, s.y)) - Math.max(Math.min(p.y, q.y), Math.min(r.y, s.y)) > 2;
  return horizontal && Math.min(Math.max(p.x, q.x), Math.max(r.x, s.x)) - Math.max(Math.min(p.x, q.x), Math.min(r.x, s.x)) > 2;
};

// Candidate routes of one arrow in the abstract space where the flow goes down; each one is made of horizontal and vertical runs.
const candidatesOf = (a, b, off, ctx) => {
  const forward = b.cy > a.cy + 1;
  const lane = (side) => {
    const top = Math.min(a.y, b.y);
    const bottom = Math.max(a.y + a.h, b.y + b.h);
    let edge = side === 'right' ? Math.max(a.x + a.w, b.x + b.w) : Math.min(a.x, b.x);
    ctx.items.forEach((item) => {
      if (item === a || item === b || item.y + item.h <= top || item.y >= bottom) return;
      edge = side === 'right' ? Math.max(edge, item.x + item.w) : Math.min(edge, item.x);
    });
    const used = ctx.lanes.get(side) ?? 0;
    ctx.lanes.set(side, used + 1);
    return side === 'right' ? edge + LANE_GAP + used * LANE_STEP : edge - LANE_GAP - used * LANE_STEP;
  };
  const found = [];
  (forward ? FORWARD : BACK).forEach(([exit, enter]) => {
    const pa = portOf(a, exit, off);
    const pb = portOf(b, enter, off);
    let points = null;
    if (exit === 'bottom' && enter === 'top') {
      const turn = b.y - ROW_GAP / 2;
      points = Math.abs(pa.x - pb.x) < 0.5 ? [pa, pb] : [pa, { x: pa.x, y: turn }, { x: pb.x, y: turn }, pb];
    } else if (enter === 'top' && exit !== 'bottom') {
      if ((exit === 'right') === pb.x > pa.x) points = [pa, { x: pb.x, y: pa.y }, pb];
    } else if (exit !== enter && enter !== 'top' && exit !== 'top') {
      const ahead = exit === 'right' ? pb.x > pa.x + 12 : pb.x < pa.x - 12;
      if (ahead) points = [pa, { x: (pa.x + pb.x) / 2, y: pa.y }, { x: (pa.x + pb.x) / 2, y: pb.y }, pb];
    } else if (exit === enter && exit !== 'top') {
      const x = lane(exit);
      points = [pa, { x, y: pa.y }, { x, y: pb.y }, pb];
    } else if (exit === 'top' && Math.abs(pa.x - pb.x) < 0.5) points = [pa, pb];
    if (points) found.push({ exit, enter, points: polyline(points) });
  });
  return found;
};

// Wider than any margin of a block and than the tolerance of crosses(): a run farther than this from a block cannot touch it.
const REACH = 8;

// A uniform grid over boxes: a query gives every box that may touch the asked one (callers still test exactly), so the cost of a route
// depends on its neighbours and not on the size of the whole diagram. Every cost term is an integer, so the order of the sum does not matter.
const CELL = 240;
const gridOf = () => {
  const cells = new Map();
  const span = (lo, hi) => [Math.floor(lo / CELL), Math.floor(hi / CELL)];
  const each = (x0, y0, x1, y1, visit) => {
    const [i0, i1] = span(x0, x1);
    const [j0, j1] = span(y0, y1);
    for (let i = i0; i <= i1; i += 1) for (let j = j0; j <= j1; j += 1) visit(i * 65536 + j);
  };
  return {
    add: (entry, x0, y0, x1, y1) =>
      each(x0, y0, x1, y1, (key) => {
        const list = cells.get(key);
        if (list) list.push(entry);
        else cells.set(key, [entry]);
      }),
    near: (x0, y0, x1, y1) => {
      const found = new Set();
      each(x0, y0, x1, y1, (key) => (cells.get(key) ?? []).forEach((entry) => found.add(entry)));
      return found;
    },
  };
};

const costOf = (route, a, b, ctx) => {
  const runs = runsOf(route.points);
  let cost = 0;
  // Only a run that touches a block or another run can add to the cost, so every run asks the grids about its own thin box.
  runs.forEach(([p, q], index) => {
    const x0 = Math.min(p.x, q.x);
    const y0 = Math.min(p.y, q.y);
    const x1 = Math.max(p.x, q.x);
    const y1 = Math.max(p.y, q.y);
    ctx.itemGrid.near(x0 - REACH, y0 - REACH, x1 + REACH, y1 + REACH).forEach((item) => {
      const own = item === a || item === b;
      const touches = own ? index !== 0 && index !== runs.length - 1 : true;
      if (touches && crosses(p, q, boundsOf(item, own ? -2 : 4), 0)) cost += 1000;
    });
    ctx.runGrid.near(x0 - 1, y0 - 1, x1 + 1, y1 + 1).forEach(([r, s]) => {
      if (cuts(p, q, r, s)) cost += 6;
      if (shares(p, q, r, s)) cost += 40;
    });
  });
  const length = runs.reduce((sum, [p, q]) => sum + Math.abs(p.x - q.x) + Math.abs(p.y - q.y), 0);
  return cost + length / 100;
};

const labelMarkup = (label) =>
  label.lines
    .map(
      (line, index) =>
        `<text class="notation__edge-label" x="${round(label.x)}" y="${round(label.y + index * LINE_HEIGHT)}" text-anchor="${label.anchor}" font-size="${LABEL_SIZE}" fill="${MUTED}" stroke="#ffffff" stroke-width="3" paint-order="stroke">${escapeXml(line)}</text>`,
    )
    .join('');

const arrowAttrs = (look) =>
  `fill="none" stroke="${INK}" stroke-width="1.5"${look.dash ? ' stroke-dasharray="6 4"' : ''}${look.end ? ` marker-end="url(#m-${look.end})"` : ''}`;

const turned = (item) => ({ ...item, x: item.y, y: item.x, w: item.h, h: item.w, cx: item.cy, cy: item.cx });
const flip = (point) => ({ x: point.y, y: point.x });

// Layered layout with square-cornered arrows: flowcharts run from the top down, data flow diagrams from the left to the right.
// size(node) -> { w, h, outline, lines }; draw(item) -> SVG of the block; look(edge) -> { start, end, dash }.
export const renderFlow = ({ title, nodes, edges, size, draw, look, labelOf, direction = 'TB', attached, pad = { x: 0, y: 0 } }) => {
  const known = edgesAmong(nodes, edges);
  const grid = nodes.filter((node) => !attached(node));
  const flows = edgesAmong(grid, known);
  const back = backEdgesOf(grid, flows);
  const rank = rankOf(grid, flows, back);
  const column = columnsOf(grid, flows, back);
  const sizes = new Map(nodes.map((node) => [node.id, { ...size(node), node }]));
  const along = (item) => (direction === 'TB' ? item.h : item.w);
  const across = (item) => (direction === 'TB' ? item.w : item.h);

  const level = (key) => [...new Set(grid.map((node) => key.get(node.id)))].sort((p, q) => p - q);
  // The largest block of every row (or column).
  const spans = (key, measure) => {
    const widestAt = new Map();
    grid.forEach((n) => widestAt.set(key.get(n.id), Math.max(widestAt.get(key.get(n.id)) ?? 0, measure(sizes.get(n.id)))));
    return widestAt;
  };
  const centres = (key, measure, gap) => {
    const at = new Map();
    const largest = spans(key, measure);
    let cursor = 0;
    level(key).forEach((value) => {
      const span = largest.get(value);
      at.set(value, cursor + span / 2);
      cursor += span + gap;
    });
    return at;
  };
  const widest = Math.max(0, ...known.map((edge) => (labelOf(edge) ? textWidth(labelOf(edge), LABEL_SIZE) : 0)));
  const rowGap = direction === 'LR' ? Math.max(ROW_GAP, Math.ceil(widest) + 40) : ROW_GAP;
  const rowAt = centres(rank, along, rowGap);
  const colAt = centres(column, across, COLUMN_GAP);
  // A long chain is cut into bands laid side by side (or one under another), see wrap.js.
  const rankValues = level(rank);
  const rankSpan = spans(rank, along);
  const breadth = Math.max(0, ...grid.map((n) => colAt.get(column.get(n.id)) + across(sizes.get(n.id)) / 2));
  const wrap = wrapRanks(
    rankValues.map((value) => ({ at: rowAt.get(value), span: rankSpan.get(value) })),
    breadth,
  );
  const wrapped = new Map(rankValues.map((value, index) => [value, wrap.place[index]]));

  const placed = new Map();
  grid.forEach((node) => {
    const item = sizes.get(node.id);
    const slot = wrapped.get(rank.get(node.id));
    const main = wrap.bands > 1 ? slot.main : rowAt.get(rank.get(node.id));
    const cross = colAt.get(column.get(node.id)) + (wrap.bands > 1 ? slot.band * (breadth + BAND_GAP) : 0);
    const cx = MARGIN + pad.x + (direction === 'TB' ? cross : main);
    const cy = MARGIN + TITLE_BAND + pad.y + (direction === 'TB' ? main : cross);
    placed.set(node.id, { ...item, x: cx - item.w / 2, y: cy - item.h / 2, cx, cy });
  });
  nodes.filter(attached).forEach((node) => {
    const item = sizes.get(node.id);
    const host = known.find((edge) => edge.from === node.id || edge.to === node.id);
    const target = placed.get(host?.from === node.id ? host.to : host?.from);
    const x = target ? target.x + target.w + 48 : MARGIN;
    const cy = target ? target.cy : MARGIN + TITLE_BAND + item.h / 2;
    placed.set(node.id, { ...item, x, y: cy - item.h / 2, cx: x + item.w / 2, cy });
  });
  const laid = {
    width: Math.max(0, ...[...placed.values()].map((item) => item.x + item.w)) + MARGIN,
    height: Math.max(0, ...[...placed.values()].map((item) => item.y + item.h)) + MARGIN,
  };
  const { width, height } = applyPositions(placed, laid);

  const view = (item) => (direction === 'TB' ? item : turned(item));
  const items = [...placed.values()].map(view);
  const byId = new Map(items.map((item) => [item.node.id, item]));
  const ctx = { items, itemGrid: gridOf(), runGrid: gridOf(), lanes: new Map() };
  items.forEach((item) => ctx.itemGrid.add(item, item.x, item.y, item.x + item.w, item.y + item.h));
  const exits = new Map();
  const used = new Set();
  const linked = new Set(known.map((edge) => `${edge.from}\u0000${edge.to}`));
  const routed = known.map((edge) => {
    const a = byId.get(edge.from);
    const b = byId.get(edge.to);
    if (edge.from === edge.to) {
      const start = { x: a.x + a.w, y: a.cy - 8 };
      return { edge, points: [start, { x: start.x + 22, y: start.y }, { x: start.x + 22, y: start.y + 16 }, { x: start.x, y: start.y + 16 }] };
    }
    if (attached(a.node) || attached(b.node)) {
      const [first, second] = a.cx <= b.cx ? [a, b] : [b, a];
      return {
        edge,
        points: [
          { x: first.x + first.w, y: first.cy },
          { x: second.x, y: second.cy },
        ],
      };
    }
    const mate = linked.has(`${edge.to}\u0000${edge.from}`);
    const off = mate ? (edge.from < edge.to ? PAIR_OFFSET : -PAIR_OFFSET) : 0;
    const order = exits.get(edge.from) ?? 0;
    exits.set(edge.from, order + 1);
    const wish = PREFERENCE[Math.min(order, 2)];
    const options = candidatesOf(a, b, off, ctx).map((route) => {
      const exitKey = `${a.node.id}:${route.exit}`;
      const enterKey = `${b.node.id}:${route.enter}`;
      const clash = mate ? 0 : (used.has(exitKey) ? 30 : 0) + (used.has(enterKey) && route.enter !== 'top' ? 30 : 0);
      const taste = mate ? 0 : wish.includes(route.exit) ? wish.indexOf(route.exit) * 2 : 8;
      return { ...route, cost: costOf(route, a, b, ctx) + clash + taste, exitKey, enterKey };
    });
    const best = options.reduce((one, two) => (two.cost < one.cost ? two : one));
    used.add(best.exitKey).add(best.enterKey);
    runsOf(best.points).forEach((run) => {
      const [p, q] = run;
      ctx.runGrid.add(run, Math.min(p.x, q.x), Math.min(p.y, q.y), Math.max(p.x, q.x), Math.max(p.y, q.y));
    });
    return { edge, points: best.points };
  });
  const real = routed.map(({ edge, points }) => ({ edge, points: direction === 'TB' ? points : points.map(flip) }));

  const left = Math.min(...real.flatMap(({ points }) => points.map((point) => point.x)));
  const upper = Math.min(...real.flatMap(({ points }) => points.map((point) => point.y)));
  if (pad.x === 0 && pad.y === 0 && (left < MARGIN || upper < MARGIN + TITLE_BAND))
    return renderFlow({
      title,
      nodes,
      edges,
      size,
      draw,
      look,
      labelOf,
      direction,
      attached,
      pad: { x: Math.max(0, Math.ceil(MARGIN - left)), y: Math.max(0, Math.ceil(MARGIN + TITLE_BAND - upper)) },
    });

  const rectOf = (item) => ({ x0: item.x, y0: item.y, x1: item.x + item.w, y1: item.y + item.h });
  const wanted = real.map(({ edge, points }) => ({ points, lines: labelOf(edge) ? [labelOf(edge)] : [] }));
  const fixed = [...placed.values()].map(rectOf);
  const labels = placeLabels(wanted, fixed, { size: LABEL_SIZE, lineHeight: LINE_HEIGHT, near: true });
  const reachX = Math.max(
    width,
    ...real.flatMap(({ points }) => points.map((point) => point.x + MARGIN)),
    ...labels.map((label) => label.x + label.width + MARGIN),
  );
  const reachY = Math.max(height, ...real.flatMap(({ points }) => points.map((point) => point.y + MARGIN)));

  const arrows = real
    .map(({ edge, points }, index) => `<path class="notation__edge" id="edge-${index}" d="${segmentsOf(points)}"${lineAttr(edge)} ${arrowAttrs(look(edge))}/>`)
    .join('');
  const shapes = [...placed.values()]
    .map(
      (item) =>
        `<g class="notation__node" data-id="${escapeXml(item.node.id)}" data-cx="${round(item.cx)}" data-cy="${round(item.cy)}"${lineAttr(item.node)}>${paint(draw(item), item.node.attrs?.color)}</g>`,
    )
    .join('');
  return svgDocument(reachX, reachY, title, `${arrows}${shapes}${labels.map(labelMarkup).join('')}`);
};
