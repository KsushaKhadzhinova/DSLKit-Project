import { parseDiagram } from '../notations/index.js';

// A link of the drawing is a single line of the code; these helpers find it, delete it and write its label.
const CLASS_NOTATIONS = new Set(['uml-class', 'idef4']);
const QUOTED = /"(?:[^"\\]|\\.)*"/;

const linksOf = (model) => [...(model.edges ?? []), ...(model.relations ?? []), ...(model.categories ?? []).flatMap((category) => category.links)];

// The link written on a line (counted from 1), or null when the line is not a link.
export const edgeAt = (code, line) => linksOf(parseDiagram(code)).find((edge) => edge.line === line) ?? null;

export const removeEdge = (code, line) =>
  code
    .split('\n')
    .filter((_, index) => index !== line - 1)
    .join('\n');

const ignoredLabels = (code, line) => parseDiagram(code).problems.filter((item) => item.code === 'edge-label-ignored' && item.line === line).length;

const withLabel = (text, edge, label, notation) => {
  if (CLASS_NOTATIONS.has(notation)) {
    const colon = text.indexOf(':');
    return `${(colon < 0 ? text : text.slice(0, colon)).trimEnd()} : ${label}`;
  }
  const quoted = `"${label.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  if (QUOTED.test(text)) return text.replace(QUOTED, () => quoted);
  // Without a label yet: it goes right after the second end of the link, before the attributes.
  const end = text.indexOf(edge.to, text.indexOf(edge.from) + edge.from.length) + edge.to.length;
  return `${text.slice(0, end)} ${quoted}${text.slice(end)}`;
};

// The code with a new label of the link on the line, or null when this kind of link cannot show one.
export const labelEdge = (code, line, label) => {
  const edge = edgeAt(code, line);
  if (!edge) return null;
  const lines = code.split('\n');
  lines[line - 1] = withLabel(lines[line - 1], edge, label, parseDiagram(code).notation);
  const next = lines.join('\n');
  if (edgeAt(next, line)?.label !== label || ignoredLabels(next, line) > ignoredLabels(code, line)) return null;
  return next;
};
