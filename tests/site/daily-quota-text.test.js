import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { DAILY_LIMIT } from '../../site/js/storage/projects.js';

const read = (file) => readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
const limits = JSON.parse(read('server/limits.json'));

test('the client limit equals the server limit of the free plan', () => {
  assert.equal(DAILY_LIMIT, limits.projectsPerDay);
});

const PAGES = [
  'site/index.html',
  'site/en/index.html',
  'site/pricing.html',
  'site/en/pricing.html',
  'site/compare.html',
  'site/en/compare.html',
  'site/llms-full.txt',
  'site/js/docs/content.ru.js',
  'site/js/docs/content.en.js',
  'site/js/board/texts.js',
  'site/js/components/dashboard.js',
  'site/js/components/editor-projects.js',
  'server/README.md',
  'server/README.en.md',
  'docs/billing.md',
];
const QUOTA =
  /(?:до|up to|limit:|лимит беты:|beta limit:|из|of)\s+(\d+)\s+(?:new diagrams|новых диаграмм|диаграмм|diagrams)|(\d+)\s+(?:new diagrams|новых диаграмм)\s+(?:a|per|в)\s/gi;

test('the free quota named in texts is the server limit, the Pro numbers are left alone', () => {
  for (const file of PAGES) {
    const text = read(file);
    for (const match of text.matchAll(QUOTA)) {
      const number = Number(match[1] ?? match[2]);
      if (number === limits.proProjectsPerDay) continue;
      assert.equal(number, limits.projectsPerDay, `${file}: "${match[0]}"`);
    }
  }
});

test('every quota bar of the application pages shows the server limit', () => {
  for (const file of ['dashboard', 'decision', 'editor', 'expert', 'settings', 'welcome']) {
    for (const base of ['site/app', 'site/en/app']) {
      const html = read(`${base}/${file}.html`);
      for (const match of html.matchAll(/<progress[^>]*max="(\d+)"/g)) {
        assert.equal(Number(match[1]), limits.projectsPerDay, `${base}/${file}.html`);
      }
    }
  }
});
