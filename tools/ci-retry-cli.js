// Reruns the failed jobs of a finished CI run once when every failure is a known flake (see ci-retry.js).
// Usage: node tools/ci-retry-cli.js <run id> [--dry]   (needs the gh CLI and GH_TOKEN with actions: write, GH_REPO or a repository folder)
import { spawnSync } from 'node:child_process';
import { decide } from './ci-retry.js';

const gh = (args) => {
  const r = spawnSync('gh', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`gh ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
};

const [runId, flag] = process.argv.slice(2);
if (!/^[0-9]+$/.test(runId || '')) throw new Error('Usage: node tools/ci-retry-cli.js <run id> [--dry]');
const repo = process.env.GITHUB_REPOSITORY || gh(['repo', 'view', '--json', 'nameWithOwner', '-q', '.nameWithOwner']).trim();

const run = JSON.parse(gh(['api', `repos/${repo}/actions/runs/${runId}`]));
if (run.conclusion !== 'failure' || run.run_attempt !== 1) {
  console.log(`Run ${runId}: conclusion ${run.conclusion}, attempt ${run.run_attempt}; nothing to rerun (only the first attempt is retried).`);
  process.exit(0);
}
const { jobs } = JSON.parse(gh(['api', `repos/${repo}/actions/runs/${runId}/attempts/1/jobs?per_page=100`]));
const failed = jobs
  .filter((job) => job.conclusion === 'failure')
  .map((job) => ({
    name: job.name,
    failedSteps: job.steps.filter((step) => step.conclusion === 'failure').map((step) => step.name),
    // The log is data for a fixed list of patterns only; it is never run or printed.
    log: gh(['api', `repos/${repo}/actions/jobs/${job.id}/logs`, '--allow-escape-sequences']).replace(/\u001b\[[0-9;]*m/g, ''),
  }));
const { retry, verdicts } = decide(failed);
console.log(JSON.stringify({ runId, retry, verdicts }, null, 2));
if (retry && flag !== '--dry') gh(['run', 'rerun', runId, '--failed', '--repo', repo]);
