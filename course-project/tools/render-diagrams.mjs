// Renders diagrams/*.mmd to PNG (the DOCX converter takes PNG only) with the Kroki service the editor already uses.
// The letter yo is replaced, as in the whole note:   node course-project/tools/render-diagrams.mjs
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('../diagrams/', import.meta.url));
const base = process.env.KROKI_URL ?? 'https://kroki.io';

for (const name of readdirSync(dir).filter((f) => f.endsWith('.mmd'))) {
  const source = readFileSync(join(dir, name), 'utf8').replace(/ё/g, 'е').replace(/Ё/g, 'Е');
  const res = await fetch(`${base}/mermaid/png`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: source });
  if (!res.ok) throw new Error(`${name}: ${res.status} ${await res.text()}`);
  writeFileSync(join(dir, name.replace(/mmd$/, 'png')), Buffer.from(await res.arrayBuffer()));
  console.log(name);
}
