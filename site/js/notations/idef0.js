import { parseDsl } from '../utils/dataParser.js';
import { problem } from './common.js';

const INPUT_PORTS = ['input', 'control', 'mechanism'];
// FIPS 183, 3.3.3: the box of the context diagram is A-0 (A0), the boxes of a decomposition are numbered 1 to 6.
const BOX_ID = /^A(-?0|[1-6])$/;
// The context diagram holds one block, written A-0 or A0.
const CONTEXT = /^A-?0$/;

const WORDS = ['diagram', 'box', 'arrow', 'input', 'control', 'output', 'mechanism'];

// One letter missing, added, changed or two neighbours swapped.
const oneEditApart = (a, b) => {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  const [x, y] = [a.slice(i), b.slice(i)];
  return x.slice(1) === y || x === y.slice(1) || x.slice(1) === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
};

const unreadLine = (line, text) => {
  const first = text
    .trim()
    .split(/[\s:]+/)[0]
    .toLowerCase();
  const word = WORDS.includes(first) ? undefined : WORDS.find((name) => oneEditApart(first, name));
  return word ? problem(line, 'error', 'did-you-mean', { word }) : problem(line, 'error', 'syntax-short');
};

const validate = (model, lines) => {
  const out = model.skipped.map((line) => unreadLine(line, lines[line - 1]));
  const seen = new Map();
  model.boxes.forEach((box, index) => {
    const line = model.boxLines[index];
    if (seen.has(box.id)) out.push(problem(line, 'error', 'duplicate', { id: box.id, first: seen.get(box.id) }));
    else seen.set(box.id, line);
    if (!BOX_ID.test(box.id)) out.push(problem(line, 'warning', 'idef0-id', { id: box.id }));
  });
  const known = (id) => model.boxes.some((box) => box.id === id);
  model.arrows.forEach((arrow, index) => {
    const line = model.arrowLines[index];
    [arrow.from, arrow.to].filter((id) => !known(id)).forEach((id) => out.push(problem(line, 'error', 'unknown-ref', { id })));
    if (arrow.fromPort !== '' && arrow.fromPort !== 'output') out.push(problem(line, 'error', 'idef0-arrow-from', { port: arrow.fromPort }));
    if (arrow.toPort !== '' && !INPUT_PORTS.includes(arrow.toPort)) out.push(problem(line, 'error', 'idef0-arrow-to', { port: arrow.toPort }));
  });
  model.boxes.forEach((box, index) => {
    const line = model.boxLines[index];
    const leaves = model.arrows.some((arrow) => arrow.from === box.id && (arrow.fromPort === '' || arrow.fromPort === 'output'));
    const controlled = model.arrows.some((arrow) => arrow.to === box.id && arrow.toPort === 'control');
    if (box.ports.output.length === 0 && !leaves) out.push(problem(line, 'error', 'idef0-no-output', { id: box.id }));
    if (box.ports.control.length === 0 && !controlled) out.push(problem(line, 'error', 'idef0-no-control', { id: box.id }));
  });
  const decomposed = model.boxes.filter((box) => !CONTEXT.test(box.id));
  if (model.boxes.length > decomposed.length && model.boxes.length > 1)
    out.push(problem(model.boxLines[model.boxes.findIndex((box) => CONTEXT.test(box.id))], 'warning', 'idef0-context', {}));
  if (decomposed.length > 0 && !decomposed.some((box) => box.id === 'A1'))
    out.push(problem(model.boxLines[model.boxes.indexOf(decomposed[0])], 'error', 'idef0-first-box', { id: decomposed[0].id }));
  if (decomposed.length > 0 && (decomposed.length < 3 || decomposed.length > 6))
    out.push(problem(model.boxLines[0], 'warning', 'idef0-count', { n: decomposed.length }));
  return out;
};

export const parseIdef0 = (source) => {
  // Comment lines are blanked, not removed, so the line numbers stay.
  const text = String(source).replace(/^[ \t]*\/\/.*$/gm, '');
  const model = parseDsl(text);
  model.notation = 'idef0';
  model.problems = validate(model, text.split('\n'));
  model.empty = model.boxes.length === 0;
  return model;
};
