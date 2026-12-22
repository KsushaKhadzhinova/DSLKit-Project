// Opens one GitHub issue per failed test of the nightly device matrix (label device-matrix), without duplicates.
// Input: path to the Playwright JSON report. Needs GITHUB_TOKEN (issues: write) and GITHUB_REPOSITORY. Run by the workflow only.
import { readFileSync } from 'node:fs';

const [report] = process.argv.slice(2);
const { GITHUB_TOKEN, GITHUB_REPOSITORY, GITHUB_RUN_ID, GITHUB_SERVER_URL } = process.env;
if (!report || !GITHUB_TOKEN || !GITHUB_REPOSITORY) {
  console.log('usage: GITHUB_TOKEN=... GITHUB_REPOSITORY=owner/name node device-matrix-issues.mjs results.json');
  process.exit(2);
}
const api = (path, init = {}) =>
  fetch(`https://api.github.com/repos/${GITHUB_REPOSITORY}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${GITHUB_TOKEN}`, accept: 'application/vnd.github+json', 'content-type': 'application/json' },
  });

const failures = [];
const walk = (suite, titles = []) => {
  for (const s of suite.suites || []) walk(s, [...titles, s.title]);
  for (const spec of suite.specs || []) {
    for (const t of spec.tests || []) {
      if (t.status === 'unexpected')
        failures.push({
          project: t.projectName,
          title: [...titles, spec.title].filter(Boolean).join(' > '),
          error: (t.results.at(-1)?.error?.message || '').replace(/\u001b\[[0-9;]*m/g, '').slice(0, 800),
        });
    }
  }
};
for (const s of JSON.parse(readFileSync(report, 'utf8')).suites || []) walk(s);

await api('/labels', { method: 'POST', body: JSON.stringify({ name: 'device-matrix', color: '5319e7' }) });
const open = await (await api('/issues?labels=device-matrix&state=open&per_page=100')).json();
const known = new Set(open.map((i) => i.title));
const run = `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}`;
let made = 0;
for (const f of failures) {
  const title = `[device-matrix] ${f.project}: ${f.title}`.slice(0, 250);
  if (known.has(title)) continue;
  const body = `Browser or device project: \`${f.project}\`\n\nStep (test): ${f.title}\n\nError:\n\`\`\`\n${f.error}\n\`\`\`\n\nScreenshot and trace: artifact \`device-matrix-results\` of the run ${run}.\n\nOpened automatically by the nightly device matrix.`;
  const r = await api('/issues', { method: 'POST', body: JSON.stringify({ title, body, labels: ['device-matrix'] }) });
  if (r.ok) made += 1;
  known.add(title);
}
console.log(`failures: ${failures.length}, new issues: ${made}`);
