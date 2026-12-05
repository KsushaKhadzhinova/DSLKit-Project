import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { siteModules, source, target } from '../scripts/sync-site.mjs';

const text = (file) => readFileSync(file, 'utf8').replaceAll('\r\n', '\n');

it('the copy of the editor modules matches site/js (otherwise run npm run sync:site)', () => {
  for (const file of siteModules()) expect(text(join(target, file)), file).toBe(text(join(source, file)));
});
