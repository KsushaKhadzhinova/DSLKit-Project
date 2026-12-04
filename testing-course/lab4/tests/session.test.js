import { it } from 'node:test';
import assert from 'node:assert/strict';
import { inBrowser } from '../support/session.js';

// No real browser here: a stand-in driver shows when a test is started again.
const run = async (errors) => {
  let calls = 0;
  const create = async () => ({ quit: async () => {}, takeScreenshot: async () => '' });
  const body = async () => {
    const error = errors[calls++];
    if (error) throw error;
  };
  const result = await inBrowser({ name: 'stub', diagnostic: () => {} }, body, { create, env: {} }).catch((error) => error);
  return { calls, result };
};

const crash = Object.assign(new Error('Unable to receive message from renderer'), { name: 'NoSuchSessionError' });

it('повтор: после сбоя браузера тест запускается заново', async () => {
  assert.deepEqual(await run([crash]), { calls: 2, result: undefined });
});

it('повтор: не больше трёх попыток', async () => {
  assert.deepEqual(await run([crash, crash, crash]), { calls: 3, result: crash });
});

it('повтор: проваленная проверка не повторяется', async () => {
  const failed = new assert.AssertionError({ message: 'wrong' });
  const { calls, result } = await run([failed]);
  assert.equal(calls, 1);
  assert.equal(result, failed);
});
