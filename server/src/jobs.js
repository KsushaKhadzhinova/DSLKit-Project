'use strict';
const { UniqueConstraintError } = require('sequelize');
const { badRequest, tooMany } = require('./errors');

const DEFAULTS = { concurrency: 2, timeoutMs: 60_000, maxAttempts: 3, perUserActive: 5, pollMs: 1000, retryBaseMs: 2000 };
const KEY = /^[\w.:-]{1,100}$/;
const KIND = /^[a-z][a-z0-9-]{0,39}$/;

// A job queue in PostgreSQL: a worker takes a row with FOR UPDATE SKIP LOCKED, so no two workers take the same job.
// handlers: { kind: async (payload, job) => result }; result must be JSON.
function createJobQueue({ db, now = Date.now, handlers = {}, logger = console, ...options }) {
  const cfg = { ...DEFAULTS, ...options };
  const { Job, sequelize } = db;
  let active = 0;
  let timer = null;
  const running = new Set();

  const view = (job) => ({
    id: job.id,
    kind: job.kind,
    status: job.status,
    attempts: job.attempts,
    maxAttempts: job.maxAttempts,
    result: job.result,
    error: job.error,
    createdAt: job.createdAt,
    finishedAt: job.finishedAt,
  });

  async function enqueue({ userId, kind, payload, idempotencyKey }) {
    if (typeof kind !== 'string' || !KIND.test(kind) || !handlers[kind]) throw badRequest('unsupported_kind', 'Unsupported job kind');
    if (payload === null || typeof payload !== 'object' || Array.isArray(payload) || JSON.stringify(payload).length > 200_000) {
      throw badRequest('validation_failed', 'Invalid payload');
    }
    if (idempotencyKey !== undefined && (typeof idempotencyKey !== 'string' || !KEY.test(idempotencyKey))) {
      throw badRequest('validation_failed', 'Invalid idempotency key');
    }
    if (idempotencyKey) {
      const same = await Job.findOne({ where: { userId, idempotencyKey } });
      if (same) return { job: view(same), created: false };
    }
    const open = await Job.count({ where: { userId, status: ['queued', 'running'] } });
    if (open >= cfg.perUserActive) throw tooMany('jobs_limit', 'Too many unfinished jobs', 5);
    const at = new Date(now());
    try {
      const job = await Job.create({
        userId,
        kind,
        payload,
        idempotencyKey: idempotencyKey ?? null,
        status: 'queued',
        maxAttempts: cfg.maxAttempts,
        runAfter: at,
      });
      return { job: view(job), created: true };
    } catch (err) {
      if (!(err instanceof UniqueConstraintError)) throw err;
      // A parallel request with the same key won the race: answer with its job.
      return { job: view(await Job.findOne({ where: { userId, idempotencyKey } })), created: false };
    }
  }

  const find = async (userId, id) => {
    const job = await Job.findOne({ where: { id, userId } });
    return job ? view(job) : null;
  };

  // Jobs whose time ran out on their last allowed attempt are failed; the others are taken again below.
  async function failExpired() {
    await sequelize.query(
      `UPDATE jobs SET status = 'failed', error = 'timeout', "finishedAt" = :at, "updatedAt" = :at
       WHERE status = 'running' AND "lockedUntil" < :at AND attempts >= "maxAttempts"`,
      { replacements: { at: new Date(now()) } },
    );
  }

  // One atomic statement: picks the oldest ready job nobody else has locked and marks it running.
  async function claim() {
    await failExpired();
    const at = new Date(now());
    const [rows] = await sequelize.query(
      `UPDATE jobs SET status = 'running', attempts = attempts + 1, "lockedUntil" = :until, "updatedAt" = :at
       WHERE id = (
         SELECT id FROM jobs
         WHERE (status = 'queued' AND "runAfter" <= :at) OR (status = 'running' AND "lockedUntil" < :at)
         ORDER BY "runAfter", "createdAt" FOR UPDATE SKIP LOCKED LIMIT 1)
       RETURNING id, kind, payload, attempts, "maxAttempts"`,
      { replacements: { at, until: new Date(at.getTime() + cfg.timeoutMs) } },
    );
    return rows[0] ?? null;
  }

  function withTimeout(promise) {
    let t;
    const limit = new Promise((_, reject) => {
      t = setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'timeout' })), cfg.timeoutMs);
    });
    return Promise.race([promise, limit]).finally(() => clearTimeout(t));
  }

  // The update names the attempt, so a job already taken over after a timeout is not overwritten by a late answer.
  async function settle(job, values) {
    await Job.update({ ...values, lockedUntil: null }, { where: { id: job.id, status: 'running', attempts: job.attempts } });
  }

  async function execute(job) {
    try {
      const result = await withTimeout(Promise.resolve().then(() => handlers[job.kind](job.payload, job)));
      await settle(job, { status: 'done', result: result ?? null, error: null, finishedAt: new Date(now()) });
    } catch (err) {
      const code = err?.code === 'timeout' ? 'timeout' : 'handler_failed';
      if (code !== 'timeout') logger.error?.(`job ${job.id} (${job.kind}) failed: ${err?.message}`);
      if (job.attempts >= job.maxAttempts) {
        await settle(job, { status: 'failed', error: code, finishedAt: new Date(now()) });
      } else {
        const delay = cfg.retryBaseMs * 2 ** (job.attempts - 1);
        await settle(job, { status: 'queued', error: code, runAfter: new Date(now() + delay) });
      }
    }
  }

  // Takes ready jobs until the limit of parallel jobs is reached; resolves when they are all started.
  async function pump() {
    const started = [];
    while (active < cfg.concurrency) {
      active += 1;
      let job;
      try {
        job = await claim();
      } catch (err) {
        active -= 1;
        logger.error?.(`job queue: ${err.message}`);
        break;
      }
      if (!job) {
        active -= 1;
        break;
      }
      const run = execute(job)
        .catch((err) => logger.error?.(`job queue: ${err.message}`))
        .finally(() => {
          active -= 1;
          running.delete(run);
        });
      running.add(run);
      started.push(run);
    }
    return started;
  }

  const idle = () => Promise.all([...running]);

  function start() {
    if (timer) return;
    timer = setInterval(() => void pump(), cfg.pollMs);
    timer.unref();
  }

  async function stop() {
    clearInterval(timer);
    timer = null;
    await idle();
  }

  return { enqueue, find, claim, pump, idle, start, stop, config: cfg };
}

module.exports = { createJobQueue };
