import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (name) => readFileSync(new URL(`../../docs/${name}`, import.meta.url), 'utf8');
const SECTIONS = {
  'DEPLOY-SERVER.md': [
    '## Резервная копия Neon',
    '## Восстановление',
    '## Восстановление на стенд',
    '## Откат релиза Render',
    '## Проверка после восстановления',
    '## Ежемесячная проверка восстановления',
  ],
  'DEPLOY-SERVER.en.md': [
    '## Neon backup',
    '## Restore',
    '## Restore to a staging database',
    '## Render release rollback',
    '## Post-restore check',
    '## Monthly restore check',
  ],
};

for (const [file, headings] of Object.entries(SECTIONS)) {
  test(`${file} has backup, restore, rollback and restore-check sections`, () => {
    const text = read(file);
    for (const heading of headings) assert.ok(text.split('\n').includes(heading), heading);
    assert.ok(text.includes('/api/health') && text.includes('/api/ready'));
    assert.doesNotMatch(text, /postgres(ql)?:\/\/\S+:\S+@/);
  });
}
