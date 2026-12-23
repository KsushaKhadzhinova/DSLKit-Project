import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSbom, componentsOf, main } from './sbom.js';

const lock = (packages) => ({ packages });
const root = lock({
  '': { name: 'x' },
  'node_modules/a': { version: '1.0.0', license: 'MIT' },
  'node_modules/@s/b': { version: '2.0.0', dev: true },
  'node_modules/c/node_modules/d': { version: '3.0.0', name: 'real-d' },
  'node_modules/link': {},
});

test('components come from a lock file, with scope, purl and license', () => {
  const list = componentsOf(root, 'site');
  assert.deepEqual(
    list.map((c) => [c.name, c.scope, c.purl]),
    [
      ['a', 'required', 'pkg:npm/a@1.0.0'],
      ['@s/b', 'optional', 'pkg:npm/%40s/b@2.0.0'],
      ['real-d', 'required', 'pkg:npm/real-d@3.0.0'],
    ],
  );
  assert.deepEqual(list[0].licenses, [{ license: { name: 'MIT' } }]);
  assert.equal(list[1].licenses, undefined);
  assert.deepEqual(componentsOf({}, 'site'), []);
});

test('the two locks are merged once per package and marked with where they are used', () => {
  const server = lock({ 'node_modules/a': { version: '1.0.0' }, 'node_modules/z': { version: '9.0.0' } });
  const bom = buildSbom(
    [
      ['site', root],
      ['server', server],
    ],
    () => new Date(0),
  );
  assert.equal(bom.bomFormat, 'CycloneDX');
  assert.equal(bom.metadata.timestamp, '1970-01-01T00:00:00.000Z');
  assert.equal(bom.components.length, 4);
  assert.deepEqual(
    bom.components.find((c) => c.name === 'a').properties.map((p) => p.value),
    ['site', 'server'],
  );
});

test('main reads both locks and writes sbom.cdx.json', () => {
  const written = [];
  const count = main(
    () => root,
    (path, text) => written.push([path, text]),
  );
  assert.equal(count, 3);
  assert.equal(written[0][0], 'sbom.cdx.json');
  assert.equal(JSON.parse(written[0][1]).specVersion, '1.5');
});

test('main reads the real lock files by default', () => {
  let text = '';
  const count = main(undefined, (_path, body) => (text = body));
  assert.equal(JSON.parse(text).components.length, count);
  assert.ok(count > 100);
});
