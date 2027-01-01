import { colorOf, escapeXml, findCycle, problem, textWidth } from './common.js';
import { defineGraph } from './graph.js';
import { INK, MUTED, svgDocument } from './svg.js';

const NUMBER = /^\d+(?:\.\d+)?$/;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86400000;
const DEFAULT_BASE = Date.UTC(2026, 0, 1);
const numberOf = (value) => (NUMBER.test(String(value)) ? Number(value) : null);
const round = (value) => Math.round(value * 10) / 10;

const two = (number) => String(number).padStart(2, '0');
const partsOf = (time) => {
  const date = new Date(time);
  return [String(date.getUTCFullYear()).padStart(4, '0'), two(date.getUTCMonth() + 1), two(date.getUTCDate())];
};

// The time of a real calendar day written as YYYY-MM-DD, or null (2026-02-30 is not a day).
const timeOf = (value) => {
  const found = DATE.exec(String(value));
  if (!found) return null;
  const time = Date.UTC(Number(found[1]), Number(found[2]) - 1, Number(found[3]));
  return partsOf(time).join('-') === found[0] ? time : null;
};
// ISO form for the text formats that are read by programs; day.month.year for what a person reads on the chart.
const isoOf = (base, day) => partsOf(base + Math.round(day) * DAY_MS).join('-');
const shownOf = (base, day) =>
  partsOf(base + Math.round(day) * DAY_MS)
    .reverse()
    .join('.');
const isTask = (node) => node.kind !== 'group';

// `start` and `end` are a day number counted from the beginning of the plan or a calendar date. A date `end` is the last day of work,
// so it is included; a number `end` is the point on the axis where the task stops.
const momentOf = (value, base, isEnd) => {
  const time = timeOf(value);
  if (time !== null) return Math.round((time - base) / DAY_MS) + (isEnd ? 1 : 0);
  return numberOf(value);
};

// The earliest date written in the code is day 0; a plan without dates counts plain days.
const calendarOf = (nodes) => {
  const times = nodes.flatMap((node) => [timeOf(node.attrs.start), timeOf(node.attrs.end)]).filter((time) => time !== null);
  return times.length > 0 ? { dated: true, base: Math.min(...times) } : { dated: false, base: DEFAULT_BASE };
};

const checkValues = (node) => {
  const out = [];
  const bad = (name, given) => out.push(problem(node.line, 'error', 'gantt-number', { id: node.id, name, value: given === true ? '' : given }));
  const { start, end, days, done } = node.attrs;
  if (start !== undefined && numberOf(start) === null && timeOf(start) === null) bad('start', start);
  if (end !== undefined && numberOf(end) === null && timeOf(end) === null) bad('end', end);
  if (days !== undefined && numberOf(days) === null) bad('days', days);
  if (done !== undefined && (numberOf(done) === null || numberOf(done) > 100)) bad('done', done);
  if (node.kind === 'task' && days !== undefined && end !== undefined) out.push(problem(node.line, 'warning', 'gantt-both', { id: node.id }));
  return out;
};

// A task is a bar from `start` to `end`, or `days` long; a milestone is a point; a group is a heading over the tasks that name it with
// `group=id`. Without a `start` a task follows the latest task it depends on (day 0 when nothing leads to it).
const parseGraph = defineGraph({
  notation: 'gantt',
  nodes: { task: 'task', milestone: 'milestone', group: 'group' },
  edges: { depends: 'depends' },
  kinds: {},
  edgeKinds: {},
  edgeLabel: () => '',
  init: (node) => ({ ...node, done: Math.min(numberOf(node.attrs.done) ?? 0, 100) }),
  validate: (model) => {
    const out = [];
    const byId = new Map(model.nodes.map((node) => [node.id, node]));
    const { dated, base } = calendarOf(model.nodes);
    model.dated = dated;
    model.base = base;
    model.nodes.forEach((node) => node.attrs.pos !== undefined && out.push(problem(node.line, 'warning', 'pos-ignored', { id: node.id })));
    model.nodes.filter(isTask).forEach((node) => {
      out.push(...checkValues(node));
      node.start = momentOf(node.attrs.start, base, false);
      node.finish = node.kind === 'milestone' ? null : momentOf(node.attrs.end, base, true);
      node.days = node.kind === 'milestone' ? 0 : (numberOf(node.attrs.days) ?? 1);
      node.group = null;
      const { group } = node.attrs;
      if (group === undefined) return;
      if (byId.get(group)?.kind === 'group') node.group = group;
      else out.push(problem(node.line, 'error', 'gantt-unknown-group', { id: node.id, group: group === true ? '' : group }));
    });
    model.edges = model.edges.filter((edge) => {
      const group = [edge.from, edge.to].find((id) => !isTask(byId.get(id)));
      if (group !== undefined) out.push(problem(edge.line, 'error', 'gantt-group-link', { id: group }));
      return group === undefined;
    });
    const cycle = findCycle(model.edges);
    if (cycle.length > 0) {
      out.push(problem(cycle[0].line, 'error', 'gantt-cycle', { path: cycle.map((edge) => edge.from).join(' → ') }));
      return out;
    }
    const { slots } = schedule(model);
    model.nodes.filter(isTask).forEach((node) => {
      const { start } = slots.get(node.id);
      if (node.finish !== null && node.finish < start) out.push(problem(node.line, 'error', 'gantt-end-before', { id: node.id }));
    });
    model.edges.forEach((edge) => {
      const to = byId.get(edge.to);
      const { end } = slots.get(edge.from);
      if (to.start !== null && to.start < end)
        out.push(problem(edge.line, 'warning', 'gantt-early', { id: to.id, from: edge.from, day: model.dated ? shownOf(model.base, end) : end }));
    });
    return out;
  },
}).parse;

