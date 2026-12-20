// The links of one block as fields: label and direction. The code stays the only source of truth: a link is a line of the code,
// and a change rewrites that line only. A line that does not look like `<word> A -> B "label"` or `A -> B : text` is not listed.
const ARROW = '(?:--\\|>|\\.\\.\\|>|-->|->>|\\.\\.>|->|--)';
const WORDED = new RegExp(`^(\\s*)([a-z][\\w-]*)(\\s+)([^\\s"]+)(\\s*)(${ARROW})(\\s*)([^\\s":]+)(.*)$`);
const SHORT = new RegExp(`^(\\s*)()()([^\\s"]+)(\\s+)(${ARROW})(\\s+)([^\\s":]+)(.*)$`);
const QUOTED = /^\s+"((?:[^"\\]|\\.)*)"(.*)$/;
const COLON = /^\s*:\s*(.*)$/;
const DIRECTED = />/;

const read = (text) => {
  const match = WORDED.exec(text) ?? SHORT.exec(text);
  if (!match) return null;
  const [, indent, word, gap, from, space, arrow, space2, to, rest] = match;
  const quoted = QUOTED.exec(rest);
  const colon = COLON.exec(rest);
  const label = quoted ? quoted[1].replace(/\\(["\\])/g, '$1') : colon ? colon[1] : '';
  const attrs = quoted ? quoted[2] : colon ? '' : rest;
  return { indent, word, gap, from, space, arrow, space2, to, label, attrs, style: colon ? 'colon' : 'quoted' };
};

// [{ line, from, to, kind, label, directed }] for every line that links the block, in the order of the code.
export const linksOf = (code, id) =>
  String(code)
    .split('\n')
    .flatMap((text, index) => {
      const link = read(text);
      if (!link || (link.from !== id && link.to !== id) || link.word === 'path' || link.word === 'diagram') return [];
      return [{ line: index + 1, from: link.from, to: link.to, kind: link.word, label: link.label, directed: DIRECTED.test(link.arrow) }];
    });

const write = (link, label) => {
  const text = label === '' ? '' : link.style === 'colon' ? ` : ${label}` : ` "${label.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  return `${link.indent}${link.word}${link.gap}${link.from}${link.space}${link.arrow}${link.space2}${link.to}${text}${link.attrs}`;
};

const change = (code, line, build) => {
  const lines = String(code).split('\n');
  const link = read(lines[line - 1] ?? '');
  if (!link) return null;
  lines[line - 1] = build(link);
  return lines.join('\n');
};

// A new label for the link on a line; an empty label removes it. Returns null when the line is not a link.
export const setLinkLabel = (code, line, label) => change(code, line, (link) => write(link, String(label).replace(/\s+/g, ' ').trim()));

// Reverses the link on a line: the arrow now runs from the other block. Returns null when the line is not a link or has no direction.
export const reverseLink = (code, line) => {
  const lines = String(code).split('\n');
  const link = read(lines[line - 1] ?? '');
  if (!link || !DIRECTED.test(link.arrow)) return null;
  return change(code, line, (found) => write({ ...found, from: found.to, to: found.from }, found.label));
};
