import { escapeXml, textWidth, wrap } from './common.js';
import { INK, MUTED, applyPositions, svgDocument, text } from './svg.js';
import { placeLabels, polyline, segmentsOf } from './routing.js';

const MARGIN = 40;
const TITLE_BAND = 56;
const STUB = 56;
const SIDES = ['input', 'control', 'output', 'mechanism'];
const LABEL_WRAP = 15;
const LABEL_SIZE = 11;
const LINE_HEIGHT = 13;
const SLOT = 38;
const LANE = 26;
const LANE_STEP = 12;
const JOG = 14;

const stubLabel = (label) => wrap(label, LABEL_WRAP);
const stubLength = (label) => Math.max(STUB, Math.max(...stubLabel(label).map((line) => textWidth(line, LABEL_SIZE))) + 14);
const arrowTarget = (arrow) => (arrow.toPort === '' ? 'input' : arrow.toPort);
const round = (value) => Math.round(value * 10) / 10;

const numberOf = (id) => {
  const found = /^A(-?\d+)$/.exec(id);
  return found ? Number(found[1]) : Number.POSITIVE_INFINITY;
};

// Arrows between known boxes that enter a side of a box (an output is never an entry); back marks a feedback arrow.
const usableArrows = (model, order) => {
  const known = new Set(model.boxes.map((box) => box.id));
  return model.arrows
    .filter((arrow) => known.has(arrow.from) && known.has(arrow.to) && SIDES.includes(arrowTarget(arrow)) && arrowTarget(arrow) !== 'output')
    .map((arrow) => ({ ...arrow, side: arrowTarget(arrow), back: order.get(arrow.to) <= order.get(arrow.from) }));
};

// The slots of a side keep lines apart: lines that come from the left or from above sit first, boundary stubs next,
// feedback lines last, so no line has to cross a stub of its own box.
const RANKS = {
  input: { back: 0, forward: 1, stub: 2 },
  output: { back: 0, stub: 1, forward: 2 },
  control: { forward: 0, stub: 1, back: 2 },
  mechanism: { forward: 0, stub: 1, back: 2 },
};

const stubsOn = (list) => list.filter((slot) => slot.kind === 'stub');

const buildSlots = (model, arrows) => {
  const slots = new Map(model.boxes.map((box) => [box.id, Object.fromEntries(SIDES.map((side) => [side, []]))]));
  arrows.forEach((arrow, index) => {
    const kind = arrow.back ? 'back' : 'forward';
    slots.get(arrow.from).output.push({ kind, index });
    slots.get(arrow.to)[arrow.side].push({ kind, index });
  });
  model.boxes.forEach((box) => {
    SIDES.forEach((side) => {
      const mine = slots.get(box.id)[side];
      box.ports[side].slice(mine.length).forEach((label) => mine.push({ kind: 'stub', label }));
      mine.sort((a, b) => RANKS[side][a.kind] - RANKS[side][b.kind]);
    });
  });
  return slots;
};

const POINT = {
  input: (p, i, n) => ({ x: p.x, y: p.y + ((i + 1) * p.h) / (n + 1) }),
  output: (p, i, n) => ({ x: p.x + p.w, y: p.y + ((i + 1) * p.h) / (n + 1) }),
  control: (p, i, n) => ({ x: p.x + ((i + 1) * p.w) / (n + 1), y: p.y }),
  mechanism: (p, i, n) => ({ x: p.x + ((i + 1) * p.w) / (n + 1), y: p.y + p.h }),
};

const block = (lines, x, top, anchor) => ({
  lines,
  x,
  y: top + LINE_HEIGHT - 3,
  anchor,
  width: Math.max(...lines.map((line) => textWidth(line, LABEL_SIZE))),
  height: lines.length * LINE_HEIGHT,
});

// A boundary arrow starts or ends outside the box; its label sits beside the stub and never over the box.
const stubOf = (side, pt, label) => {
  const lines = stubLabel(label);
  const len = stubLength(label);
  const tall = lines.length * LINE_HEIGHT;
  if (side === 'input') return { d: `M${round(pt.x - len)} ${round(pt.y)}H${round(pt.x)}`, label: block(lines, pt.x - 6, pt.y - 4 - tall, 'end') };
  if (side === 'output') return { d: `M${round(pt.x)} ${round(pt.y)}H${round(pt.x + len)}`, label: block(lines, pt.x + 6, pt.y - 4 - tall, 'start') };
  if (side === 'control')
    return { d: `M${round(pt.x)} ${round(pt.y - STUB)}V${round(pt.y)}`, label: block(lines, pt.x + 6, pt.y - STUB / 2 - tall / 2, 'start') };
  return { d: `M${round(pt.x)} ${round(pt.y + STUB)}V${round(pt.y)}`, label: block(lines, pt.x + 6, pt.y + STUB / 2 - tall / 2, 'start') };
};

