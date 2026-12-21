// The links of one block as fields: label and direction. The code stays the only source of truth: a link is a line of the code,
// and a change rewrites that line only. A line that does not look like `<word> A -> B "label"` or `A -> B : text` is not listed.
const ARROWS = new Set(['--|>', '..|>', '-->', '->>', '..>', '->', '--']);
const DIRECTED = />/;
const BLANK = /\s/;
const WORD = /^[a-z][\w-]*$/;

// The words of a line with the blanks before each: [{ gap, text }]; a word ends at a blank.
const words = (text) => {
  const out = [];
  let at = 0;
  while (at < text.length) {
    let end = at;
    while (end < text.length && BLANK.test(text[end])) end += 1;
    const start = end;
    while (end < text.length && !BLANK.test(text[end])) end += 1;
    if (end > start) out.push({ gap: text.slice(at, start), text: text.slice(start, end), end });
    at = end;
  }
  return out;
};

// The label of what follows the target: `"label" attrs`, or `: text`, or only attributes.
const tail = (rest) => {
  const lead = rest.trimStart();
  if (lead.startsWith(':')) return { label: lead.slice(1).trim(), attrs: '', style: 'colon' };
  const close = lead.startsWith('"') && rest.startsWith(' ') ? quoteEnd(lead) : -1;
  if (close < 0) return { label: '', attrs: rest, style: 'quoted' };
  return { label: lead.slice(1, close).replace(/\\(["\\])/g, '$1'), attrs: lead.slice(close + 1), style: 'quoted' };
};
const quoteEnd = (text) => {
  for (let at = 1; at < text.length; at += 1) {
    if (text[at] === '\\') at += 1;
    else if (text[at] === '"') return at;
  }
  return -1;
};

const read = (text) => {
  const found = words(text);
  const at = found.findIndex((item) => ARROWS.has(item.text));
  if (at < 1 || at > 2 || at + 1 >= found.length) return null;
  const word = at === 2 ? found[0].text : '';
  if (at === 2 && !WORD.test(word)) return null;
  const from = found[at - 1];
  const target = found[at + 1];
  if (from.text.startsWith('"') || target.text.startsWith('"')) return null;
  const stop = target.text.indexOf(':');
  const to = stop < 0 ? target.text : target.text.slice(0, stop);
  if (to === '') return null;
  const rest = text.slice(target.end - target.text.length + to.length);
  return {
    indent: at === 2 ? found[0].gap : from.gap,
    word,
    gap: at === 2 ? from.gap : '',
    from: from.text,
    space: found[at].gap,
    arrow: found[at].text,
    space2: target.gap,
    to,
    ...tail(rest),
  };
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
