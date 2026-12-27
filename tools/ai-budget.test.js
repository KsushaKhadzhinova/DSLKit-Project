import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { createAiHandler } from './ai-api.js';
import { WORST_INPUT_TOKENS, budgetMessage, costMicro, createMemorySpend, monthEnd, monthOf, tokensOf, worstCase } from './ai-budget.js';

const KEY = 'test-key-not-real';
const GOOD = 'diagram dfd "Shop"\nentity buyer "Buyer"\nprocess p1 "Order"\nflow buyer -> p1 "order"\nflow p1 -> buyer "receipt"';
const PRICES = { input: 3, output: 15 };

const call = async (handler, url = '/api/ai/generate', body = { mode: 'idea', text: 'order' }) => {
  const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), {
    method: 'POST',
    url,
    headers: { host: '127.0.0.1:5173' },
    socket: { remoteAddress: '127.0.0.1', localPort: 5173 },
  });
  const out = { status: 0, text: '' };
  await handler(req, { writeHead: (status) => (out.status = status), end: (text) => (out.text = text) });
  return { ...out, json: () => JSON.parse(out.text) };
};
const make = (answer, extra = {}, env = {}) => {
  const warnings = [];
  const fetchImpl = async () => ({ ok: true, json: async () => answer });
  const handler = createAiHandler({
    env: { ANTHROPIC_API_KEY: KEY, ...env },
    fetchImpl,
    readReference: () => 'REF',
    warn: (line) => warnings.push(line),
    ...extra,
  });
  return { handler, warnings };
};
const answerOf = (usage) => ({ content: [{ type: 'text', text: GOOD }], ...(usage ? { usage } : {}) });

test('tokensOf reads the usage of every supported provider and nothing else', () => {
  assert.deepEqual(tokensOf({ usage: { input_tokens: 10, cache_creation_input_tokens: 5, cache_read_input_tokens: 1, output_tokens: 2 } }), {
    input: 16,
    output: 2,
  });
  assert.deepEqual(tokensOf({ usage: { prompt_tokens: 7, completion_tokens: 3 } }), { input: 7, output: 3 });
  assert.deepEqual(tokensOf({ usageMetadata: { promptTokenCount: 4, candidatesTokenCount: 6 } }), { input: 4, output: 6 });
  assert.deepEqual(tokensOf({ usage: { input_tokens: -3, output_tokens: 'x' } }), { input: 0, output: 0 });
  assert.equal(tokensOf({}), null);
  assert.equal(tokensOf(null), null);
});

test('the cost is counted in micro-USD and the month in UTC', () => {
  assert.equal(costMicro({ input: 1000, output: 500 }, PRICES), 10_500);
  assert.equal(worstCase({ maxTokens: 2048, prices: PRICES }), WORST_INPUT_TOKENS * 3 + 2048 * 15);
  assert.equal(monthOf(Date.UTC(2026, 11, 31, 23, 59)), '2026-12');
  assert.equal(monthEnd(Date.UTC(2026, 11, 31, 23, 59)), '2027-01-01T00:00:00.000Z');
  assert.match(budgetMessage, /budget.*Месячный бюджет/s);
});

test('the memory store reserves up to the limit and never goes below zero', async () => {
  const spend = createMemorySpend();
  assert.deepEqual(await spend.reserve('2026-12', 60, 100), { ok: true, spent: 60 });
  assert.deepEqual(await spend.reserve('2026-12', 60, 100), { ok: false, spent: 60 });
  assert.equal(await spend.adjust('2026-12', -20), 40);
  assert.equal(await spend.adjust('2026-12', -500), 0);
  assert.equal(await spend.adjust('2027-01', 0), 0);
});

