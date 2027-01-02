import { parseDsl } from './dataParser.js';
import { whereUsed } from './where-used.js';

// Links between the diagrams of one project list. The code stays the only source of truth: nothing is stored, a link is read from the
// names in the code of the other diagrams.
const plain = (text) => String(text).trim().replace(/\s+/g, ' ').toLowerCase();
const others = (projects, currentId) => projects.filter((project) => project.id !== currentId);
const CONTEXT = /^A-?0$/;

// The diagrams of the same notation that name the element too: [{ id, title, uses: [{ line, role, text }] }].
export const usedInProjects = (projects, currentId, notation, id) =>
  others(projects, currentId)
    .filter((project) => project.notation === notation)
    .flatMap((project) => {
      const uses = whereUsed(project.source, id);
      return uses.length > 0 ? [{ id: project.id, title: project.title, uses }] : [];
    });

// IDEF0, A0 to A1 by names: the decomposition of a box is the diagram that is named like the box; the parent of a context diagram
// (A0) is the diagram that has a box named like this diagram. { children: [{ id, title }], parents: [{ id, title, box }] }.
export const idef0Links = (projects, currentId, source, boxId) => {
  const current = parseDsl(source);
  const box = current.boxes.find((item) => item.id === boxId);
  const related = others(projects, currentId).filter((project) => project.notation === 'idef0');
  const name = plain(box?.name ?? '');
  const title = plain(current.title);
  const children = name === '' ? [] : related.filter((project) => plain(parseDsl(project.source).title) === name);
  const parents =
    title === '' || !CONTEXT.test(boxId)
      ? []
      : related.flatMap((project) => {
          const parent = parseDsl(project.source).boxes.find((item) => plain(item.name) === title);
          return parent ? [{ id: project.id, title: project.title, box: parent.id }] : [];
        });
  return { children: children.map((project) => ({ id: project.id, title: project.title })), parents };
};
