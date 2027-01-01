const isWordChar = (char) => char !== undefined && /^[\p{L}\p{N}_]$/u.test(char);

// Every place of the query in the text: plain text, no patterns (so a query can never be slow), the places never overlap.
export const findMatches = (text, query, { matchCase = false, wholeWord = false } = {}) => {
  if (query === '') return [];
  const folded = !matchCase && text.toLowerCase().length === text.length && query.toLowerCase().length === query.length;
  const haystack = folded ? text.toLowerCase() : text;
  const needle = folded ? query.toLowerCase() : query;
  const found = [];
  let from = 0;
  while (from <= haystack.length - needle.length) {
    const at = haystack.indexOf(needle, from);
    if (at === -1) break;
    const end = at + needle.length;
    if (wholeWord && (isWordChar(text[at - 1]) || isWordChar(text[end]))) from = at + 1;
    else {
      found.push(at);
      from = end;
    }
  }
  return found;
};

// The text with the places from `places` (all of them by default) replaced.
export const replaceMatches = (text, query, replacement, options = {}, places = findMatches(text, query, options)) => {
  let result = '';
  let last = 0;
  places.forEach((at) => {
    result += text.slice(last, at) + replacement;
    last = at + query.length;
  });
  return result + text.slice(last);
};

// The smallest block that holds the line (to fold it), or null.
export const innermostBlock = (ranges, line) =>
  ranges.filter(({ from, to }) => line >= from && line <= to).sort((a, b) => a.to - a.from - (b.to - b.from))[0] ?? null;
