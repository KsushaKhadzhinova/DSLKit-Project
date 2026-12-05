// Copies the DSL parser and the browser drawing engine of the main editor (site/js) into src/vendor/site.
// The copy is committed so that the Docker build needs only this folder. Run: npm run sync:site. Do not edit the copy.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const client = join(dirname(fileURLToPath(import.meta.url)), '..');
export const source = join(client, '../../../site/js');
export const target = join(client, 'src/vendor/site');
const ENTRIES = ['engines/local-engine.js', 'notations/index.js', 'utils/dataParser.js'];

export const siteModules = () => {
  const seen = new Set();
  const visit = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const match of readFileSync(join(source, file), 'utf8').matchAll(/(?:from|import\()\s*['"](\.[^'"]+)/g)) {
      visit(posix.join(posix.dirname(file), match[1]));
    }
  };
  ENTRIES.forEach(visit);
  return [...seen].sort();
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const file of siteModules()) {
    mkdirSync(dirname(join(target, file)), { recursive: true });
    writeFileSync(join(target, file), readFileSync(join(source, file)));
  }
  console.log(`copied ${siteModules().length} modules`);
}
