// Free mode: a diagram that is drawn without the check of its notation.
// The mode belongs to the diagram and lives in its text, as the comment line `// dslkit-mode: free`.
// A comment is skipped by every parser, so the line travels with saving, undo, sync, import and export without a new field anywhere,
// and a diagram without the line is strict (the default, also for every project made before this mode existed).
export const FREE_LINE = '// dslkit-mode: free';
const FREE_PATTERN = /^\s*\/\/\s*dslkit-mode:\s*free\s*$/i;

// Codes that say the text itself cannot be read; they stay errors in free mode, so the code never breaks silently.
const SYNTAX = new Set(['syntax', 'syntax-short', 'did-you-mean', 'unclosed', 'no-header', 'header-kind', 'header-kind-unknown', 'header-unknown']);

export const isFreeSource = (source) =>
  String(source)
    .split(/\r?\n/)
    .some((line) => FREE_PATTERN.test(line));

// The text in the other mode. Nothing but the one comment line is added or removed.
export const withMode = (source, free) => {
  const lines = String(source).split(/\r?\n/);
  const rest = lines.filter((line) => !FREE_PATTERN.test(line));
  if (!free) return rest.join('\n');
  while (rest.length > 0 && rest[rest.length - 1].trim() === '') rest.pop();
  return [...rest, FREE_LINE].join('\n');
};

// Free mode keeps the syntax errors and turns every rule of the notation into a hint (the panel folds them).
export const applyFreeMode = (problems) =>
  problems.map((item) => (SYNTAX.has(item.code) || item.severity === 'info' ? item : { ...item, severity: 'info', soft: true }));

// How many problems the strict mode would show, for the message on the way back.
export const strictCount = (problems) => problems.filter((item) => !SYNTAX.has(item.code) && item.severity !== 'info').length;