const parseGantt = (lines, header) => {
  const model = parseGraph(lines, header);
  model.empty = !model.nodes.some(isTask);
  return model;
};

// Places every task on the time axis. Dependencies push a task right; the passes are bounded, so a loop can never hang the page.
export const schedule = (model) => {
  const tasks = model.nodes.filter(isTask);
  const slotOf = (node, start) => ({ start, end: node.finish === null ? start + node.days : Math.max(node.finish, start) });
  const slots = new Map(tasks.map((node) => [node.id, slotOf(node, node.start ?? 0)]));
  const preds = (id) => model.edges.filter((edge) => edge.to === id).map((edge) => slots.get(edge.from));
  for (let pass = 0; pass <= tasks.length; pass += 1)
    tasks.forEach((node) => slots.set(node.id, slotOf(node, node.start ?? Math.max(0, ...preds(node.id).map((slot) => slot.end)))));
  const length = Math.max(0, ...[...slots.values()].map((slot) => slot.end));
  return { slots, length, critical: criticalNodes(model, slots, length) };
};

// The critical path: tasks that cannot slip without moving the end of the project (no slack). A loop has no such path.
const criticalNodes = (model, slots, length) => {
  if (findCycle(model.edges).length > 0) return new Set();
  const latest = new Map();
  const lateStart = (id) => {
    if (!latest.has(id)) {
      const next = model.edges.filter((edge) => edge.from === id).map((edge) => lateStart(edge.to));
      const { start, end } = slots.get(id);
      latest.set(id, Math.min(length, ...next) - (end - start));
    }
    return latest.get(id);
  };
  return new Set([...slots.keys()].filter((id) => Math.abs(lateStart(id) - slots.get(id).start) < 1e-9));
};

// The rows of the chart: declaration order, with the tasks of a group right under its heading.
const rowsOf = (model) =>
  model.nodes.flatMap((node) => {
    if (node.kind === 'group') return [node, ...model.nodes.filter((task) => task.group === node.id)];
    return node.group ? [] : [node];
  });

const spanOf = (members, slots) => ({
  start: Math.min(...members.map((node) => slots.get(node.id).start)),
  end: Math.max(...members.map((node) => slots.get(node.id).end)),
});

const COLORS = { task: { base: '#dbeafe', done: '#2563eb', line: '#1d4ed8' }, critical: { base: '#fde68a', done: '#f59e0b', line: '#b45309' } };
const ROW = 34;
const BAR = 18;
const MARGIN = 40;
const TOP = MARGIN + 32;
// The distance between grid lines: 1, 2, 5, 10, 20, 50 ... days, the first that leaves at least 38 pixels between two lines.
const gridStep = (perDay, spacing) => {
  const wanted = spacing / perDay;
  const base = 10 ** Math.floor(Math.log10(wanted));
  return [1, 2, 5, 10].map((times) => times * base).find((step) => step >= wanted);
};

const groupMarkup = (node, cy, x, slots, members) => {
  const label = `<text x="${MARGIN + 8}" y="${cy}" dy="0.35em" font-size="12" font-weight="700" fill="${INK}">${escapeXml(node.label)}</text>`;
  if (members.length === 0) return `<g class="notation__node" data-id="${escapeXml(node.id)}">${label}</g>`;
  const { start, end } = spanOf(members, slots);
  const from = x(start);
  const to = Math.max(x(end), from + 3);
  return `<g class="notation__node" data-id="${escapeXml(node.id)}">${label}<path d="M${from} ${cy + 6}V${cy - 4}H${to}V${cy + 6}" fill="none" stroke="${colorOf(node) ?? INK}" stroke-width="2.5"/></g>`;
};

