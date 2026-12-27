import { escapeXml, problem } from './common.js';
import { backEdgesOf, edgesAmong, rankOf } from './layers.js';
import { INK, SHAPES, edgeMarkup, lineAttr, paint, svgDocument, text } from './svg.js';

// Pools and lanes of BPMN. A pool (`pool id "Name"`) is a participant, a lane (`lane id "Name" pool=p`) is a part of a pool.
// A flow object names its home in an attribute: `lane=l` (its pool is the pool of the lane) or `pool=p` (the pool without a lane).
export const CONTAINERS = ['pool', 'lane'];
export const isContainer = (node) => CONTAINERS.includes(node.kind);

const MARGIN = 40;
const TITLE = 32;
const POOL_STRIP = 30;
const LANE_STRIP = 26;
const PAD = 16;
const GAP = 70;
const ROW_GAP = 22;
const MIN_ROW = 96;
const round = (value) => Math.round(value * 10) / 10;

// The pool and the lane a node belongs to: { pool, lane } as ids (null when none, or when the name points nowhere).
export const homeOf = (node, byId) => {
  const lane = byId.get(node.attrs.lane);
  if (lane?.kind === 'lane') return byId.get(lane.attrs.pool)?.kind === 'pool' ? { pool: lane.attrs.pool, lane: lane.id } : { pool: null, lane: null };
  return { pool: byId.get(node.attrs.pool)?.kind === 'pool' ? node.attrs.pool : null, lane: null };
};

// The checks of the containers; `elements` are the flow objects, the containers never take part in a flow.
export const poolProblems = (model) => {
  const out = [];
  const byId = new Map(model.nodes.map((node) => [node.id, node]));
  const pools = model.nodes.filter((node) => node.kind === 'pool');
  const lanes = model.nodes.filter((node) => node.kind === 'lane');
  const elements = model.nodes.filter((node) => !isContainer(node));
  const named = (value) => (value === true ? '' : value);
  model.edges.forEach((edge) => {
    // A message flow may end at a pool (a pool drawn as a black box), never at a lane.
    const bad = (id) => (edge.kind === 'message' ? byId.get(id)?.kind === 'lane' : isContainer(byId.get(id)));
    [edge.from, edge.to]
      .filter(bad)
      .forEach((id) => out.push(problem(edge.line, 'error', edge.kind === 'message' ? 'bpmn-message-lane' : 'bpmn-flow-container', { id })));
  });
  lanes.forEach((lane) => {
    if (lane.attrs.pool === undefined) out.push(problem(lane.line, 'warning', 'bpmn-lane-orphan', { id: lane.id }));
    else if (byId.get(lane.attrs.pool)?.kind !== 'pool')
      out.push(problem(lane.line, 'error', 'bpmn-home-unknown', { id: lane.id, name: 'pool', value: named(lane.attrs.pool) }));
  });
  elements.forEach((node) => {
    const { lane, pool } = node.attrs;
    if (lane !== undefined && byId.get(lane)?.kind !== 'lane')
      out.push(problem(node.line, 'error', 'bpmn-home-unknown', { id: node.id, name: 'lane', value: named(lane) }));
    else if (pool !== undefined && lane === undefined && byId.get(pool)?.kind !== 'pool')
      out.push(problem(node.line, 'error', 'bpmn-home-unknown', { id: node.id, name: 'pool', value: named(pool) }));
    else if (lane !== undefined && pool !== undefined && byId.get(lane).attrs.pool !== pool)
      out.push(problem(node.line, 'error', 'bpmn-lane-mismatch', { id: node.id, lane, pool: named(pool) }));
  });
  pools
    .filter(
      (pool) => !elements.some((node) => homeOf(node, byId).pool === pool.id) && !model.edges.some((edge) => edge.from === pool.id || edge.to === pool.id),
    )
    .forEach((pool) => out.push(problem(pool.line, 'warning', 'bpmn-pool-empty', { id: pool.id })));
  const housed = elements.filter((node) => homeOf(node, byId).pool !== null);
  if (pools.length > 0 && housed.length > 0 && housed.length < elements.length) {
    const outside = elements.find((node) => homeOf(node, byId).pool === null);
    out.push(problem(outside.line, 'warning', 'bpmn-outside-pool', { id: outside.id }));
  }
  const between = model.edges.filter((edge) => !isContainer(byId.get(edge.from)) && !isContainer(byId.get(edge.to)));
  between
    .filter((edge) => edge.kind !== 'message')
    .forEach((edge) => {
      const a = homeOf(byId.get(edge.from), byId).pool;
      const b = homeOf(byId.get(edge.to), byId).pool;
      if (a !== null && b !== null && a !== b) out.push(problem(edge.line, 'error', 'bpmn-cross-pool', { from: edge.from, to: edge.to }));
    });
  return [...out, ...messageProblems(model, byId, between)];
};

