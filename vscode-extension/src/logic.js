'use strict';
// Pure helpers: they run the DSLKit CLI core on a text and shape the result for the editor.

const run = async (main, args, text) => {
  const out = [];
  const err = [];
  const io = { read: () => text, write: () => undefined, out: (line) => out.push(line), err: (line) => err.push(line) };
  const code = await main(args, io);
  return { code, out: out.join('\n'), err: err.join('\n') };
};

const flags = (options) => ['--lang', options.lang === 'ru' ? 'ru' : 'en', ...(options.standard ? ['--standard'] : [])];

// Problems of the rule registry for a text: [{ line (0-based), severity, code, message }].
const check = async (main, text, options = {}) => {
  const result = await run(main, ['check', 'doc.dsl', '--json', ...flags(options)], text);
  if (result.code === 2) return { problems: [], failure: result.err };
  const report = JSON.parse(result.out);
  return { problems: report.problems.map((item) => ({ ...item, line: Math.max(0, item.line - 1) })), notation: report.notation };
};

// The SVG of a text, or the reason it cannot be drawn.
const render = async (main, text, options = {}) => {
  const result = await run(main, ['render', 'doc.dsl', '--format', 'svg', ...flags(options)], text);
  return result.code === 0 ? { svg: result.out } : { error: result.err };
};

const escape = (value) => String(value).replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);

// The page of the preview. The SVG goes into an image, so its markup cannot run scripts.
const previewHtml = (result) => {
  const body = result.svg
    ? `<img alt="diagram" src="data:image/svg+xml;base64,${Buffer.from(result.svg).toString('base64')}">`
    : `<pre>${escape(result.error)}</pre>`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><style>body{background:#fff;margin:8px}img{max-width:100%}pre{color:#b00020;white-space:pre-wrap}</style></head><body>${body}</body></html>`;
};

module.exports = { check, render, previewHtml, escape };
