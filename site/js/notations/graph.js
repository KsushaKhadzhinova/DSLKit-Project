import { ID, LETTERS, STR, parseAttrs, problem, quoteDot, unquote } from './common.js';
import { SHAPES, renderLayout } from './svg.js';
import { renderFlow } from './flow-render.js';
import { isFreeSource } from './free-mode.js';
import { inkOn, isColor, normalizeColor } from '../utils/color.js';

const ATTRS = `((?:\\s+[\\w${LETTERS}.-]+(?:=[\\w${LETTERS}.#-]+)?)*)`;
const plain = (node) => node.label;
const identity = (node) => node;

// A graph notation is described by data: node keywords, edge keywords, symbol tables and a validator.
// parse() reads the statements, the generators and the SVG renderer work from the same tables.
const FRAME_PAD = 28;
const FRAME_HEAD = 20;
export const defineGraph = (spec) => {
  const nodeRe = new RegExp(`^(${Object.keys(spec.nodes).join('|')})\\s+(${ID})(?:\\s+${STR})?${ATTRS}\\s*$`);
  const edgeRe = new RegExp(`^(${Object.keys(spec.edges).join('|')})\\s+(${ID})\\s*->\\s*(${ID})(?:\\s+${STR})?${ATTRS}\\s*$`);
  const init = spec.init ?? identity;
  const edgeLabel = spec.edgeLabel ?? ((edge) => edge.label);

  // Free mode takes any keyword: an unknown block is drawn as the first kind of the notation, an unknown link as its first kind of link.
  const anyNodeRe = new RegExp(`^([\\w${LETTERS}-]+)\\s+(${ID})(?:\\s+${STR})?${ATTRS}\\s*$`);
  const anyEdgeRe = new RegExp(`^(?:([\\w${LETTERS}-]+)\\s+)?(${ID})\\s*->\\s*(${ID})(?:\\s+${STR})?${ATTRS}\\s*$`);
  const parseFree = (lines, header) => {
    const model = { notation: spec.notation, kind: header.kind, title: header.title, nodes: [], edges: [], problems: [], free: true };
    const nodeKind = Object.values(spec.nodes)[0];
    const edgeKind = Object.values(spec.edges)[0];
    const byId = new Map();
    const add = (id, kind, label, attrs, n) => {
      const node = init({ id, kind, label, attrs, line: n });
      byId.set(id, node);
      model.nodes.push(node);
    };
    const edges = [];
    lines.forEach(({ n, text }) => {
      let match;
      if ((match = nodeRe.exec(text)) || (match = anyNodeRe.exec(text))) {
        if (byId.has(match[2])) model.problems.push(problem(n, 'error', 'duplicate', { id: match[2], first: byId.get(match[2]).line }));
        else add(match[2], spec.nodes[match[1]] ?? nodeKind, unquote(match[3] ?? match[2]), parseAttrs(match[4]), n);
      } else if ((match = anyEdgeRe.exec(text))) {
        edges.push({
          from: match[2],
          to: match[3],
          label: unquote(match[4] ?? ''),
          kind: spec.edges[match[1]] ?? edgeKind,
          attrs: parseAttrs(match[5]),
          line: n,
        });
      } else model.problems.push(problem(n, 'error', 'syntax', { text }));
    });
    edges.forEach((edge) => {
      [edge.from, edge.to].filter((id) => !byId.has(id)).forEach((id) => add(id, nodeKind, id, {}, edge.line));
      model.edges.push(edge);
    });
    model.empty = model.nodes.length === 0;
    return model;
  };

  const parse = (lines, header, source = '') => {
    if (isFreeSource(source)) return parseFree(lines, header);
    const model = { notation: spec.notation, kind: header.kind, title: header.title, nodes: [], edges: [], problems: [] };
    const pending = [];
    const byId = new Map();
    lines.forEach(({ n, text }) => {
      let match;
      if ((match = nodeRe.exec(text))) {
        const known = byId.get(match[2]);
        if (known) model.problems.push(problem(n, 'error', 'duplicate', { id: match[2], first: known.line }));
        else {
          const label = unquote(match[3] ?? match[2]);
          const node = init({ id: match[2], kind: spec.nodes[match[1]], label, attrs: parseAttrs(match[4]), line: n });
          byId.set(match[2], node);
          model.nodes.push(node);
        }
      } else if ((match = edgeRe.exec(text))) {
        pending.push({ from: match[2], to: match[3], label: unquote(match[4] ?? ''), kind: spec.edges[match[1]], attrs: parseAttrs(match[5]), line: n });
      } else {
        model.problems.push(problem(n, 'error', 'syntax', { text }));
      }
    });
    pending.forEach((edge) => {
      const missing = [edge.from, edge.to].filter((id) => !byId.has(id));
      missing.forEach((id) => model.problems.push(problem(edge.line, 'error', 'unknown-ref', { id })));
      if (missing.length > 0) return;
      model.edges.push(edge);
      // A kind of link with a fixed text («include», «import» ...) draws that text only: a label written by hand would be accepted and never shown.
      if (edge.label !== '' && !edgeLabel(edge).includes(edge.label))
        model.problems.push(problem(edge.line, 'warning', 'edge-label-ignored', { kind: edge.kind }));
    });
    model.problems.push(...spec.validate(model));
    model.empty = model.nodes.length === 0;
    return model;
  };

  const nameOf = (model) => new Map(model.nodes.map((node, index) => [node.id, `n${index}`]));
  const kindOf = (node) => spec.kinds[node.kind];

  const toDot = (model) => {
    const names = nameOf(model);
    const lines = ['digraph diagram {', '  rankdir=LR;', '  node [fontname="Helvetica"];', '  edge [fontname="Helvetica", fontsize=10];'];
    if (model.title) lines.push(`  label=${quoteDot(model.title)};`, '  labelloc=t;');
    model.nodes.forEach((node) => lines.push(`  ${names.get(node.id)} [label=${quoteDot(kindOf(node).text(node))}, ${kindOf(node).dot}];`));
    model.edges.forEach((edge) => {
      const label = edgeLabel(edge);
      lines.push(`  ${names.get(edge.from)} -> ${names.get(edge.to)} [${spec.edgeKinds[edge.kind].dot}${label ? `, label=${quoteDot(label)}` : ''}];`);
    });
    return [...lines, '}'].join('\n');
  };

  // Mermaid shapes are shared by many kinds of nodes, so the notation, the title, the real ids and the kinds travel in a comment that Mermaid ignores and the importer reads back.
  const keyword = (table, kind) => Object.keys(table).find((word) => table[word] === kind);
  const meta = (model, names) =>
    `  %% dslkit ${JSON.stringify({
      notation: model.notation,
      title: model.title,
      nodes: Object.fromEntries(
        model.nodes.map((node) => [
          names.get(node.id),
          { id: node.id, word: keyword(spec.nodes, node.kind), color: isColor(node.attrs.color) ? normalizeColor(node.attrs.color) : undefined },
        ]),
      ),
      edges: model.edges.map((edge) => keyword(spec.edges, edge.kind)),
    })}`;

  const toMermaid = (model) => {
    const names = nameOf(model);
    const text = (value) => String(value).replace(/"/g, '#quot;').replace(/\n/g, '<br/>');
    const lines = ['flowchart LR'];
    model.nodes.forEach((node) => {
      const [open, close] = kindOf(node).mermaid;
      lines.push(`  ${names.get(node.id)}${open}"${text(kindOf(node).text(node))}"${close}`);
    });
    model.nodes
      .filter((node) => isColor(node.attrs.color))
      .forEach((node) => {
        const fill = normalizeColor(node.attrs.color);
        lines.push(`  style ${names.get(node.id)} fill:${fill},color:${inkOn(fill)}`);
      });
    model.edges.forEach((edge) => {
      const label = edgeLabel(edge);
      lines.push(`  ${names.get(edge.from)} ${spec.edgeKinds[edge.kind].mermaid}${label ? `|"${text(label)}"|` : ''} ${names.get(edge.to)}`);
    });
    lines.push(meta(model, names));
    return lines.join('\n');
  };

  const toPlantUml = (model) => {
    const names = nameOf(model);
    const text = (value) => String(value).replace(/"/g, "'").replace(/\r?\n/g, '\\n');
    const lines = ['@startuml', 'left to right direction'];
    if (model.title) lines.push(`title ${text(model.title)}`);
    model.nodes.forEach((node) =>
      lines.push(
        `${kindOf(node).plantuml} "${text(kindOf(node).text(node))}" as ${names.get(node.id)}${isColor(node.attrs.color) ? ` ${normalizeColor(node.attrs.color)}` : ''}`,
      ),
    );
    model.edges.forEach((edge) => {
      const label = edgeLabel(edge);
      lines.push(`${names.get(edge.from)} ${spec.edgeKinds[edge.kind].plantuml} ${names.get(edge.to)}${label ? ` : ${text(label)}` : ''}`);
    });
    return [...lines, '@enduml'].join('\n');
  };

  // A node of the kind spec.frame.host that holds other nodes (they name it in the attribute spec.frame.by) is drawn as the outline round them, not as a block.
  const framed = (model) => {
    const hosts = spec.frame
      ? model.nodes.filter((node) => node.kind === spec.frame.host && model.nodes.some((other) => other.attrs[spec.frame.by] === node.id))
      : [];
    const frames = (placed) =>
      hosts.map((host) => {
        const members = model.nodes.filter(
          (node) => node.attrs[spec.frame.by] === host.id || model.nodes.some((owner) => owner.attrs[spec.frame.by] === host.id && node.attrs.of === owner.id),
        );
        const items = members.map((node) => placed.get(node.id));
        const x = Math.min(...items.map((item) => item.x)) - FRAME_PAD;
        const y = Math.min(...items.map((item) => item.y)) - FRAME_PAD - FRAME_HEAD;
        return {
          id: host.id,
          label: kindOf(host).text(host),
          color: isColor(host.attrs.color) ? normalizeColor(host.attrs.color) : null,
          x,
          y,
          w: Math.max(...items.map((item) => item.x + item.w)) + FRAME_PAD - x,
          h: Math.max(...items.map((item) => item.y + item.h)) + FRAME_PAD - y,
        };
      });
    return { nodes: model.nodes.filter((node) => !hosts.includes(node)), frames };
  };

  const render = (model) =>
    (spec.flow ? renderFlow : renderLayout)({
      ...(spec.flow ?? {}),
      title: model.title,
      ...(({ nodes, frames }) => ({ nodes, ...(spec.flow ? {} : { frames }) }))(framed(model)),
      edges: model.edges,
      size: (node) => kindOf(node).size(node),
      draw: (item) => SHAPES[kindOf(item.node).shape](item),
      style: (edge, source, target) => spec.edgeKinds[edge.kind].look(edge, source, target),
      look: (edge) => spec.edgeKinds[edge.kind].look(edge),
      labelOf: edgeLabel,
    });

  return { parse, generators: { graphviz: toDot, mermaid: toMermaid, plantuml: toPlantUml, ...spec.custom }, render, spec };
};

export { plain };

// Shared structural checks for notations built around a start node, end nodes and flows between them
// (BPMN, UML activity, UML state machine, GOST flowcharts, IDEF3).
export const checkFlow = (model, cfg) => {
  const out = [];
  const { nodes, edges } = model;
  const incoming = new Map(nodes.map((node) => [node.id, []]));
  const outgoing = new Map(nodes.map((node) => [node.id, []]));
  edges.forEach((edge) => {
    outgoing.get(edge.from).push(edge);
    incoming.get(edge.to).push(edge);
  });
  const starts = nodes.filter((node) => cfg.start.includes(node.kind));
  const ends = nodes.filter((node) => cfg.end.includes(node.kind));
  if (starts.length === 0) out.push(problem(1, 'error', 'flow-no-start', { kind: cfg.start[0] }));
  // BPMN and UML activity allow several parallel entry points; the other notations keep exactly one start.
  // BPMN 2.0.2 allows several start events without a warning (5.1.27, from a secondary source), so BPMN does not report them.
  if (!cfg.quietMultiStart)
    starts.slice(1).forEach((node) =>
      out.push(
        problem(node.line, cfg.multiStart ? 'warning' : 'error', cfg.multiStart ? 'flow-multi-start-parallel' : 'flow-multi-start', {
          kind: cfg.start[0],
          id: node.id,
        }),
      ),
    );
  if (cfg.requireEnd && ends.length === 0) out.push(problem(1, 'error', 'flow-no-end', { kind: cfg.end[0] }));
  starts.forEach((node) => incoming.get(node.id).forEach((edge) => out.push(problem(edge.line, 'error', 'flow-start-incoming', { id: node.id }))));
  ends.forEach((node) => outgoing.get(node.id).forEach((edge) => out.push(problem(edge.line, 'error', 'flow-end-outgoing', { id: node.id }))));

  const reached = new Set(starts.map((node) => node.id));
  const queue = [...reached];
  for (let next = 0; next < queue.length; next += 1) {
    outgoing.get(queue[next]).forEach(({ to }) => {
      if (!reached.has(to)) {
        reached.add(to);
        queue.push(to);
      }
    });
  }
  if (starts.length > 0)
    nodes.filter((node) => !reached.has(node.id)).forEach((node) => out.push(problem(node.line, 'error', 'flow-unreachable', { id: node.id })));

  nodes
    .filter((node) => reached.has(node.id) && !cfg.end.includes(node.kind) && outgoing.get(node.id).length === 0)
    .forEach((node) => out.push(problem(node.line, cfg.deadEnd, 'flow-dead-end', { id: node.id })));

  nodes
    .filter((node) => cfg.gateways.includes(node.kind))
    .forEach((node) => {
      const ins = incoming.get(node.id).length;
      const outs = outgoing.get(node.id).length;
      if (ins >= 2 && outs >= 2) out.push(problem(node.line, 'warning', 'gateway-mixed', { id: node.id }));
      else if (ins <= 1 && outs <= 1) out.push(problem(node.line, 'warning', 'gateway-neither', { id: node.id }));
      else if (outs >= 2 && cfg.labelled.includes(node.kind)) {
        outgoing
          .get(node.id)
          .filter((edge) => edge.label === '')
          .forEach((edge) => out.push(problem(edge.line, 'warning', 'flow-unlabelled-branch', { id: node.id })));
      }
    });
  return out;
};
