import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { stampWorker } from './build-site.js';

test('a page in a folder is saved under the address it is opened by, and the install screenshots are not saved', () => {
  const to = mkdtempSync(join(tmpdir(), 'offline-'));
  mkdirSync(join(to, 'templates', 'erd'), { recursive: true });
  mkdirSync(join(to, 'images', 'screenshots'), { recursive: true });
  writeFileSync(join(to, 'templates', 'erd', 'index.html'), '<p>erd</p>');
  writeFileSync(join(to, 'images', 'screenshots', 'wide.png'), 'png');
  writeFileSync(join(to, 'sw.js'), "const VERSION = 'v';\nconst SHELL = [\n  './',\n];\n");
  stampWorker(to);
  const worker = readFileSync(join(to, 'sw.js'), 'utf8');
  assert.ok(worker.includes('"templates/erd/"'));
  assert.equal(worker.includes('screenshots'), false);
});

test('both manifests show screenshots of the stated size, and Render sends them with their type', () => {
  const render = readFileSync('render.yaml', 'utf8');
  for (const path of ['manifest.webmanifest', 'en/manifest.webmanifest']) {
    const { screenshots } = JSON.parse(readFileSync(`site/${path}`, 'utf8'));
    assert.deepEqual(
      screenshots.map((shot) => shot.form_factor),
      ['wide', 'narrow'],
    );
    screenshots.forEach((shot) => {
      const png = readFileSync(new URL(shot.src, new URL(`../site/${path}`, import.meta.url)));
      assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, shot.sizes);
    });
    const rule = [`path: /${path}`, 'name: Content-Type', 'value: application/manifest+json'].join(' ');
    assert.ok(render.replace(/\s+/g, ' ').includes(rule), path);
  }
});
