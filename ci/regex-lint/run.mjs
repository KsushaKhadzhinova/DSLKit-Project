// ReDoS ratchet: counts the super-linear regular expressions of every file and fails when a file has more than baseline.json allows.
// The old findings are debt, not an approval; lower the baseline when one is fixed.
// Usage (from the repository root): node ci/regex-lint/run.mjs [--update]
import { readFileSync, writeFileSync } from 'node:fs';
import { relative, sep } from 'node:path';
import { ESLint } from 'eslint';

const baselineFile = new URL('baseline.json', import.meta.url);
const eslint = new ESLint({ overrideConfigFile: 'ci/regex-lint/eslint.config.js', allowInlineConfig: false });
const results = await eslint.lintFiles(['site', 'server/src', 'server/migrations', 'cli', 'tools']);

const found = {};
for (const result of results) {
  const file = relative(process.cwd(), result.filePath).split(sep).join('/');
  if (result.fatalErrorCount) {
    console.error(`${file}: cannot be parsed: ${result.messages.find((m) => m.fatal).message}`);
    process.exit(2);
  }
  const hits = result.messages.filter((m) => m.ruleId?.startsWith('regexp/'));
  if (hits.length) found[file] = hits;
}

if (process.argv.includes('--update')) {
  const counts = Object.fromEntries(
    Object.keys(found)
      .sort()
      .map((file) => [file, found[file].length]),
  );
  writeFileSync(baselineFile, `${JSON.stringify(counts, null, 2)}\n`);
  console.log(`Baseline written for ${Object.keys(counts).length} files.`);
  process.exit(0);
}

const baseline = JSON.parse(readFileSync(baselineFile, 'utf8'));
let failed = false;
for (const [file, hits] of Object.entries(found)) {
  const allowed = baseline[file] ?? 0;
  if (hits.length <= allowed) continue;
  failed = true;
  console.error(`${file}: ${hits.length} slow regular expression findings, the baseline allows ${allowed}:`);
  for (const m of hits) console.error(`  line ${m.line}: ${m.ruleId}: ${m.message}`);
}
for (const [file, allowed] of Object.entries(baseline)) {
  const now = found[file]?.length ?? 0;
  if (now < allowed) console.log(`note: ${file} has ${now} findings, the baseline allows ${allowed}: lower it with --update.`);
}
if (failed) {
  console.error('Rewrite the new expression so that it cannot backtrack without limit, or run with --update and explain why the input is bounded.');
  process.exit(1);
}
console.log('No new slow regular expressions.');
