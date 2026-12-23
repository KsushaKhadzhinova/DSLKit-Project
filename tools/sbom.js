// A combined software bill of materials (CycloneDX 1.5) from the two lock files: the site (root) and the server. Run: npm run sbom.
// The result, sbom.cdx.json, is generated and stays out of git.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const purl = (name, version) => `pkg:npm/${name.replace(/^@/, '%40')}@${version}`;

export const componentsOf = (lock, scope) => {
  const found = [];
  for (const [path, info] of Object.entries(lock.packages ?? {})) {
    if (path === '' || !info.version) continue;
    const name = info.name ?? path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length);
    found.push({
      type: 'library',
      name,
      version: info.version,
      scope: info.dev ? 'optional' : 'required',
      purl: purl(name, info.version),
      properties: [{ name: 'dslkit:lock', value: scope }],
      ...(info.license ? { licenses: [{ license: { name: String(info.license) } }] } : {}),
    });
  }
  return found;
};

export const buildSbom = (locks, now = () => new Date()) => {
  const seen = new Map();
  for (const [scope, lock] of locks) {
    for (const component of componentsOf(lock, scope)) {
      const key = component.purl;
      if (!seen.has(key)) seen.set(key, component);
      else seen.get(key).properties.push(...component.properties);
    }
  }
  const components = [...seen.values()].sort((a, b) => a.purl.localeCompare(b.purl));
  return {
    bomFormat: 'CycloneDX',
    specVersion: '1.5',
    version: 1,
    metadata: { timestamp: now().toISOString(), component: { type: 'application', name: 'dslkit' } },
    components,
  };
};

export const main = (read = (path) => JSON.parse(readFileSync(path, 'utf8')), write = writeFileSync) => {
  const bom = buildSbom([
    ['site', read('package-lock.json')],
    ['server', read('server/package-lock.json')],
  ]);
  write('sbom.cdx.json', `${JSON.stringify(bom, null, 2)}\n`);
  return bom.components.length;
};

/* node:coverage disable */
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`sbom.cdx.json: ${main()} components`);
/* node:coverage enable */
