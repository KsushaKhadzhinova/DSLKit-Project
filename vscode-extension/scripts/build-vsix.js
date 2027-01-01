'use strict';
// Builds dslkit-vscode-<version>.vsix next to this folder's `dist`. Nothing is published.
const { mkdirSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { join, resolve } = require('node:path');
const { copyCore } = require('../src/bundle.js');
const { vsix } = require('../src/vsix.js');

const root = resolve(__dirname, '..');
const repo = resolve(root, '..');
const core = join(root, 'core');
rmSync(core, { recursive: true, force: true });
const copied = copyCore(join(repo, 'cli', 'src', 'main.js'), repo, core);
// The core is ESM: mark the copied tree so Node reads it so.
writeFileSync(join(core, 'package.json'), '{"type":"module"}\n');
try {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const names = ['package.json', 'README.md', 'src/extension.js', 'src/logic.js', 'src/core.js', ...copied.map((name) => `core/${name}`), 'core/package.json'];
  const files = names.map((name) => ({ name, data: readFileSync(join(root, name)) }));
  mkdirSync(join(root, 'dist'), { recursive: true });
  const out = join(root, 'dist', `dslkit-vscode-${pkg.version}.vsix`);
  writeFileSync(out, vsix(pkg, files));
  process.stdout.write(`${out} (${files.length} files)\n`);
} finally {
  rmSync(core, { recursive: true, force: true });
}