test('a request that fits is answered, 80% of the month gives one warning, 100% refuses with both languages and the rest keeps working', async () => {
  let time = Date.UTC(2026, 11, 10);
  const spend = createMemorySpend();
  const { handler, warnings } = make(answerOf({ input_tokens: 40_000, output_tokens: 8000 }), { now: () => time, spend }, { AI_MONTHLY_BUDGET_USD: '0.3' });
  assert.equal((await call(handler)).status, 200);
  assert.equal(await spend.adjust('2026-12', 0), 240_000, 'the real cost replaced the reservation');
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /80%.*2026-12/);
  const refused = await call(handler);
  assert.equal(refused.status, 429);
  assert.equal(refused.json().error.code, 'budget-exhausted');
  assert.match(refused.json().error.message, /Месячный бюджет ИИ исчерпан/);
  assert.equal(refused.json().resetAt, '2027-01-01T00:00:00.000Z');
  assert.equal(await spend.adjust('2026-12', 0), 240_000, 'a refused request costs nothing');
  assert.equal((await call(handler, '/api/ai/chat', { message: 'check my diagram' })).json().error.code, 'budget-exhausted');
  assert.equal((await call(handler, '/api/ai/clarify', { step: 'questions', code: 'diagram bpmn "x"\ntask a "A"\ntask b "B"\nflow a -> b' })).status, 429);
  const status = await new Promise((resolve) => {
    const req = Object.assign(Readable.from([]), {
      method: 'GET',
      url: '/api/ai/status',
      headers: { host: '127.0.0.1:5173' },
      socket: { remoteAddress: '127.0.0.1', localPort: 5173 },
    });
    const out = { status: 0 };
    handler(req, { writeHead: (code) => (out.status = code), end: () => resolve(out) });
  });
  assert.equal(status.status, 200, 'the status endpoint is not an AI spend');
  time = Date.UTC(2027, 0, 2);
  assert.equal((await call(handler)).status, 200, 'a new month starts a new budget');
  assert.equal(warnings.length, 2, 'one warning per month');
});

test('an answer without tokens is counted at its worst case, and the warning comes once and only from 80%', async () => {
  const spend = createMemorySpend();
  const { handler, warnings } = make(answerOf(null), { spend }, { AI_MONTHLY_BUDGET_USD: '1' });
  assert.equal((await call(handler)).status, 200);
  assert.equal(await spend.adjust(monthOf(Date.now()), 0), worstCase({ maxTokens: 2048, prices: PRICES }));
  assert.equal(warnings.length, 0, 'under 80%');
});

test('a failing store keeps the request answered, and a refusal of the day or of the account gives the reservation back', async () => {
  const broken = { reserve: async () => ({ ok: true, spent: 0 }), adjust: async () => Promise.reject(new Error('db down')) };
  assert.equal((await call(make(answerOf(null), { spend: broken }).handler)).status, 200);

  const spend = createMemorySpend();
  const day = make(answerOf({ input_tokens: 1000, output_tokens: 500 }), { spend }, { AI_DAILY_LIMIT: '1' }).handler;
  assert.equal((await call(day)).status, 200);
  assert.equal((await call(day)).json().error.code, 'daily-limit');
  assert.equal(await spend.adjust(monthOf(Date.now()), 0), 10_500, 'only the answered request is paid');

  const second = createMemorySpend();
  const usage = { take: async (user, limit) => ({ ok: false, limit, resetAt: '2027-01-01T00:00:00.000Z' }), refund: async () => {} };
  const req = Object.assign(Readable.from([Buffer.from(JSON.stringify({ mode: 'idea', text: 'order' }))]), {
    method: 'POST',
    url: '/api/ai/generate',
    headers: { host: 'app.example.com' },
    socket: { remoteAddress: '10.0.0.1', localPort: 5173 },
  });
  const out = { status: 0, text: '' };
  const named = createAiHandler({
    env: { ANTHROPIC_API_KEY: KEY, AI_ALLOWED_HOSTS: 'app.example.com' },
    fetchImpl: async () => ({ ok: true, json: async () => answerOf(null) }),
    authorize: async () => 'u1',
    usage,
    spend: second,
    warn: () => {},
  });
  await named(req, { writeHead: (status) => (out.status = status), end: (value) => (out.text = value) });
  assert.equal(JSON.parse(out.text).error.code, 'user-daily-limit');
  assert.equal(await second.adjust(monthOf(Date.now()), 0), 0, 'the reservation is given back');
});