const rectOf = (label) => {
  const x0 = label.anchor === 'end' ? label.x - label.width : label.x;
  const y0 = label.y - LINE_HEIGHT + 3;
  return { x0, x1: x0 + label.width, y0, y1: y0 + label.height };
};

const labelMarkup = (label) =>
  label.lines
    .map(
      (line, index) =>
        `<text class="notation__edge-label" x="${round(label.x)}" y="${round(label.y + index * LINE_HEIGHT)}" text-anchor="${label.anchor}" font-size="${LABEL_SIZE}" fill="${MUTED}" stroke="#ffffff" stroke-width="3" paint-order="stroke">${escapeXml(line)}</text>`,
    )
    .join('');

const arrowPath = (d) => `<path class="local-engine__edge notation__edge" d="${d}" fill="none" stroke="${INK}" stroke-width="1.5" marker-end="url(#m-arrow)"/>`;

const bump = (map, key) => {
  const used = map.get(key) ?? 0;
  map.set(key, used + 1);
  return used * LANE_STEP;
};

// An internal arrow leaves the right of its source and enters the side of its target; a feedback arrow goes round above or below.
const routeOf = (arrow, from, to, ctx) => {
  const target = ctx.placed.get(arrow.to);
  const jog = { x: from.x + JOG, y: from.y };
  if (arrow.side === 'input') {
    if (!arrow.back) return [from, jog, { x: jog.x, y: to.y }, to];
    // FIPS 183, 3.3.3 (12): an input feedback goes "down and under", a control feedback "up and over".
    const lane = ctx.bottom + STUB + 22 + bump(ctx.under, 'all');
    const column = Math.max(MARGIN / 2, target.x - ctx.gap + 24) + bump(ctx.left, arrow.to);
    return [from, jog, { x: jog.x, y: lane }, { x: column, y: lane }, { x: column, y: to.y }, to];
  }
  if (arrow.side === 'control') {
    if (!arrow.back) {
      const run = Math.min(from.y, target.y - JOG);
      return [from, jog, { x: jog.x, y: run }, { x: to.x, y: run }, to];
    }
    const lane = target.y - LANE - bump(ctx.top, arrow.to);
    return [from, jog, { x: jog.x, y: lane }, { x: to.x, y: lane }, to];
  }
  const lane = arrow.back ? ctx.bottom + STUB + 22 + bump(ctx.under, 'all') : target.y + target.h + 22 + bump(ctx.under, arrow.to);
  return [from, jog, { x: jog.x, y: lane }, { x: to.x, y: lane }, to];
};

const boxMarkup = (item, slots, labels) => {
  const { node, x, y, w, h, lines, cx, cy } = item;
  const mine = slots.get(node.id);
  const stubs = SIDES.flatMap((side) =>
    mine[side].flatMap((slot, index) => {
      if (slot.kind !== 'stub') return [];
      const stub = stubOf(side, POINT[side](item, index, mine[side].length), slot.label);
      labels.push(stub.label);
      return [`<path d="${stub.d}" fill="none" stroke="${INK}" stroke-width="1.5" marker-end="url(#m-arrow)"/>`];
    }),
  );
  return (
    `<g class="local-engine__box notation__node" data-id="${escapeXml(node.id)}" data-cx="${round(cx)}" data-cy="${round(cy)}"><title>${escapeXml(`${node.id} ${node.box.name}`)}</title>` +
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#ffffff" stroke="${INK}" stroke-width="2"/>` +
    `${text(x + w / 2, y + h / 2, lines, 13, 700, '#0f172a')}` +
    `<text x="${x + w - 6}" y="${y + h - 6}" text-anchor="end" font-size="11" fill="${MUTED}">${escapeXml(node.id)}</text>${stubs.join('')}</g>`
  );
};

