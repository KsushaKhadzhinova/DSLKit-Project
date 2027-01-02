const FLAGS = new Set(['--standard', '--json', '--help', '--version']);
const VALUES = new Map([
  ['--format', 'format'],
  ['-f', 'format'],
  ['--out', 'out'],
  ['-o', 'out'],
  ['--lang', 'lang'],
  ['--font', 'font'],
]);

// argv (without node and the script) -> { command, file, options } or { error: { key, name } }.
export const parseArgs = (argv) => {
  const options = { standard: false, json: false, help: false, version: false, format: '', out: '', lang: 'en', font: [] };
  const positional = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (FLAGS.has(arg)) options[arg.slice(2)] = true;
    else if (VALUES.has(arg)) {
      const value = argv[i + 1];
      if (value === undefined) return { error: { key: 'missingValue', name: arg } };
      if (arg === '--font') options.font.push(value);
      else options[VALUES.get(arg)] = value;
      i += 1;
    } else if (arg.startsWith('-')) return { error: { key: 'unknownOption', name: arg } };
    else positional.push(arg);
  }
  options.lang = options.lang === 'ru' ? 'ru' : 'en';
  return { command: positional[0] ?? '', file: positional[1] ?? '', options };
};