const render = (model) => {
  const { slots, length, critical } = schedule(model);
  const rows = rowsOf(model);
  const indent = (node) => (node.group ? 16 : 0);
  const labelWidth = Math.min(300, Math.max(120, ...rows.map((node) => textWidth(node.label) + 20 + indent(node))));
  const perDay = Math.min(48, 520 / Math.max(length, 1));
  const step = gridStep(perDay, model.dated ? 48 : 38);
  const end = Math.max(Math.ceil(length / step) * step, step);
  const left = MARGIN + labelWidth;
  const x = (day) => round(left + day * perDay);
  const rowY = (index) => TOP + 24 + index * ROW;
  const bottom = rowY(rows.length);
  const middleOf = (id) => rowY(rows.findIndex((node) => node.id === id)) + ROW / 2;

  const bands = rows
    .map((node, index) =>
      index % 2 === 0 ? `<rect x="${MARGIN}" y="${rowY(index)}" width="${x(end) - MARGIN}" height="${ROW}" fill="#94a3b8" fill-opacity="0.12"/>` : '',
    )
    .join('');
  const ticks = [];
  for (let day = 0; day <= end; day += step) {
    const caption = model.dated ? shownOf(model.base, day).slice(0, 5) : day;
    ticks.push(
      `<path d="M${x(day)} ${TOP + 14}V${bottom}" stroke="#94a3b8" stroke-opacity="0.5" stroke-width="1"/><text x="${x(day)}" y="${TOP + 8}" text-anchor="middle" font-size="11" fill="${MUTED}">${caption}</text>`,
    );
  }

  const bars = rows
    .map((node, index) => {
      const cy = rowY(index) + ROW / 2;
      if (node.kind === 'group') {
        const members = model.nodes.filter((task) => task.group === node.id);
        return groupMarkup(node, cy, x, slots, members);
      }
      const slot = slots.get(node.id);
      const colors = COLORS[critical.has(node.id) ? 'critical' : 'task'];
      const own = colorOf(node);
      const line = own ?? colors.line;
      const fill = own ?? colors.done;
      const when = model.dated
        ? `${shownOf(model.base, slot.start)} – ${shownOf(model.base, Math.max(slot.end - 1, slot.start))}`
        : `${slot.start}–${slot.end}`;
      const title = `<title>${escapeXml(node.label)}: ${when}</title>`;
      const label = `<text x="${MARGIN + 8 + indent(node)}" y="${cy}" dy="0.35em" font-size="12" fill="${INK}">${escapeXml(node.label)}</text>`;
      if (node.kind === 'milestone')
        return `<g class="notation__node" data-id="${escapeXml(node.id)}">${title}${label}<path d="M${x(slot.start)} ${cy - 10}L${x(slot.start) + 10} ${cy}L${x(slot.start)} ${cy + 10}L${x(slot.start) - 10} ${cy}Z" fill="${own ?? '#0f172a'}" stroke="${own ?? INK}" stroke-width="1.5"/></g>`;
      const width = Math.max((slot.end - slot.start) * perDay, 3);
      const progress = round((width * node.done) / 100);
      return (
        `<g class="notation__node" data-id="${escapeXml(node.id)}">${title}${label}` +
        `<rect x="${x(slot.start)}" y="${cy - BAR / 2}" width="${round(width)}" height="${BAR}" rx="4" fill="${own ?? colors.base}" fill-opacity="${own ? 0.3 : 1}" stroke="${line}" stroke-width="1.5"/>` +
        (progress > 0 ? `<rect x="${x(slot.start)}" y="${cy - BAR / 2}" width="${progress}" height="${BAR}" rx="4" fill="${fill}"/>` : '') +
        `</g>`
      );
    })
    .join('');

  const kindOf = new Map(model.nodes.map((node) => [node.id, node.kind]));
  const links = model.edges
    .map((edge) => {
      const ay = middleOf(edge.from);
      const by = middleOf(edge.to);
      const ax = x(slots.get(edge.from).end) + (kindOf.get(edge.from) === 'milestone' ? 10 : 0);
      const bx = x(slots.get(edge.to).start) - (kindOf.get(edge.to) === 'milestone' ? 10 : 0);
      const middle = round((ay + by) / 2 + (ay < by ? 0 : ROW / 2));
      const d = bx >= ax + 12 ? `M${ax} ${ay}H${ax + 6}V${by}H${bx}` : `M${ax} ${ay}H${ax + 6}V${middle}H${bx - 6}V${by}H${bx}`;
      return `<path class="notation__edge" d="${d}" fill="none" stroke="${INK}" stroke-width="1.2" marker-end="url(#m-arrow)"/>`;
    })
    .join('');

  return svgDocument(x(end) + MARGIN, bottom + MARGIN, model.title, bands + ticks.join('') + links + bars);
};

