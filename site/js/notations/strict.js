import { ruleProblem } from './rules.js';
import { isColor } from '../utils/color.js';

// Strict conformance rules that every notation shares, on top of the rules of the notation itself.
// A rule here never replaces a rule of the notation: it catches what a hand-written or hand-drawn diagram most often gets wrong.

// Notations whose flows go from one element to another, so an element that points at itself is a mistake.
// BPMN is not in the list: the owner decision of 19.12.2026 allows a loop on one element there.
const NO_SELF_LOOP = new Set([
  'dfd',
  'idef3',
  'gost',
  'uml-activity',
  'uml-usecase',
  'uml-package',
  'orgchart',
  'nodetree',
  'mindmap',
  'dag',
  'c4',
  'network',
  'decision',
  'epc',
  'pert',
  'archimate',
  'wbs',
]);

const POSITION = /^-?\d+(?:\.\d+)?x-?\d+(?:\.\d+)?$/;
const LONG_LABEL = 40;
const MAX_FAN_OUT = 7;
const key = (edge) => `${edge.from}\u0000${edge.to}\u0000${edge.kind}\u0000${edge.label}`;

const graphRules = (notation, model) => {
  const out = [];
  model.nodes.forEach((node) => {
    if (typeof node.attrs.pos === 'string' && !POSITION.test(node.attrs.pos))
      out.push(ruleProblem('strict-pos', node.line, { id: node.id, value: node.attrs.pos }));
    if (node.attrs.pos === true) out.push(ruleProblem('strict-pos', node.line, { id: node.id, value: '' }));
  });
  model.nodes.forEach((node) => {
    if (node.attrs.color !== undefined && !isColor(node.attrs.color))
      out.push(ruleProblem('strict-color', node.line, { id: node.id, value: node.attrs.color === true ? '' : node.attrs.color }));
  });
  const lower = new Map();
  model.nodes.forEach((node) => {
    const same = lower.get(node.id.toLowerCase());
    if (same && same.id !== node.id) out.push(ruleProblem('strict-id-case', node.line, { id: node.id, other: same.id }));
    else lower.set(node.id.toLowerCase(), node);
  });
  const labels = new Map();
  model.nodes.forEach((node) => {
    const at = `${node.kind}\u0000${node.label.trim().toLowerCase()}`;
    const first = labels.get(at);
    if (first && node.label !== node.id && node.label.trim().length >= 3)
      out.push(ruleProblem('strict-dup-label', node.line, { id: node.id, other: first.id, label: node.label }));
    else labels.set(at, node);
  });
  const seen = new Set();
  model.edges.forEach((edge) => {
    if (seen.has(key(edge))) out.push(ruleProblem('strict-dup-edge', edge.line, { from: edge.from, to: edge.to }));
    seen.add(key(edge));
    if (edge.from === edge.to && NO_SELF_LOOP.has(notation)) out.push(ruleProblem('strict-self-loop', edge.line, { id: edge.from }));
  });
  const fanOut = new Map();
  model.edges.forEach((edge) => fanOut.set(edge.from, (fanOut.get(edge.from) ?? 0) + 1));
  model.nodes.forEach((node) => {
    if (node.label.length > LONG_LABEL) out.push(ruleProblem('typical-long-label', node.line, { id: node.id, n: node.label.length }));
    const outs = fanOut.get(node.id) ?? 0;
    if (outs > MAX_FAN_OUT) out.push(ruleProblem('typical-fan-out', node.line, { id: node.id, n: outs, max: MAX_FAN_OUT }));
  });
  const kinds = new Set(model.edges.map(key));
  const told = new Set();
  model.edges.forEach((edge) => {
    const back = `${edge.to}\u0000${edge.from}\u0000${edge.kind}\u0000${edge.label}`;
    const pair = [edge.from, edge.to].sort().join('\u0000');
    if (notation !== 'petri' && edge.from !== edge.to && kinds.has(back) && !told.has(pair)) {
      told.add(pair);
      out.push(ruleProblem('typical-two-way', edge.line, { a: edge.from, b: edge.to }));
    }
  });
  if (notation === 'dfd') {
    const kinds = new Map(model.nodes.map((node) => [node.id, node.kind]));
    const written = new Map();
    const read = new Map();
    model.edges.forEach((edge) => {
      if (kinds.get(edge.from) === 'process') written.set(edge.to, (written.get(edge.to) ?? 0) + 1);
      if (kinds.get(edge.to) === 'process') read.set(edge.from, (read.get(edge.from) ?? 0) + 1);
    });
    model.nodes
      .filter((node) => node.kind === 'store')
      .forEach((node) => {
        const ins = written.get(node.id) ?? 0;
        const outs = read.get(node.id) ?? 0;
        if (ins > 0 && outs === 0) out.push(ruleProblem('strict-store-write-only', node.line, { id: node.id }));
        if (outs > 0 && ins === 0) out.push(ruleProblem('strict-store-read-only', node.line, { id: node.id }));
      });
  }
  return out;
};

const idef0Rules = (model) => {
  const out = [];
  const seen = new Set();
  model.arrows.forEach((arrow, index) => {
    const line = model.arrowLines[index];
    const id = `${arrow.from}.${arrow.fromPort || 'output'}->${arrow.to}.${arrow.toPort || 'input'}`;
    if (seen.has(id)) out.push(ruleProblem('strict-dup-edge', line, { from: arrow.from, to: arrow.to }));
    seen.add(id);
    if (arrow.from === arrow.to) out.push(ruleProblem('strict-idef0-feedback', line, { id: arrow.from }));
  });
  const numbers = model.boxes
    .map((box) => /^A(\d+)$/.exec(box.id))
    .filter(Boolean)
    .map((match) => Number(match[1]))
    .sort((a, b) => a - b);
  numbers.forEach((n, at) => {
    if (at > 0 && n !== numbers[at - 1] + 1 && n !== numbers[at - 1])
      out.push(
        ruleProblem('strict-idef0-gap', model.boxLines[model.boxes.findIndex((box) => box.id === `A${n}`)], {
          id: `A${n}`,
          previous: `A${numbers[at - 1]}`,
        }),
      );
  });
  model.boxes.forEach((box, index) => {
    if (box.pos !== undefined && !POSITION.test(box.pos)) out.push(ruleProblem('strict-pos', model.boxLines[index], { id: box.id, value: box.pos }));
    ['input', 'control', 'output', 'mechanism'].forEach((port) => {
      const items = box.ports[port];
      if (new Set(items.map((item) => item.toLowerCase())).size !== items.length)
        out.push(ruleProblem('strict-idef0-port-dup', model.boxLines[index], { id: box.id, port }));
    });
  });
  return out;
};

export const strictProblems = (notation, model) => {
  if (Array.isArray(model.nodes) && Array.isArray(model.edges)) return graphRules(notation, model);
  if (notation === 'idef0' && Array.isArray(model.boxes)) return idef0Rules(model);
  return [];
};
