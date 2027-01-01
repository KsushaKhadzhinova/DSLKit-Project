import { whereUsed } from './where-used.js';

// Traceability between the diagrams of a project: an element is followed by its name (the identifier in the code), so the answer is read from
// the code of every saved diagram and the code stays the only source of truth. Nothing leaves the browser.
const QUOTED = /"(?:[^"\\]|\\.)*"/g;
const DECLARATION = /^(?:abstract\s+)?[\p{L}\p{N}_-]+\s+([\p{L}\p{N}_][\p{L}\p{N}_.-]*)(?=\s|$|\{)/u;
const key = (name) => name.normalize('NFC').toLowerCase();

// Identifiers declared in the code, in the order of the code, each once.
export const declaredNames = (code) => {
  const found = new Map();
  for (const raw of String(code).split(/\r?\n/)) {
    const text = raw.replace(QUOTED, '""').trim();
    if (text === '' || text.startsWith('diagram ') || text.startsWith('#') || text.startsWith('//') || text.includes('->')) continue;
    const name = DECLARATION.exec(text)?.[1];
    if (name !== undefined && !found.has(key(name))) found.set(key(name), name);
  }
  return [...found.values()];
};

// Where the name is met in the other diagrams: [{ id, title, role: 'declaration' | 'use', line }]. A declaration outranks a use.
export const usedInOthers = (projects, currentId, name) =>
  projects.flatMap((project) => {
    if (project.id === currentId) return [];
    const own = declaredNames(project.source).find((item) => key(item) === key(name));
    const hits = whereUsed(project.source, own ?? name);
    if (hits.length === 0) return [];
    const best = hits.find((hit) => hit.role === 'declaration') ?? hits[0];
    return [{ id: project.id, title: project.title, role: best.role, line: best.line }];
  });

// Rows are elements named in two diagrams or more (one diagram traces to nothing), columns are diagrams: a cell is '', 'use' or 'declaration'.
export const traceMatrix = (projects) => {
  const names = new Map();
  for (const project of projects) for (const name of declaredNames(project.source)) if (!names.has(key(name))) names.set(key(name), name);
  const rows = [...names.values()]
    .map((name) => {
      const cells = projects.map((project) => {
        const own = declaredNames(project.source).find((item) => key(item) === key(name));
        const hits = whereUsed(project.source, own ?? name);
        if (own !== undefined && hits.some((hit) => hit.role === 'declaration')) return 'declaration';
        return hits.length > 0 ? 'use' : '';
      });
      return { name, cells, count: cells.filter((cell) => cell !== '').length };
    })
    .filter((row) => row.count >= 2)
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return { diagrams: projects.map(({ id, title }) => ({ id, title })), rows };
};

// A cell that a spreadsheet would read as a formula gets an apostrophe first; a cell with a comma, a quote or a line break is quoted.
const cell = (value) => {
  const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export const matrixToCsv = ({ diagrams, rows }, head = 'Element', marks = { declaration: 'D', use: 'U' }) =>
  [[head, ...diagrams.map((item) => item.title)], ...rows.map((row) => [row.name, ...row.cells.map((item) => marks[item] ?? '')])]
    .map((line) => line.map(cell).join(','))
    .join('\r\n');
