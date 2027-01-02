// The shared pieces of the text importers.
const MAX_LABEL = 80;
// The characters of a name: letters and digits of any alphabet, so Russian names are read as they are.
export const CH = '\\p{L}\\p{M}\\p{N}_';
export const sanitizeId = (raw) => {
  const id = String(raw)
    .replace(/^"|"$/g, '')
    .replace(/[^\p{L}\p{M}\p{N}_.-]+/gu, '_')
    .replace(/^-+|-+$/g, '');
  return id === '' ? 'n' : id;
};
export const cleanText = (raw) =>
  String(raw ?? '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/#quot;/g, "'")
    .replace(/\\(?=")/g, '')
    .replace(/"/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_LABEL)
    // A backslash stays in the text; the DSL string wants it doubled.
    .replace(/\\/g, '\\\\');
export const unquoted = (value) => value.trim().replace(/^"(.*)"$/, '$1');

export const titleOf = (lines, fallback) => {
  const line = lines.find((item) => /^title\s+/i.test(item));
  return line ? cleanText(line.replace(/^title\s+/i, '')) || fallback : fallback;
};

export const addUnique = (list, value) => {
  if (!list.includes(value)) list.push(value);
};

// Mermaid front matter: the title of the diagram stands in `---` lines before its first word.
const FRONT = /^\s*---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;
export const splitFront = (text) => {
  const found = FRONT.exec(text);
  if (!found) return { body: text, title: '' };
  const line = /^title:(.*)$/m.exec(found[1]);
  const value = line ? line[1].trim().replace(/^(["'])(.*)\1$/, '$2') : '';
  return { body: text.slice(found[0].length), title: cleanText(value) };
};
