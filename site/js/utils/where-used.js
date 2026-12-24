import { declares } from './node-position.js';

// "Where used": the lines of the code in which an element is named. The code stays the only source of truth, so the answer is read from
// the lines: a line that declares the element, or a line that names its identifier outside quotes (a link, a message, a relation).
const QUOTED = /"(?:[^"\\]|\\.)*"/g;
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// A name is whole only when it is not a piece of a longer identifier: no letter, digit, mark or underscore stands next to it, and no
// hyphen that joins it to one (the hyphen of an arrow, user->api, does not). A dot before it makes it a part of a longer name (\b is
// ASCII-only and would not see Cyrillic).
const NAME_CHAR = '[\\p{L}\\p{M}\\p{N}_]';
export const wholeName = (id, flags = '') => new RegExp(`(?<!${NAME_CHAR}|\\.|${NAME_CHAR}-)${escapeRegExp(id)}(?!${NAME_CHAR}|-${NAME_CHAR})`, `u${flags}`);

// The text after the colon of a message or a relation is its label, not a name: it does not join or use an element. The colon needs no
// spaces around it; a colon with no arrow or dash before it (the cardinality 1:N) is not the start of a label.
const LINK_MARKS = /->|--|\.\.|\*--|o--/;
export const withoutLabel = (text) => {
  const head = text.slice(0, text.indexOf(':') + 1).slice(0, -1);
  return LINK_MARKS.test(head) ? head : text;
};

// [{ line, role: 'declaration' | 'use', text }] in the order of the code; the header line never counts.
export const whereUsed = (code, id) => {
  const word = wholeName(id);
  return String(code)
    .split(/\r?\n/)
    .flatMap((raw, index) => {
      const text = raw.trim();
      if (text === '' || text.startsWith('diagram ')) return [];
      if (declares(raw, id)) return [{ line: index + 1, role: 'declaration', text }];
      return word.test(withoutLabel(raw.replace(QUOTED, '""'))) ? [{ line: index + 1, role: 'use', text }] : [];
    });
};
