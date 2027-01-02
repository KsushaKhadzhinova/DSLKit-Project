import { declares, setNodePosition } from './node-position.js';
import { nextId } from './palette.js';

const SHIFT = 40;
const POSITION = /pos=(-?[\d.]+)x(-?[\d.]+)/;
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Copies the declaration of a block (with its body) under a new identifier and puts the copy a little aside.
// Links are not copied. Returns { code, id }, or null when the code has no such block.
export const copyElement = (code, id) => {
  const lines = code.split('\n');
  const at = lines.findIndex((line) => declares(line, id));
  if (at < 0) return null;
  let end = at;
  if (lines[at].trimEnd().endsWith('{')) {
    const close = lines.findIndex((line, index) => index > at && line.trim() === '}');
    end = close < 0 ? lines.length - 1 : close;
  }
  const prefix = /^[^\d]*/.exec(id)[0] || 'N';
  const fresh = nextId(code, prefix);
  const head = lines[at].replace(new RegExp(`^(\\s*(?:abstract\\s+)?[\\w-]+\\s+)${escapeRegExp(id)}`), (_, lead) => `${lead}${fresh}`);
  const copy = [head, ...lines.slice(at + 1, end + 1)];
  const text = `${code.trimEnd()}\n${copy.join('\n')}`;
  const place = POSITION.exec(lines[at]);
  if (!place) return { code: text, id: fresh };
  return { code: setNodePosition(text, fresh, Number(place[1]) + SHIFT, Number(place[2]) + SHIFT), id: fresh };
};

// The clipboard action of Ctrl+C or Ctrl+V: 'copy', 'paste' or null. The physical key counts too, so a Russian layout works.
export const clipboardAction = (event) => {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null;
  const key = event.key?.toLowerCase();
  if (event.code === 'KeyC' || key === 'c') return 'copy';
  return event.code === 'KeyV' || key === 'v' ? 'paste' : null;
};