const GATEWAYS = ['exclusive', 'inclusive', 'parallel'];
// Message flows: they join two participants, so both ends lie in different pools (a pool itself may be the end).
const messageProblems = (model, byId, between) => {
  const out = [];
  model.edges
    .filter((edge) => edge.kind === 'message')
    .forEach((edge) => {
      const ends = [byId.get(edge.from), byId.get(edge.to)];
      const args = { from: edge.from, to: edge.to };
      if (ends.some((node) => GATEWAYS.includes(node.kind))) out.push(problem(edge.line, 'error', 'bpmn-message-gateway', args));
      if (ends[0].kind === 'start' || ends[1].kind === 'end') out.push(problem(edge.line, 'error', 'bpmn-message-direction', args));
      if (edge.label === '') out.push(problem(edge.line, 'info', 'bpmn-message-unnamed', args));
      if (!between.includes(edge)) return;
      const [a, b] = ends.map((node) => homeOf(node, byId).pool);
      if (a !== null && a === b) out.push(problem(edge.line, 'error', 'bpmn-message-same-pool', args));
      else if (a === null || b === null) out.push(problem(edge.line, 'warning', 'bpmn-message-no-pool', args));
    });
  return out;
};

// The model without pools and lanes: what the flow checks and the text exports work on.
export const withoutContainers = (model) => {
  const ids = new Set(model.nodes.filter((node) => !isContainer(node)).map((node) => node.id));
  return { ...model, nodes: model.nodes.filter((node) => ids.has(node.id)), edges: model.edges.filter((edge) => ids.has(edge.from) && ids.has(edge.to)) };
};

// Only the sequence flows: message flows leave the control flow, so the flow checks do not count them.
export const sequenceOnly = (model) => ({ ...model, edges: model.edges.filter((edge) => edge.kind !== 'message') });

const band = ({ id, x, y, w, h, label, strip }) =>
  `<g class="notation__frame" data-id="${escapeXml(id)}"><rect x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${round(h)}" fill="none" stroke="${INK}" stroke-width="1.5"/>` +
  `<path d="M${round(x + strip)} ${round(y)}V${round(y + h)}" stroke="${INK}" stroke-width="1.5"/>` +
  `<g transform="rotate(-90 ${round(x + strip / 2)} ${round(y + h / 2)})">${text(round(x + strip / 2), round(y + h / 2), [label], 12, 700, INK)}</g></g>`;

// A pool at the end of a message flow is a black box: the line ends at a point on its frame.
const poolAnchors = ({ placed, frames, hasMembers, right }) => {
  const anchors = new Map(placed);
  frames.forEach((frame) => {
    const id = frame.row.pool?.id;
    if (!id || anchors.has(id)) return;
    const own = frames.filter((other) => other.row.pool?.id === id);
    const top = own[0].y;
    const bottom = own[own.length - 1].y + own[own.length - 1].height;
    const cx = (MARGIN + POOL_STRIP + right) / 2;
    const cy = own.some((other) => hasMembers(frames.indexOf(other))) ? top : (top + bottom) / 2;
    anchors.set(id, { x: cx - 1, y: cy - 1, w: 2, h: 2, cx, cy, outline: 'box' });
  });
  return anchors;
};

