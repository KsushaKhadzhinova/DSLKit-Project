// Load smoke test of the editor server: a few seconds of parallel requests against a throw-away server on 127.0.0.1.
// It catches crashes, 5xx answers and large slowdowns; it is not a capacity measurement. Needs `npm ci` in server/.
// Usage: node ci/load-smoke.mjs   (LOAD_SECONDS, LOAD_CLIENTS and LOAD_P95_MS change the size)
import { createRequire } from 'node:module';

const { startServer, validProject } = createRequire(import.meta.url)('../server/tests/helpers.js');
const SECONDS = Number(process.env.LOAD_SECONDS || 5);
const CLIENTS = Number(process.env.LOAD_CLIENTS || 10);
const P95_MS = Number(process.env.LOAD_P95_MS || 5000);

const server = await startServer();
const problems = [];

async function load(name, request) {
  const times = [];
  const bad = new Map();
  const end = performance.now() + SECONDS * 1000;
  await Promise.all(
    Array.from({ length: CLIENTS }, async (_, client) => {
      while (performance.now() < end) {
        const start = performance.now();
        const status = await request(client).then(
          (res) => res.status,
          (error) => error.message,
        );
        times.push(performance.now() - start);
        if (typeof status !== 'number' || status >= 300) bad.set(status, (bad.get(status) || 0) + 1);
      }
    }),
  );
  times.sort((a, b) => a - b);
  const p95 = Math.round(times[Math.floor(times.length * 0.95)]);
  console.log(`${name}: ${times.length} requests, ${Math.round(times.length / SECONDS)}/s, p95 ${p95} ms`);
  if (bad.size) problems.push(`${name}: failed answers ${JSON.stringify([...bad])}`);
  if (p95 > P95_MS) problems.push(`${name}: p95 ${p95} ms is over ${P95_MS} ms`);
}

try {
  const user = await server.signup();
  const { token } = user;
  const ids = [];
  for (let i = 0; i < CLIENTS; i += 1) {
    const res = await server.api('POST', '/api/projects', { token, body: validProject({ title: `Load ${i}` }) });
    if (res.status !== 201) throw new Error(`project was not created: ${res.status} ${res.text}`);
    ids.push(res.body.project.id);
  }
  await load('read one project', (c) => server.api('GET', `/api/projects/${ids[c]}`, { token }));
  await load('list projects', () => server.api('GET', '/api/projects', { token }));
  await load('save a project', (c) => server.api('PATCH', `/api/projects/${ids[c]}`, { token, body: { source: `a -> b${Math.random()}` } }));
  await load('health', () => server.api('GET', '/api/health'));
  // Reported, not gated: every request writes a log row, so a burst can delay the next normal request.
  const start = performance.now();
  const after = await server.api('GET', '/api/projects', { token });
  console.log(`list right after the burst: ${after.status}, ${Math.round(performance.now() - start)} ms`);
  if (after.status !== 200) problems.push(`list after the burst answered ${after.status}`);
} finally {
  await server.close();
}

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log('Load smoke test passed.');
