# Background job queue (AR15)

The server keeps a simple job queue in PostgreSQL (table `jobs`). No Redis or other service is needed. It is meant for AI requests and heavy server-side exports (PDF, ZIP): the request returns at once, the work runs in the background and the client polls the status.

## API

All requests need `Authorization: Bearer <token>`.

| Request                                                                              | Answer                                                                                     |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| `POST /api/jobs` with `{ "kind": "...", "payload": {...}, "idempotencyKey": "..." }` | `202 { job }` (queued) or `200 { job }` (the key was used before, the old job is returned) |
| `GET /api/jobs/{id}`                                                                 | `200 { job }`; a job of another account gives `404`                                        |

`job`: `id`, `kind`, `status` (`queued`, `running`, `done`, `failed`), `attempts`, `maxAttempts`, `result` (JSON, when `done`), `error` (`handler_failed` or `timeout`), `createdAt`, `finishedAt`.

Errors: `400 unsupported_kind` (no handler for the kind), `400 validation_failed` (payload not an object, over 200 000 characters, bad key), `429 jobs_limit` (too many unfinished jobs of the account).

`idempotencyKey` (1 to 100 characters: letters, digits, `_ . : -`) protects from doubles on a repeated request: the pair account + key is unique, also under parallel requests.

## How the queue works

- **Taking a job.** One `UPDATE ... WHERE id = (SELECT ... FOR UPDATE SKIP LOCKED LIMIT 1)` statement: several workers or server copies never take the same job.
- **Parallelism.** At most `concurrency` jobs run at once in one process (default 2). Per account at most `perUserActive` unfinished jobs (default 5).
- **Timeout.** A handler gets `timeoutMs` (default 60 000 ms). A job whose worker died stays `running` until `lockedUntil` and is then taken again.
- **Retries.** A failed or timed-out job returns to `queued` with a delay `retryBaseMs * 2^(attempt-1)` (2 s, 4 s, ...). After `maxAttempts` (default 3) it becomes `failed`.
- **Late answers.** A handler that answers after its job was taken over does not overwrite the new state.
- **Cleanup.** `done` and `failed` jobs older than `jobsRetentionDays` (`server/limits.json`, default 7) are deleted by the regular cleanup (`server/src/retention.js`). `queued` and `running` jobs are never deleted. Clients must fetch the result before that.

## Connecting a handler

Kinds are not built in: `createApp({ jobHandlers: { 'export-pdf': async (payload, job) => result } })`. The result must be JSON. Without a handler the kind is refused with `unsupported_kind`. The worker starts in `server.js` (`jobs.start()`) and stops on SIGTERM. Options: `jobOptions: { concurrency, timeoutMs, maxAttempts, perUserActive, pollMs, retryBaseMs }`.

A handler must not put secrets into `result`, because the client reads it.

## Tests

`server/tests/jobs.test.js`: API and validation, idempotency (also in parallel), result, retries with delay, timeout, takeover of a dead worker, parallel claim by many workers (no job is taken twice), the parallelism limit, the worker loop, retention of finished jobs.