// All boxes of one diagram have one size: it grows with the longest name and with the number of arrows on the sides.
const sizing = (model, slots) => {
  const lines = new Map(model.boxes.map((box) => [box.id, wrap(box.name, 18)]));
  const widest = Math.max(...model.boxes.flatMap((box) => lines.get(box.id).map((line) => textWidth(line, 13))));
  const across = Math.max(...model.boxes.flatMap((box) => ['control', 'mechanism'].map((side) => slots.get(box.id)[side].length * 112 + 20)));
  const down = Math.max(...model.boxes.flatMap((box) => ['input', 'output'].map((side) => (slots.get(box.id)[side].length + 1) * SLOT)));
  const rows = Math.max(...model.boxes.map((box) => lines.get(box.id).length));
  return { lines, w: Math.ceil(Math.max(190, widest + 44, across)), h: Math.ceil(Math.max(110, rows * 18 + 60, down)) };
};

// GOST R 50.1.028: the boxes of a diagram are drawn as a staircase from the top left to the bottom right, in the order of their numbers.
export const renderIdef0 = (model) => {
  const order = new Map(
    model.boxes
      .map((box, index) => ({ id: box.id, index }))
      .sort((a, b) => numberOf(a.id) - numberOf(b.id) || a.index - b.index)
      .map((item, position) => [item.id, position]),
  );
  const arrows = usableArrows(model, order);
  const slots = buildSlots(model, arrows);
  const { lines, w, h } = sizing(model, slots);
  const reach = Math.max(
    STUB,
    ...model.boxes.flatMap((box) => ['input', 'output'].flatMap((side) => stubsOn(slots.get(box.id)[side]).map((slot) => stubLength(slot.label)))),
  );
  // The label of an arrow between two boxes stands in the gap, so the gap holds the widest one.
  const named = Math.max(0, ...arrows.flatMap((arrow) => model.boxes.find((box) => box.id === arrow.from).ports.output.map(stubLength)));
  const gap = Math.max(130, reach + 54, named + JOG + 24);
  const step = Math.round(h * 0.9);
  const left = MARGIN + reach + 10;
  const top = TITLE_BAND + STUB + 10;
  const placed = new Map(
    model.boxes.map((box) => {
      const at = order.get(box.id);
      const x = left + at * (w + gap);
      const y = top + at * step;
      return [
        box.id,
        {
          node: { id: box.id, label: box.name, box, pos: box.pos, attrs: { pos: box.pos } },
          x,
          y,
          w,
          h,
          lines: lines.get(box.id),
          cx: x + w / 2,
          cy: y + h / 2,
        },
      ];
    }),
  );
  const count = model.boxes.length;
  const { width, height } = applyPositions(placed, { width: left + count * (w + gap) + reach, height: top + count * step + h + STUB + MARGIN });

  const labels = [];
  const items = [...placed.values()];
  const ctx = { placed, gap, bottom: Math.max(...items.map((item) => item.y + item.h)), top: new Map(), left: new Map(), under: new Map() };
  const boxes = items.map((item) => boxMarkup(item, slots, labels)).join('');
  const point = (id, side, index) => {
    const list = slots.get(id)[side];
    return POINT[side](
      placed.get(id),
      list.findIndex((slot) => slot.kind !== 'stub' && slot.index === index),
      list.length,
    );
  };
  const routes = arrows.map((arrow, index) => polyline(routeOf(arrow, point(arrow.from, 'output', index), point(arrow.to, arrow.side, index), ctx)));
  const wanted = arrows.map((arrow, index) => {
    const own = slots
      .get(arrow.from)
      .output.filter((slot) => slot.kind !== 'stub')
      .findIndex((slot) => slot.index === index);
    const label = model.boxes.find((box) => box.id === arrow.from).ports.output[own] ?? '';
    return { points: routes[index], lines: label === '' ? [] : stubLabel(label) };
  });
  const fixed = [...labels.map(rectOf), ...items.map((item) => ({ x0: item.x, y0: item.y, x1: item.x + item.w, y1: item.y + item.h }))];
  const placedLabels = placeLabels(wanted, fixed, { size: LABEL_SIZE, lineHeight: LINE_HEIGHT });
  const edges = routes.map((points) => arrowPath(segmentsOf(points))).join('');
  const reachX = Math.max(width, ...labels.map((label) => rectOf(label).x1 + MARGIN));
  return svgDocument(reachX, height, model.title, `${edges}${placedLabels.map(labelMarkup).join('')}${boxes}${labels.map(labelMarkup).join('')}`);
};
