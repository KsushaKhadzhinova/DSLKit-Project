// The version of the DSL is written in the file as a comment line before the header: `// dsl-version: 2`.
// A file without the line is of the legacy version 1. Older files are brought to the current version step by step, nothing is lost;
// a file of a newer version is left as it is and a warning is given.
export const CURRENT_DSL_VERSION = 2;
export const LEGACY_DSL_VERSION = 1;

const LINE = /^\/\/\s*dsl-version:\s*(\d{1,6})\s*$/;

// The version of a source: the comment lines before the header may carry it.
export const readDslVersion = (source) => {
  for (const raw of String(source).split(/\r?\n/)) {
    const text = raw.trim();
    if (text === '') continue;
    const match = LINE.exec(text);
    if (match) return Number(match[1]);
    if (!text.startsWith('//')) break;
  }
  return LEGACY_DSL_VERSION;
};

export const isSupportedVersion = (version) => version >= 1 && version <= CURRENT_DSL_VERSION;

// The source without its version line.
export const stripDslVersion = (source) => {
  const lines = String(source).split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const text = lines[i].trim();
    if (text !== '' && !text.startsWith('//')) break;
    if (LINE.test(text)) {
      lines.splice(i, 1);
      break;
    }
  }
  return lines.join('\n');
};

// MIGRATIONS[n] brings a source of version n to version n + 1 and never drops a line of the diagram.
// 1 -> 2: line ends become LF and a byte order mark goes; the version line is written by `migrateDsl`.
const MIGRATIONS = {
  1: (source) => source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'),
};

// Result: { source, from, to, changed, newer, warnings }. `warnings` are codes: 'newer' (the file is of a newer version, it is not changed),
// 'migrated' (an older file was brought to the current version).
export const migrateDsl = (input) => {
  const text = String(input);
  const from = readDslVersion(text);
  if (from > CURRENT_DSL_VERSION) return { source: text, from, to: from, changed: false, newer: true, warnings: ['newer'] };
  // Only a file that carries the line can be of the current version, so it is already in order.
  if (from === CURRENT_DSL_VERSION) return { source: text, from, to: from, changed: false, newer: false, warnings: [] };
  let body = stripDslVersion(text.replace(/^\uFEFF/, ''));
  for (let version = from; version < CURRENT_DSL_VERSION; version += 1) body = MIGRATIONS[version](body);
  const source = `// dsl-version: ${CURRENT_DSL_VERSION}\n${body}`;
  return { source, from, to: CURRENT_DSL_VERSION, changed: true, newer: false, warnings: ['migrated'] };
};

const WORDS = {
  newer: {
    en: 'The file is of a newer DSL version ({from}) than this editor supports ({to}): some lines may be read wrongly. It is not changed.',
    ru: 'Файл новее, чем поддерживает редактор: версия DSL {from}, поддерживается {to}. Часть строк может быть прочитана неверно, файл не изменён.',
  },
  migrated: {
    en: 'The file was of DSL version {from} and is brought to version {to}. Nothing is lost.',
    ru: 'Файл версии DSL {from} приведён к версии {to}. Ничего не потеряно.',
  },
};

export const dslVersionMessage = (code, lang, { from, to }) =>
  WORDS[code][lang === 'ru' ? 'ru' : 'en'].replace('{from}', String(from)).replace('{to}', String(to === from ? CURRENT_DSL_VERSION : to));
