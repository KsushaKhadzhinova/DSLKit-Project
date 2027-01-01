# Load smoke (AR18)

Russian version: [`LOAD-SMOKE.md`](LOAD-SMOKE.md).

A short load test of the editor server: `server/scripts/load-smoke.js`. No new dependencies: Node `fetch` and the server's own modules.

## What it does

1. Creates a throw-away PostgreSQL database on the server given in `DATABASE_URL` (an admin connection string).
2. Starts the server in the same process on `127.0.0.1` and a free port. Only this local server is loaded, never `dslkit.app` or `api.dslkit.app`.
3. Starts 50 parallel clients for 30 seconds. Each registers and confirms an address, then repeats: sign in, create a diagram, read it, list diagrams.
4. Prints the count, p50 and p95 per step, drops the database.
5. Exits with code 1 if any response is 5xx, any request failed (network error or 4xx), or the overall p95 is over the limit.

Per-address rate limits are raised for the run: all clients share one address. They are covered by their own tests.

## Run

```powershell
$env:DATABASE_URL = 'postgres://postgres@localhost:5432/postgres'
node server/scripts/load-smoke.js
```

| Variable             | Default | Meaning                           |
| -------------------- | ------- | --------------------------------- |
| `LOAD_CLIENTS`       | 50      | parallel clients                  |
| `LOAD_SECONDS`       | 30      | duration                          |
| `LOAD_P95_MS`        | 1500    | p95 limit, ms                     |
| `LOAD_BCRYPT_ROUNDS` | 6       | password hash cost for the server |

## CI

The optional workflow `.github/workflows/load-smoke.yml` runs on demand (`workflow_dispatch`) with a PostgreSQL service and `continue-on-error`. It is not a required check.