// The drawing: columns are the ranks of the flow, rows are the lanes, the pools wrap their lanes.
export const renderPools = (model, spec) => {
  const byId = new Map(model.nodes.map((node) => [node.id, node]));
  const elements = model.nodes.filter((node) => !isContainer(node));
  const sequence = edgesAmong(
    elements,
    model.edges.filter((edge) => edge.kind !== 'message'),
  );
  const rank = rankOf(elements, sequence, backEdgesOf(elements, sequence));
  const sized = new Map(elements.map((node) => [node.id, { ...spec.kinds[node.kind].size(node), node }]));

  // The rows: every lane of every pool, a pool without lanes is one row, the elements of no pool go to the first row.
  const rows = [];
  model.nodes
    .filter((node) => node.kind === 'pool')
    .forEach((pool) => {
      const own = model.nodes.filter((node) => node.kind === 'lane' && node.attrs.pool === pool.id);
      if (own.length === 0) rows.push({ pool, lane: null });
      else {
        own.forEach((lane) => rows.push({ pool, lane }));
        if (elements.some((node) => homeOf(node, byId).pool === pool.id && homeOf(node, byId).lane === null)) rows.push({ pool, lane: null, extra: true });
      }
    });
  const loose = elements.filter((node) => homeOf(node, byId).pool === null);
  if (loose.length > 0) rows.unshift({ pool: null, lane: null });
  const rowOf = (node) => {
    const home = homeOf(node, byId);
    if (home.lane !== null) return rows.findIndex((row) => row.lane?.id === home.lane);
    return rows.findIndex((row) => (row.pool?.id ?? null) === home.pool && row.lane === null);
  };

  const columns = Math.max(0, ...rank.values()) + 1;
  const widths = Array.from({ length: columns }, (_, index) =>
    Math.max(0, ...elements.filter((node) => rank.get(node.id) === index).map((node) => sized.get(node.id).w)),
  );
  const left = MARGIN + POOL_STRIP + LANE_STRIP + PAD;
  const starts = [];
  let cursor = left;
  widths.forEach((width) => {
    starts.push(cursor);
    cursor += width + GAP;
  });
  const right = Math.max(cursor - GAP + PAD, left + 160);

  const placed = new Map();
  let y = MARGIN + TITLE;
  const frames = [];
  rows.forEach((row, index) => {
    const members = elements.filter((node) => rowOf(node) === index);
    const stacks = new Map();
    members.forEach((node) => {
      const column = rank.get(node.id);
      stacks.set(column, [...(stacks.get(column) ?? []), node]);
    });
    const tallest = Math.max(0, ...[...stacks.values()].map((list) => list.reduce((sum, node) => sum + sized.get(node.id).h + ROW_GAP, -ROW_GAP)));
    const height = Math.max(MIN_ROW, tallest + PAD * 2);
    stacks.forEach((list, column) => {
      let top = y + (height - list.reduce((sum, node) => sum + sized.get(node.id).h + ROW_GAP, -ROW_GAP)) / 2;
      list.forEach((node) => {
        const item = sized.get(node.id);
        const x = starts[column] + (widths[column] - item.w) / 2;
        placed.set(node.id, { ...item, x, y: top, cx: x + item.w / 2, cy: top + item.h / 2 });
        top += item.h + ROW_GAP;
      });
    });
    frames.push({ row, y, height });
    y += height;
  });

  const width = right + MARGIN;
  const parts = [];
  const poolIds = [...new Set(frames.map((frame) => frame.row.pool?.id).filter(Boolean))];
  poolIds.forEach((id) => {
    const own = frames.filter((frame) => frame.row.pool?.id === id);
    const top = own[0].y;
    const bottom = own[own.length - 1].y + own[own.length - 1].height;
    parts.push(band({ id, x: MARGIN, y: top, w: right - MARGIN, h: bottom - top, label: byId.get(id).label, strip: POOL_STRIP }));
    own
      .filter((frame) => frame.row.lane)
      .forEach((frame) =>
        parts.push(
          band({
            id: frame.row.lane.id,
            x: MARGIN + POOL_STRIP,
            y: frame.y,
            w: right - MARGIN - POOL_STRIP,
            h: frame.height,
            label: frame.row.lane.label,
            strip: LANE_STRIP,
          }),
        ),
      );
  });
  const shapes = [...placed.values()]
    .map(
      (item) =>
        `<g class="notation__node" data-id="${escapeXml(item.node.id)}" data-cx="${round(item.cx)}" data-cy="${round(item.cy)}"${lineAttr(item.node)}>${paint(SHAPES[spec.kinds[item.node.kind].shape](item), item.node.attrs?.color)}</g>`,
    )
    .join('');
  const anchors = poolAnchors({ placed, frames, hasMembers: (index) => elements.some((node) => rowOf(node) === index), right });
  const known = model.edges.filter((edge) => anchors.has(edge.from) && anchors.has(edge.to));
  const label = (edge) => edge.label;
  const links = edgeMarkup(anchors, known, (edge, from, to) => spec.edgeKinds[edge.kind].look(edge, from, to), label);
  return svgDocument(width, y + MARGIN, model.title, parts.join('') + links + shapes);
};

export const hasContainers = (model) => model.nodes.some(isContainer);
