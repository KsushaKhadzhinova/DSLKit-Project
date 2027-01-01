'use strict';
const { mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { dirname, join, relative, resolve } = require('node:path');

const IMPORT = /(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g;

// Every file the entry reaches through relative imports (the entry included), absolute paths.
const trace = (entry, read = (path) => readFileSync(path, 'utf8')) => {
  const seen = new Set();
  const visit = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const match of read(file).matchAll(IMPORT)) visit(resolve(dirname(file), match[1]));
  };
  visit(resolve(entry));
  return [...seen];
};

// Copies the traced files into `target`, keeping their layout relative to `base`.
const copyCore = (entry, base, target, io = { read: (path) => readFileSync(path), write: writeFileSync, mkdir: mkdirSync }) => {
  const files = trace(entry, (path) => io.read(path).toString());
  for (const file of files) {
    const to = join(target, relative(base, file));
    io.mkdir(dirname(to), { recursive: true });
    io.write(to, io.read(file));
  }
  return files.map((file) => relative(base, file).split('\\').join('/'));
};

module.exports = { trace, copyCore };
