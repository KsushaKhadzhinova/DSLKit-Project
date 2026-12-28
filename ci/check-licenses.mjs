// License compatibility check of installed dependencies.
// Usage: node ci/check-licenses.mjs [dir=.] [--allow-copyleft] [--report]
// The root (MIT) must not depend on GPL/AGPL/SSPL; server/ (AGPL-3.0) may use
// anything GPL-3.0-compatible. Exit code 1 on a violation or unknown license.
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const dir = args.find((a) => !a.startsWith('--')) ?? '.';
const allowCopyleft = args.includes('--allow-copyleft');
const report = args.includes('--report');

const PERMISSIVE =
  /^(MIT|MIT-0|ISC|BSD-[23]-Clause|0BSD|Apache-2\.0|BlueOak-1\.0\.0|CC0-1\.0|CC-BY-[34]\.0|Unlicense|Python-2\.0|WTFPL|Zlib|MPL-2\.0|Artistic-2\.0)$/;
// Dev-only tools that are not shipped or linked into the product.
const DEV_ONLY_EXCEPTIONS = new Set(['@cspell/dict-ru_ru']);
const COPYLEFT = /^(LGPL|GPL|AGPL)/;

function normalize(raw) {
  if (!raw) return [];
  const text = typeof raw === 'string' ? raw : (raw.type ?? '');
  return text
    .replace(/[()]/g, '')
    .split(/\s+(?:OR|AND)\s+|\s*\/\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);
}

function listPackages(nm) {
  const out = [];
  if (!existsSync(nm)) return out;
  for (const name of readdirSync(nm)) {
    if (name.startsWith('.')) continue;
    const base = join(nm, name);
    const names = name.startsWith('@') ? readdirSync(base).map((n) => join(base, n)) : [base];
    for (const p of names) {
      const pj = join(p, 'package.json');
      if (existsSync(pj)) out.push(JSON.parse(readFileSync(pj, 'utf8')));
      out.push(...listPackages(join(p, 'node_modules')));
    }
  }
  return out;
}

const counts = new Map();
const bad = [];
for (const pkg of listPackages(join(dir, 'node_modules'))) {
  const ids = normalize(pkg.license ?? pkg.licenses?.[0]);
  const label = ids.join(' | ') || 'UNKNOWN';
  counts.set(label, (counts.get(label) ?? 0) + 1);
  const ok = DEV_ONLY_EXCEPTIONS.has(pkg.name) || ids.some((id) => PERMISSIVE.test(id)) || (allowCopyleft && ids.some((id) => COPYLEFT.test(id)));
  if (!ok) bad.push(`${pkg.name}@${pkg.version}: ${label}`);
}

if (report) {
  for (const [k, v] of [...counts].sort((a, b) => b[1] - a[1])) console.log(`${v}\t${k}`);
}
if (bad.length) {
  console.error(`License check failed in ${dir}:\n${[...new Set(bad)].join('\n')}`);
  process.exit(1);
}
console.log(`License check passed in ${dir}: ${[...counts.values()].reduce((a, b) => a + b, 0)} packages.`);
