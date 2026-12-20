// Known flaky steps of the CI workflow and the decision to rerun them once.
// A failed run is rerun only when EVERY failed job matches an entry of FLAKES (job name, failed step and a line of its log).
// A coverage threshold, a lint or format error, a failing assertion of the code or an unknown failure never match, so a real red stays red.
// The list and the evidence are in docs/CI-FLAKY-RETRY.md.

export const FLAKES = [
  {
    id: 'lab-04-window-not-defined',
    job: /^Work folder lab-04-react-state$/,
    step: /^Test the folder$/,
    log: /ReferenceError: window is not defined/,
  },
  {
    id: 'timing-lock-and-equal-time',
    job: /^(Work folder lab-03-auth|Course app server)$/,
    step: /^(Test the folder|Run npm test)$/,
    log: /✖ (a wrong password for a known and for an unknown email take about the same time|a successful login resets the failed attempts and a lock ends after its time)/,
  },
  {
    id: 'lab-06-server-never-listening',
    job: /^Work folder lab-06-mongodb$/,
    step: /^Test the folder$/,
    log: /Error: server never started listening/,
  },
  {
    id: 'runner-or-network',
    job: /.*/,
    step: /^(Set up job|Initialize containers|Run actions\/checkout@.*|Run actions\/setup-node@.*|Install the folder|Install the server|Run npm ci)$/,
    log: /(ECONNRESET|ETIMEDOUT|EAI_AGAIN|socket hang up|TLS handshake timeout|503 Service Unavailable|toomanyrequests|Unable to find image)/,
  },
];

/** The flake that explains one failed job, or undefined. job = { name, failedSteps: string[], log: string }. */
export function matchFlake(job) {
  return FLAKES.find((flake) => flake.job.test(job.name) && job.failedSteps.some((step) => flake.step.test(step)) && flake.log.test(job.log));
}

/** retry is true only when there is a failed job and every failed job is a known flake. */
export function decide(jobs) {
  const verdicts = jobs.map((job) => ({ job: job.name, flake: matchFlake(job)?.id }));
  const retry = verdicts.length > 0 && verdicts.every((verdict) => verdict.flake !== undefined);
  return { retry, verdicts };
}
