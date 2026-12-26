import { escapeXml, problem, textWidth, wrap } from './common.js';
import { defineGraph, plain } from './graph.js';
import { ARROW } from './specs-more.js';
import { INK, MUTED, sizer, svgDocument, text } from './svg.js';

// RACI matrix (responsibility assignment matrix): the tasks are the rows, the roles are the columns, a cell holds the letters of the role in the task:
// R responsible (does the work), A accountable (answers for the result, one per task), C consulted, I informed.
// In the code a role is linked to a task by the kind of its part: `responsible dev -> build`.
const LETTER = { responsible: 'R', accountable: 'A', consulted: 'C', informed: 'I' };
const ORDER = ['R', 'A', 'C', 'I'];
const FILL = { R: '#dbeafe', A: '#fde68a', C: '#dcfce7', I: '#f1f5f9' };
const still = (shape) => ({ shape, size: sizer(120, 46, 'box', 18), text: plain, dot: 'shape=box', mermaid: ['[', ']'], plantuml: 'rectangle' });

const MARGIN = 40;
const CELL_MIN = 84;
const ROW_MIN = 36;
const LINE = 15;
const LABEL_WRAP = 30;
const HEAD_WRAP = 12;

// The links that go from a role to a task, the only direction a RACI matrix has.
const assignments = (model) => {
  const kinds = new Map(model.nodes.map((node) => [node.id, node.kind]));
  return model.edges.filter((edge) => kinds.get(edge.from) === 'role' && kinds.get(edge.to) === 'task');
};

const validate = (model) => {
  const out = [];
  const used = assignments(model);
  model.edges
    .filter((edge) => !used.includes(edge))
    .forEach((edge) => out.push(problem(edge.line, 'error', 'raci-direction', { from: edge.from, to: edge.to })));
  const seen = new Set();
  used.forEach((edge) => {
    const key = `${edge.from}\u0000${edge.to}\u0000${edge.kind}`;
    if (seen.has(key)) out.push(problem(edge.line, 'warning', 'raci-duplicate', { role: edge.from, task: edge.to, letter: LETTER[edge.kind] }));
    seen.add(key);
  });
  model.nodes
    .filter((node) => node.kind === 'task')
    .forEach((task) => {
      const own = used.filter((edge) => edge.to === task.id);
      const count = (kind) => new Set(own.filter((edge) => edge.kind === kind).map((edge) => edge.from)).size;
      if (count('accountable') === 0) out.push(problem(task.line, 'warning', 'raci-no-accountable', { id: task.id }));
      if (count('accountable') > 1) out.push(problem(task.line, 'error', 'raci-many-accountable', { id: task.id, n: count('accountable') }));
      if (count('responsible') === 0) out.push(problem(task.line, 'warning', 'raci-no-responsible', { id: task.id }));
    });
  model.nodes
    .filter((node) => node.kind === 'role' && !used.some((edge) => edge.from === node.id))
    .forEach((role) => out.push(problem(role.line, 'warning', 'raci-idle-role', { id: role.id })));
  return out;
};

// The letters of every role in every task: Map "task\0role" -> sorted letters.
const cellsOf = (model) => {
  const cells = new Map();
  assignments(model).forEach((edge) => {
    const key = `${edge.to}\u0000${edge.from}`;
    cells.set(key, new Set([...(cells.get(key) ?? []), LETTER[edge.kind]]));
  });
  return (task, role) => ORDER.filter((letter) => cells.get(`${task}\u0000${role}`)?.has(letter));
};

const render = (model) => {
  const roles = model.nodes.filter((node) => node.kind === 'role');
  const tasks = model.nodes.filter((node) => node.kind === 'task');
  const letters = cellsOf(model);
  const head = roles.map((role) => wrap(role.label, HEAD_WRAP));
  const rows = tasks.map((task) => wrap(task.label, LABEL_WRAP));
  const cell = Math.max(CELL_MIN, ...roles.map((role) => Math.max(...wrap(role.label, HEAD_WRAP).map((line) => textWidth(line, 12))) + 20));
  const labelW = Math.max(140, ...rows.map((lines) => Math.max(...lines.map((line) => textWidth(line, 12))) + 24));
  const headH = Math.max(ROW_MIN, ...head.map((lines) => lines.length * LINE + 14));
  const top = MARGIN + 16;
  const rowH = rows.map((lines) => Math.max(ROW_MIN, lines.length * LINE + 14));
  const rowY = rowH.map((_, index) => top + headH + rowH.slice(0, index).reduce((sum, h) => sum + h, 0));
  const width = MARGIN * 2 + labelW + cell * roles.length;
  const height = top + headH + rowH.reduce((sum, h) => sum + h, 0) + MARGIN;
  const colX = (index) => MARGIN + labelW + index * cell;
  const frame = `fill="#ffffff" stroke="${MUTED}" stroke-width="1"`;

  const heads = roles
    .map(
      (role, index) =>
        `<g class="notation__node" data-id="${escapeXml(role.id)}"><title>${escapeXml(role.label)}</title><rect x="${colX(index)}" y="${top}" width="${cell}" height="${headH}" fill="#e2e8f0" stroke="${MUTED}"/>${text(colX(index) + cell / 2, top + headH / 2, head[index], 12, 700, INK)}</g>`,
    )
    .join('');
  const body = tasks
    .map((task, row) => {
      const cells = roles
        .map((role, index) => {
          const own = letters(task.id, role.id);
          const fill = own.length > 0 ? FILL[own.includes('A') ? 'A' : own[0]] : '#ffffff';
          return `<rect x="${colX(index)}" y="${rowY[row]}" width="${cell}" height="${rowH[row]}" fill="${fill}" stroke="${MUTED}"/>${own.length > 0 ? text(colX(index) + cell / 2, rowY[row] + rowH[row] / 2, [own.join('/')], 14, 700, INK) : ''}`;
        })
        .join('');
      return `<g class="notation__node" data-id="${escapeXml(task.id)}"><title>${escapeXml(task.label)}</title><rect x="${MARGIN}" y="${rowY[row]}" width="${labelW}" height="${rowH[row]}" ${frame}/>${text(MARGIN + labelW / 2, rowY[row] + rowH[row] / 2, rows[row], 12, 400, INK)}${cells}</g>`;
    })
    .join('');
  return svgDocument(
    width,
    height,
    model.title,
    `<rect x="${MARGIN}" y="${top}" width="${labelW}" height="${headH}" fill="#e2e8f0" stroke="${MUTED}"/>${heads}${body}`,
  );
};

const parseGraph = defineGraph({
  notation: 'raci',
  nodes: { role: 'role', task: 'task' },
  edges: { responsible: 'responsible', accountable: 'accountable', consulted: 'consulted', informed: 'informed' },
  edgeLabel: (edge) => LETTER[edge.kind],
  kinds: { role: still('rounded'), task: still('rect') },
  edgeKinds: Object.fromEntries(
    ['responsible', 'accountable', 'consulted', 'informed'].map((kind) => [kind, { look: ARROW, dot: 'arrowhead=normal', mermaid: '-->', plantuml: '-->' }]),
  ),
  validate,
});

export const raci = { ...parseGraph, render, spec: parseGraph.spec };
