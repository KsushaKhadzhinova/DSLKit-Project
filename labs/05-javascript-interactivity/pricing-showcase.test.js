import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const load = (page) => new JSDOM(readFileSync(`site/${page}`, 'utf8')).window.document;
const limits = JSON.parse(readFileSync('server/limits.json', 'utf8'));
const text = (node) => node.textContent.replace(/\s+/g, ' ').trim();

// The storefront shows only what exists in the code: Free and Pro (soon), with the numbers of server/limits.json.
test('pricing pages and the home page show only Free and Pro (soon), no Team, Enterprise, student plan, other currencies or tax', () => {
  for (const page of ['pricing.html', 'en/pricing.html', 'index.html', 'en/index.html']) {
    const root = load(page);
    const cards = [...root.querySelectorAll(page.includes('pricing') ? '.plan' : '#pricing .plan')];
    assert.deepEqual(
      cards.map((card) => text(card.querySelector('.plan__title'))),
      ['Free', page.startsWith('en/') ? 'Pro soon' : 'Pro скоро'],
      page,
    );
    const html = readFileSync(`site/${page}`, 'utf8');
    for (const gone of ['Team', 'data-currency', 'checkout', 'BYN', 'EUR', 'data-price', 'student', '36 USD', '48 USD']) {
      assert.ok(!html.includes(gone), `${page}: ${gone}`);
    }
  }
});

test('the numbers on the plan cards equal the limits of the server', () => {
  const need = {
    pricing: [limits.projectsPerDay, limits.projectsPerUser, limits.storageBytesPerUser / 1e6, limits.aiPerDayFree, limits.aiPerMinuteFree],
    pro: [limits.proProjectsPerDay, limits.proProjectsPerUser, limits.proStorageBytesPerUser / 1e6, limits.aiPerDayPro, limits.aiPerMinutePro],
  };
  for (const page of ['pricing.html', 'en/pricing.html', 'index.html', 'en/index.html']) {
    const root = load(page);
    const [free, pro] = [...root.querySelectorAll(page.includes('pricing') ? '.plan' : '#pricing .plan')];
    const numbers = (card) => [...text(card.querySelector('.plan__list')).matchAll(/\d+/g)].map(Number);
    for (const [card, expected] of [
      [free, need.pricing],
      [pro, need.pro],
    ]) {
      const found = numbers(card);
      for (const value of expected) assert.ok(found.includes(value), `${page}: ${value} in ${found}`);
    }
  }
});
