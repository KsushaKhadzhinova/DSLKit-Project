import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { buildSite, stampWorker } from './build-site.js';

test('the build replaces the entry files by single bundles and keeps every other file', async () => {
  const root = mkdtempSync(join(tmpdir(), 'build-'));
  const from = join(root, 'site');
  const to = join(root, 'dist');
  mkdirSync(join(from, 'js'), { recursive: true });
  mkdirSync(join(from, 'css'));
  mkdirSync(join(from, 'errors'));
  writeFileSync(join(from, 'errors', '404.html'), '<p>missing</p>');
  writeFileSync(join(from, 'index.html'), '<p>home</p>');
  writeFileSync(join(from, 'js', 'one.js'), "export const one = () => 'first module';\n");
  writeFileSync(join(from, 'js', 'script.js'), "import { one } from './one.js';\nconsole.log(one());\n");
  writeFileSync(join(from, 'css', 'a.css'), 'a {\n  color: #111;\n  color: color-mix(in srgb, red 50%, blue);\n}\n');
  writeFileSync(join(from, 'css', 'style.css'), "@import './a.css';\nb { background: url('../logo.svg'); }\n");
  const sizes = await buildSite({ from, to });
  assert.ok(sizes.script > 0 && sizes.style > 0);
  const script = readFileSync(join(to, 'js', 'script.js'), 'utf8');
  assert.ok(script.includes('first module'));
  assert.equal(script.includes('import'), false);
  const style = readFileSync(join(to, 'css', 'style.css'), 'utf8');
  assert.match(style, /color:#111/);
  assert.match(style, /color-mix/);
  assert.match(style, /logo\.svg/);
  assert.equal(readFileSync(join(to, 'index.html'), 'utf8'), '<p>home</p>');
  assert.equal(existsSync(join(to, 'js', 'one.js')), true);
  assert.equal(readFileSync(join(to, '404.html'), 'utf8'), '<p>missing</p>');
  const again = await buildSite({ from, to });
  assert.deepEqual(again, sizes);
});

test('the build writes the files it produced and a content version into the worker, and the version changes with a file', async () => {
  const root = mkdtempSync(join(tmpdir(), 'build-sw-'));
  const from = join(root, 'site');
  mkdirSync(join(from, 'js'), { recursive: true });
  mkdirSync(join(from, 'css'));
  mkdirSync(join(from, 'design'));
  mkdirSync(join(from, 'js', 'parts'));
  writeFileSync(join(from, 'js', 'parts', 'module.js'), 'export const m = 1;\n');
  writeFileSync(join(from, 'index.html'), '<p>home</p>');
  writeFileSync(join(from, 'notes.md'), 'not for the shell');
  writeFileSync(join(from, 'design', 'big.html'), '<p>gallery</p>');
  writeFileSync(join(from, 'js', 'script.js'), 'console.log(1);\n');
  writeFileSync(join(from, 'js', 'early.js'), 'console.log(2);\n');
  writeFileSync(join(from, 'css', 'style.css'), 'b { color: red; }\n');
  writeFileSync(join(from, 'sw.js'), "const VERSION = 'old';\nconst SHELL = [\n  './',\n  'index.html',\n];\nconsole.log('rest');\n");
  await buildSite({ from, to: join(root, 'dist') });
  const first = readFileSync(join(root, 'dist', 'sw.js'), 'utf8');
  assert.match(first, /const VERSION = 'dslkit-[0-9a-f]{10}';/);
  const shell = JSON.parse(/const SHELL = (\[[\s\S]*?\]);/.exec(first)[1]);
  assert.deepEqual(shell, ['./', 'css/style.css', 'index.html', 'js/early.js', 'js/script.js']);
  assert.ok(first.includes("console.log('rest');"));
  assert.deepEqual(stampWorker(join(root, 'dist')).files, 4);
  assert.equal(readFileSync(join(root, 'dist', 'sw.js'), 'utf8'), first, 'the same files give the same version');
  writeFileSync(join(from, 'js', 'early.js'), 'console.log(3);\n');
  await buildSite({ from, to: join(root, 'dist') });
  assert.notEqual(readFileSync(join(root, 'dist', 'sw.js'), 'utf8'), first);
});

test('a worker that cannot be read for another reason than being absent is an error', () => {
  const root = mkdtempSync(join(tmpdir(), 'build-sw-dir-'));
  mkdirSync(join(root, 'sw.js'));
  assert.throws(() => stampWorker(root), { code: 'EISDIR' });
});

test('a module loaded with import() becomes a chunk that the worker keeps for offline work, and script.js stays without its text', async () => {
  const root = mkdtempSync(join(tmpdir(), 'build-chunk-'));
  const from = join(root, 'site');
  mkdirSync(join(from, 'js', 'docs'), { recursive: true });
  mkdirSync(join(from, 'css'));
  writeFileSync(join(from, 'js', 'docs', 'big.js'), "export const TEXT = 'a long documentation text that must not be in the entry';\n");
  writeFileSync(join(from, 'js', 'script.js'), "export const load = () => import('./docs/big.js');\n");
  writeFileSync(join(from, 'css', 'style.css'), 'b { color: red; }\n');
  writeFileSync(join(from, 'sw.js'), "const VERSION = 'old';\nconst SHELL = [\n  './',\n];\n");
  await buildSite({ from, to: join(root, 'dist') });
  assert.ok(!readFileSync(join(root, 'dist', 'js', 'script.js'), 'utf8').includes('a long documentation text'));
  const shell = JSON.parse(/const SHELL = (\[[\s\S]*?\]);/.exec(readFileSync(join(root, 'dist', 'sw.js'), 'utf8'))[1]);
  assert.ok(shell.some((path) => /^js\/chunks\/big-[A-Z0-9]+\.js$/.test(path)));
});
