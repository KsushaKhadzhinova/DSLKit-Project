// Smoke test of a published (or locally served) build: the main pages, their scripts and styles, every file of the offline list and the 404 page.
// Usage: node ci/smoke-site.mjs https://host/path/
const base = new URL(`${(process.argv[2] || '').replace(/\/+$/, '')}/`);
const PAGES = ['', 'app/editor.html', 'app/dashboard.html', 'app/login.html', 'app/register.html', 'pricing.html', 'en/index.html', 'en/app/editor.html'];
const RETRIES = Number(process.env.SMOKE_RETRIES || 5);
const WAIT_MS = Number(process.env.SMOKE_WAIT_MS || 10000);
const problems = [];

// A fresh deploy reaches the edge servers with a delay, so a wrong answer is asked again before it counts.
async function get(url, expected = 200) {
  let last;
  for (let attempt = 1; attempt <= RETRIES; attempt += 1) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
      const body = await res.text();
      if (res.status === expected) return { body, type: res.headers.get('content-type') || '' };
      last = `status ${res.status}`;
    } catch (error) {
      last = error.message;
    }
    if (attempt < RETRIES) await new Promise((resolve) => setTimeout(resolve, WAIT_MS));
  }
  problems.push(`${url}: ${last}, expected ${expected}`);
  return null;
}

const assets = new Set();
for (const path of PAGES) {
  const url = new URL(path, base);
  const page = await get(url);
  if (!page) continue;
  if (!page.type.includes('text/html') || !/<title>[^<]+<\/title>/.test(page.body)) problems.push(`${url}: not an HTML page with a title`);
  for (const m of page.body.matchAll(/<(?:script[^>]*\ssrc|link[^>]*rel="stylesheet"[^>]*\shref)="([^"]+)"/g)) {
    const asset = new URL(m[1], url);
    if (asset.origin === base.origin) assets.add(asset.href);
  }
}
if (!assets.size) problems.push('no scripts or styles found on the pages');

const worker = await get(new URL('sw.js', base));
const shell = worker?.body.match(/const SHELL = (\[[\s\S]*?\n?\]);/);
if (!shell) problems.push('sw.js has no list of offline files');
else for (const file of JSON.parse(shell[1])) assets.add(new URL(file, base).href);

const queue = [...assets];
await Promise.all(
  Array.from({ length: 8 }, async () => {
    while (queue.length) await get(queue.shift());
  }),
);
await get(new URL('manifest.webmanifest', base));
await get(new URL('no-such-page-for-the-smoke-test', base), 404);

console.log(`Checked ${PAGES.length} pages and ${assets.size} files of ${base.href}`);
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log('Site smoke test passed.');
