import { declares } from './node-position.js';

// "Where used": the lines of the code in which an element is named. The code stays the only source of truth, so the answer is read from
// the lines: a line that declares the element, or a line that names its identifier outside quotes (a link, a message, a relation).
const QUOTED = /"(?:[^"\\]|\\.)*"/g;
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// [{ line, role: 'declaration' | 'use', text }] in the order of the code; the header line never counts.
export const whereUsed = (code, id) => {
  const word = new RegExp(`(?:^|[^\\w-])${escapeRegExp(id)}(?![\\w-])`);
  return String(code)
    .split(/\r?\n/)
    .flatMap((raw, index) => {
      const text = raw.trim();
      if (text === '' || text.startsWith('diagram ')) return [];
      if (declares(raw, id)) return [{ line: index + 1, role: 'declaration', text }];
      return word.test(raw.replace(QUOTED, '""')) ? [{ line: index + 1, role: 'use', text }] : [];
    });
};