const wordOf = (model) => new Map(model.nodes.map((node, index) => [node.id, `t${index}`]));
const predecessors = (model, id) => model.edges.filter((edge) => edge.to === id).map((edge) => edge.from);

// Tasks outside any group come first, then every group with its tasks.
const sectionsOf = (model) => [
  { name: null, tasks: model.nodes.filter((node) => isTask(node) && !node.group) },
  ...model.nodes.filter((node) => !isTask(node)).map((group) => ({ name: group.label, tasks: model.nodes.filter((node) => node.group === group.id) })),
];

const toMermaid = (model) => {
  const names = wordOf(model);
  const { slots, critical } = schedule(model);
  // Mermaid splits a task at a colon, a semicolon or a hash: they are written as its entity codes, so the text of the name stays as it is.
  const ENTITY = { ':': '#58;', ';': '#59;', '#': '#35;' };
  const plain = (text) =>
    String(text)
      .replace(/[\r\n]+/g, ' ')
      .replace(/[:;#]/g, (mark) => ENTITY[mark]);
  const lines = ['gantt', ...(model.title ? [`  title ${plain(model.title)}`] : []), '  dateFormat YYYY-MM-DD', `  axisFormat ${model.dated ? '%m-%d' : '%d'}`];
  sectionsOf(model).forEach(({ name, tasks }) => {
    if (tasks.length === 0) return;
    lines.push(`  section ${name === null ? 'Plan' : plain(name)}`);
    tasks.forEach((node) => {
      const before = predecessors(model, node.id);
      const slot = slots.get(node.id);
      const flags = [node.kind === 'milestone' ? 'milestone' : '', critical.has(node.id) ? 'crit' : '', node.done >= 100 ? 'done' : ''].filter(Boolean);
      const start = node.start === null && before.length > 0 ? `after ${before.map((id) => names.get(id)).join(' ')}` : isoOf(model.base, slot.start);
      const length = node.kind === 'milestone' ? 0 : Math.max(Math.round(slot.end - slot.start), 1);
      lines.push(`  ${plain(node.label)} :${[...flags, names.get(node.id), start, `${length}d`].join(', ')}`);
    });
  });
  return lines.join('\n');
};

// Every task is declared first and placed after that, so a task may follow one that is written below it.
const toPlantUml = (model) => {
  const names = wordOf(model);
  const { slots } = schedule(model);
  const plain = (text) => String(text).replace(/[[\]\r\n]+/g, ' ');
  const declared = [];
  const placed = [];
  sectionsOf(model).forEach(({ name, tasks }) => {
    if (name !== null && tasks.length > 0) declared.push(`-- ${plain(name)} --`);
    tasks.forEach((node) => {
      const id = `[${names.get(node.id)}]`;
      const slot = slots.get(node.id);
      const before = predecessors(model, node.id).sort((a, b) => slots.get(b).end - slots.get(a).end);
      const after = before.length > 0 && node.start === null ? `at [${names.get(before[0])}]'s end` : null;
      if (node.kind === 'milestone') {
        declared.push(`[${plain(node.label)}] as ${id} happens ${isoOf(model.base, slot.start)}`);
        if (after) placed.push(`${id} happens ${after}`);
      } else {
        declared.push(`[${plain(node.label)}] as ${id} lasts ${Math.max(Math.round(slot.end - slot.start), 1)} days`);
        placed.push(`${id} starts ${after ?? isoOf(model.base, slot.start)}`);
      }
      if (node.done > 0) placed.push(`${id} is ${Math.round(node.done)}% completed`);
    });
  });
  const head = ['@startgantt', ...(model.title ? [`title ${plain(model.title)}`] : []), `Project starts ${isoOf(model.base, 0)}`];
  return [...head, ...declared, ...placed, '@endgantt'].join('\n');
};

export const gantt = {
  parse: parseGantt,
  generators: { plantuml: toPlantUml, mermaid: toMermaid },
  render,
  nodes: { task: 'task', milestone: 'milestone', group: 'group' },
  edges: { depends: 'depends' },
};
