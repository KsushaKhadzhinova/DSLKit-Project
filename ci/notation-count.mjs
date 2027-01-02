// The number of notations lives in one place: the NOTATIONS registry (site/js/notations/index.js).
// Every text that states the number is listed in PLACES below. Usage:
//   node ci/notation-count.mjs           checks all places, exits 1 with a hint when one is stale
//   node ci/notation-count.mjs --write   rewrites the stale numbers in place
// To add a new place, add a line to PLACES: the file and a pattern with ONE capture group around the number.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export const PLACES = [
  ['site/index.html', /Все (\d+) нотаций/],
  ['site/en/index.html', /All (\d+) notations/],
  ['site/compare.html', /DSLKit (\d+) нотаций/],
  ['site/en/compare.html', /DSLKit has (\d+) notations/],
  ['site/js/docs/content.ru.js', /^(\d+) нотаций:/m],
  ['site/js/docs/content.en.js', /^(\d+) notations:/m],
  ['site/llms.txt', /with (\d+) notations/],
  ['site/llms-full.txt', /^(\d+) notations:/m],
  ['AGENT-START-HERE.md', /\((\d+) нотации,/],
];

export async function registryCount() {
  const { NOTATIONS } = await import(pathToFileURL(resolve(root, 'site/js/notations/index.js')).href);
  return Object.keys(NOTATIONS).length;
}

// Returns the list of stale places; with `write` fixes them on disk.
export function syncPlaces(count, { write = false, base = root, places = PLACES } = {}) {
  const stale = [];
  for (const [file, pattern] of places) {
    const path = resolve(base, file);
    const text = readFileSync(path, 'utf8');
    const match = pattern.exec(text);
    if (!match) {
      stale.push({ file, found: null });
      continue;
    }
    if (Number(match[1]) === count) continue;
    stale.push({ file, found: Number(match[1]) });
    if (write) {
      const start = match.index + match[0].indexOf(match[1]);
      writeFileSync(path, text.slice(0, start) + count + text.slice(start + match[1].length));
    }
  }
  return stale;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const count = await registryCount();
  const write = process.argv.includes('--write');
  const stale = syncPlaces(count, { write });
  stale.forEach(({ file, found }) =>
    console.error(
      found === null
        ? `${file}: the notation count was not found, update the pattern in ci/notation-count.mjs`
        : `${file}: says ${found}, the registry has ${count}`,
    ),
  );
  if (stale.length && !write) {
    console.error(`Update here: run "node ci/notation-count.mjs --write" to set ${count} in all places.`);
    process.exit(1);
  }
  console.log(write && stale.length ? `Updated ${stale.length} place(s) to ${count}.` : `Notation count ${count}: all ${PLACES.length} places agree.`);
}
