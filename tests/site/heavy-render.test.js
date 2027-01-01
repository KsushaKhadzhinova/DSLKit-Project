import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HEAVY_CHARS, createInputBuilder, isHeavy, renderHeavy } from '../../site/js/utils/heavy-render.js';

const SRC = 'diagram dfd "T"\nentity A\nprocess p "P"\nflow A -> p "x"';

class Fake {
  static mode = 'ok';
  constructor(url, options) {
    Fake.args = [url, options];
    if (Fake.mode === 'throw') throw new Error('no worker');
    this.terminated = false;
  }
  postMessage(message) {
    Fake.last = this;
    if (Fake.mode === 'ok') queueMicrotask(() => this.onmessage({ data: { id: message.id, svg: '<svg>w</svg>' } }));
    if (Fake.mode === 'stale') queueMicrotask(() => this.onmessage({ data: { id: -1, svg: 'x' } }));
    if (Fake.mode === 'error') queueMicrotask(() => this.onerror());
  }
  terminate() {
    this.terminated = true;
  }
}

test('isHeavy compares the length with the limit', () => {
  assert.equal(isHeavy('a'.repeat(HEAVY_CHARS - 1)), false);
  assert.equal(isHeavy('a'.repeat(HEAVY_CHARS)), true);
});

test('without Worker the main thread draws', async () => {
  assert.equal(await renderHeavy(SRC, () => 'main', { WorkerClass: undefined }), 'main');
  assert.equal(await renderHeavy(SRC, () => 'main'), 'main');
});

test('the worker result is used and the worker is stopped', async () => {
  Fake.mode = 'ok';
  assert.equal(await renderHeavy(SRC, () => 'main', { WorkerClass: Fake, url: 'u' }), '<svg>w</svg>');
  assert.equal(Fake.last.terminated, true);
  assert.deepEqual(Fake.args, ['u', { type: 'module' }]);
});

test('a failing, refusing or mismatched worker falls back to the main thread', async () => {
  for (const mode of ['error', 'throw', 'stale']) {
    Fake.mode = mode;
    assert.equal(await renderHeavy(SRC, () => 'main', { WorkerClass: Fake, url: 'u' }), 'main', mode);
  }
});

test('the worker module answers a message and registers itself only inside a worker', async () => {
  const { renderMessage } = await import('../../site/js/workers/render-worker.js');
  const ok = renderMessage({ id: 3, source: SRC });
  assert.equal(ok.id, 3);
  assert.match(ok.svg, /<svg/);
  const boom = (value) =>
    new Proxy(
      {},
      {
        get: () => {
          throw value;
        },
      },
    );
  assert.equal(renderMessage({ id: 4, source: boom(new Error('bad')) }).error, 'bad');
  assert.equal(renderMessage({ id: 4, source: boom('plain') }).error, 'plain');
  const { attach } = await import('../../site/js/workers/render-worker.js');
  const outside = {};
  attach(outside);
  assert.equal(outside.onmessage, undefined);
  const posted = [];
  const inside = { WorkerGlobalScope: class {}, postMessage: (message) => posted.push(message) };
  attach(inside);
  inside.onmessage({ data: { id: 5, source: SRC } });
  assert.equal(posted[0].id, 5);
});

test('the input builder builds small sources at once and lets a newer run win over a heavy one', async () => {
  const engine = { build: (model, text) => `${model}:${text}` };
  const calls = [];
  const build = createInputBuilder(async (text, fallback) => {
    calls.push(text.length);
    await Promise.resolve();
    return fallback();
  });
  assert.equal(build(engine, 'm', 'small'), 'm:small');
  assert.equal(build({ type: 'kroki', build: () => 'k' }, 'm', 'a'.repeat(HEAVY_CHARS)), 'k');
  assert.deepEqual(calls, []);
  const big = 'b'.repeat(HEAVY_CHARS);
  const [older, newer] = await Promise.all([build(engine, 'm', big), build(engine, 'm', big)]);
  assert.equal(older, undefined);
  assert.equal(newer, `m:${big}`);
  assert.equal(typeof createInputBuilder(), 'function');
});
