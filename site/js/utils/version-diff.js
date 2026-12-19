import { diffLines } from './diff.js';
import { parseDiagram } from '../notations/index.js';

// A comparison of two versions of a diagram: the changed lines of the code and what changed in the model (elements and links).
const ids = (model) => new Set((model.entities ?? model.nodes ?? model.classes ?? model.participants ?? []).map((node) => node.id));
const links = (model) => (model.relations ?? model.edges ?? model.messages ?? []).length;

export const compareVersions = (before, after) => {
  const a = parseDiagram(before);
  const b = parseDiagram(after);
  const was = ids(a);
  const now = ids(b);
  const lines = diffLines(String(before), String(after));
  return {
    same: lines.every((line) => line.type === 'same'),
    lines,
    added: [...now].filter((id) => !was.has(id)),
    removed: [...was].filter((id) => !now.has(id)),
    delta: { nodes: now.size - was.size, links: links(b) - links(a) },
  };
};
