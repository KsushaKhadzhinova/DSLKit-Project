'use strict';
const { existsSync } = require('node:fs');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');

// The core is the bundled copy (made by scripts/build.js) or, in the repository, the CLI itself.
const mainPath = (root = join(__dirname, '..')) => {
  const bundled = join(root, 'core', 'cli', 'src', 'main.js');
  return existsSync(bundled) ? bundled : join(root, '..', 'cli', 'src', 'main.js');
};

const loadMain = async (path = mainPath()) => (await import(pathToFileURL(path).href)).main;

module.exports = { mainPath, loadMain };
