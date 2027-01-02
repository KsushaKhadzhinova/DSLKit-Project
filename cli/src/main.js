import { readFileSync, writeFileSync } from 'node:fs';
import { drawioFile } from '../../site/js/utils/exporters.js';
import { NOTATIONS, formatProblem, generate, parseDiagram, pickFormat, renderNotation } from '../../site/js/notations/index.js';
import { parseArgs } from './args.js';
import { isSupportedVersion, readDslVersion } from '../../site/js/utils/dsl-version.js';
import { rasterize } from './png.js';
import { text } from './texts.js';

const VERSION = '0.1.0';
const FORMATS = ['svg', 'mermaid', 'plantuml', 'drawio', 'png'];

const defaults = {
  read: (path) => readFileSync(path, 'utf8'),
  write: (path, data) => writeFileSync(path, data),
  out: (line) => process.stdout.write(`${line}\n`),
  err: (line) => process.stderr.write(`${line}\n`),
  png: rasterize,
};

export const sizeOf = (svg) => {
  const [, width = '800', height = '600'] = /^<svg[^>]*?\swidth="([\d.]+)"[^>]*?\sheight="([\d.]+)"/.exec(svg) ?? [];
  return { width: Number(width), height: Number(height) };
};

// The model with its diagnostics for a source, or a failure (exit code and message).
const load = (file, options, io) => {
  if (file === '') return { fail: 'missingFile' };
  let source;
  try {
    source = io.read(file);
  } catch {
    return { fail: 'unreadable', name: file };
  }
  const version = readDslVersion(source);
  if (!isSupportedVersion(version)) return { fail: 'badVersion', name: String(version) };
  const model = parseDiagram(source, options.standard ? 'standard' : 'study');
  return { source, version, model };
};

const diagnostics = (file, model, lang) =>
  model.problems.map((item) => ({ file, line: item.line, severity: item.severity, code: item.code, message: formatProblem(item, lang) }));

const count = (list, severity) => list.filter((item) => item.severity === severity).length;

const check = (file, options, io) => {
  const loaded = load(file, options, io);
  if (loaded.fail) return fail(loaded, options, io);
  const list = diagnostics(file, loaded.model, options.lang);
  const errors = count(list, 'error');
  if (options.json) io.out(JSON.stringify({ file, dslVersion: loaded.version, notation: loaded.model.notation, problems: list }, null, 2));
  else {
    list.forEach((item) => io.out(`${item.file}:${item.line}: ${item.severity}: ${item.message} [${item.code}]`));
    io.out(
      errors === 0 && list.length === 0
        ? text('ok', options.lang, { name: file, version: loaded.version })
        : text('summary', options.lang, { errors, warnings: count(list, 'warning') }),
    );
  }
  return errors > 0 ? 1 : 0;
};

const fail = (loaded, options, io) => {
  io.err(text(loaded.fail, options.lang, { name: loaded.name, format: loaded.format }));
  return 2;
};

const render = async (file, options, io) => {
  if (options.format === '') return fail({ fail: 'noFormat' }, options, io);
  if (!FORMATS.includes(options.format)) return fail({ fail: 'badFormat', name: options.format }, options, io);
  if (options.format === 'png' && options.out === '') return fail({ fail: 'pngNeedsOut' }, options, io);
  const loaded = load(file, options, io);
  if (loaded.fail) return fail(loaded, options, io);
  const { model } = loaded;
  const list = diagnostics(file, model, options.lang);
  if (model.empty || count(list, 'error') > 0) {
    list.forEach((item) => io.err(`${item.file}:${item.line}: ${item.severity}: ${item.message} [${item.code}]`));
    io.err(text('notRendered', options.lang));
    return 1;
  }
  let data;
  if (options.format === 'png') {
    try {
      data = await io.png(renderNotation(model), options.font);
    } catch (error) {
      return fail({ fail: error.key ?? 'pngFailed', name: error.message }, options, io);
    }
  } else if (options.format === 'svg' || options.format === 'drawio') {
    const svg = renderNotation(model);
    data = options.format === 'svg' ? svg : drawioFile({ title: model.title, svgText: svg, source: loaded.source, ...sizeOf(svg) });
  } else {
    if (pickFormat(model, options.format) !== options.format)
      return fail({ fail: 'formatUnsupported', name: model.notation, format: options.format }, options, io);
    data = generate(model, options.format);
  }
  if (options.out === '') {
    io.out(data);
    return 0;
  }
  try {
    io.write(options.out, data);
  } catch {
    return fail({ fail: 'unwritable', name: options.out }, options, io);
  }
  return 0;
};

const notations = (options, io) => {
  Object.entries(NOTATIONS).forEach(([key, item]) => io.out(`${key}\t${item.name[options.lang]}\t${Object.keys(item.generators).join(',')}`));
  return 0;
};

// Runs the command; returns the exit code. `io` is replaceable for tests.
export const main = async (argv, io = defaults) => {
  const parsed = parseArgs(argv);
  if (parsed.error) {
    io.err(text(parsed.error.key, 'en', { name: parsed.error.name }));
    return 2;
  }
  const { command, file, options } = parsed;
  if (options.version) {
    io.out(VERSION);
    return 0;
  }
  if (options.help || command === '') {
    io.out(text('usage', options.lang));
    return options.help ? 0 : 2;
  }
  if (command === 'check') return check(file, options, io);
  if (command === 'render') return await render(file, options, io);
  if (command === 'notations') return notations(options, io);
  io.err(text('unknownCommand', options.lang, { name: command }));
  return 2;
};
