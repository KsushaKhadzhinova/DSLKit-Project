import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { createAiHandler } from './ai-api.js';
import {
  TRANSLATE_LIMITS,
  acceptTranslation,
  checkTranslate,
  labelsOf,
  skeletonOf,
  translateMessages,
  translateResult,
  translateSystem,
} from './ai-translate.js';

// The provider is a stub: nothing here calls a model or reads a key.
const KEY = 'test-key-not-real';
const NL = String.fromCharCode(10);
const src = (...lines) => lines.join(NL);
const RU = src('diagram bpmn "Заказ"', 'start s "Начало"', 'task a "Проверить"', 'end e "Конец"', 'flow s -> a', 'flow a -> e');
const EN = src('diagram bpmn "Order"', 'start s "Start"', 'task a "Check"', 'end e "End"', 'flow s -> a', 'flow a -> e');
const BAD_KEYWORD = EN.replace('task a', 'activity a');
const BAD_ARROW = EN.replace('flow a -> e', 'flow a -> s');
const BAD_REF = EN.replace('flow a -> e', 'flow a -> ghost');
const PLAIN = src('diagram dfd "T"', 'process p1', 'process p2', 'flow p1 -> p2');

const run = async (handler, { method = 'POST', body } = {}) => {
  const raw = body === undefined ? '' : typeof body === 'string' ? body : JSON.stringify(body);
  const req = Object.assign(Readable.from(raw === '' ? [] : [Buffer.from(raw)]), {
    method,
    url: '/api/ai/translate',
    headers: { host: '127.0.0.1:5173' },
    socket: { remoteAddress: '127.0.0.1', localPort: 5173 },
  });
  const out = { status: 0, text: '' };
  await handler(req, { writeHead: (status) => (out.status = status), end: (text) => (out.text = text) });
  return { status: out.status, json: () => JSON.parse(out.text) };
};
const make = (answer, env = { ANTHROPIC_API_KEY: KEY }) => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push(JSON.parse(options.body));
    if (answer instanceof Error) throw answer;
    return { ok: true, json: async () => ({ content: [{ type: 'text', text: answer }] }) };
  };
  return { calls, handler: createAiHandler({ env, fetchImpl, readReference: () => 'REF' }) };
};
const said = (source) => JSON.stringify({ source });

test('checkTranslate names the first fault of a bad body', () => {
  assert.equal(checkTranslate({ code: RU, to: 'en' }), null);
  const code = (body) => checkTranslate(body)?.code;
  assert.equal(code(null), 'body');
  assert.equal(code([]), 'body');
  assert.equal(code({ code: RU }), 'to');
  assert.equal(code({ code: RU, to: 'de' }), 'to');
  assert.equal(code({ to: 'en' }), 'code');
  assert.equal(code({ code: ' ', to: 'en' }), 'code');
  assert.equal(code({ code: 'x'.repeat(TRANSLATE_LIMITS.code + 1), to: 'en' }), 'too-large');
});

test('the labels are the quoted parts and the skeleton is the text without them', () => {
  assert.deepEqual(labelsOf(RU).slice(0, 2), ['"Заказ"', '"Начало"']);
  assert.deepEqual(labelsOf(PLAIN), ['"T"']);
  assert.deepEqual(labelsOf('no quotes'), []);
  assert.equal(skeletonOf(RU), skeletonOf(EN));
});

test('the prompt names the target language and carries the code as data', () => {
  assert.match(translateSystem({ code: RU, to: 'en' }), /into English/);
  assert.match(translateSystem({ code: EN, to: 'ru' }), /into Russian/);
  assert.match(translateSystem({ code: RU, to: 'en' }), /Current notation: bpmn/);
  assert.match(translateMessages(RU)[0].content, /<diagram>/);
});

test('acceptTranslation keeps a text that changed only the labels and lists the pairs', () => {
  const found = acceptTranslation({ source: EN }, RU);
  assert.equal(found.source, EN);
  assert.deepEqual(found.changes[0], { from: 'Заказ', to: 'Order' });
  assert.equal(found.changes.length, 4);
  assert.equal(found.errors, 0);
  const same = src('diagram bpmn "T"', 'start s "S"', 'task a "Keep"', 'end e "E"', 'flow s -> a', 'flow a -> e');
  const part = acceptTranslation({ source: same.replace('"T"', '"Title"') }, same);
  assert.deepEqual(part.changes, [{ from: 'T', to: 'Title' }]);
  const long = acceptTranslation({ source: same.replace('"T"', `"${'y'.repeat(400)}"`) }, same);
  assert.equal(long.changes[0].to.length, TRANSLATE_LIMITS.label);
});

test('acceptTranslation drops a text that touches the keywords, the arrows, the references or nothing', () => {
  assert.equal(acceptTranslation({ source: BAD_KEYWORD }, RU), null);
  assert.equal(acceptTranslation({ source: BAD_ARROW }, RU), null);
  assert.equal(acceptTranslation({ source: BAD_REF }, RU), null);
  assert.equal(acceptTranslation({ source: RU }, RU), null);
  assert.equal(acceptTranslation({ source: '' }, RU), null);
  assert.equal(acceptTranslation(undefined, RU), null);
  assert.equal(acceptTranslation({ source: EN.replace('bpmn', 'dfd') }, RU), null);
  assert.equal(acceptTranslation({ source: `${EN}${NL}${'// x'.repeat(TRANSLATE_LIMITS.code)}` }, RU), null);
  const errors = src('diagram bpmn "T"', 'start s "S"', 'task a "A"', 'end e "E"', 'flow s -> a', 'flow a -> ghost');
  assert.equal(acceptTranslation({ source: errors.replace('"A"', '"B"') }, errors).errors > 0, true);
});

test('translateResult reads JSON and marks a rejected answer', () => {
  assert.equal(translateResult(said(EN), { code: RU }).translation.source, EN);
  assert.deepEqual(translateResult('not json', { code: RU }), { translation: null, reason: 'rejected' });
  assert.equal(translateResult(`${'```'}json${NL}${said(EN)}${NL}${'```'}`, { code: RU }).reason, null);
  assert.equal(translateResult(said(EN.replace('"Check"', '"Current notation: bpmn"')), { code: RU }), null);
});

test('the endpoint returns the translation and nothing else of the answer', async () => {
  const { handler, calls } = make(said(EN));
  const result = await run(handler, { body: { code: RU, to: 'en' } });
  assert.equal(result.status, 200);
  assert.equal(result.json().translation.source, EN);
  assert.equal(calls.length, 1);
  assert.equal(JSON.stringify(calls[0]).includes(KEY), false);
  const bad = await run(make(said(BAD_KEYWORD)).handler, { body: { code: RU, to: 'en' } });
  assert.deepEqual([bad.status, bad.json().translation, bad.json().reason], [200, null, 'rejected']);
});

test('a text without labels costs no tokens', async () => {
  const { handler, calls } = make(said(EN));
  const data = (await run(handler, { body: { code: 'diagram dfd', to: 'en' } })).json();
  assert.deepEqual([data.translation, data.reason], [null, 'no-labels']);
  assert.equal(calls.length, 0);
});

test('the endpoint refuses bad requests, a missing key, a failing provider and a leaking answer', async () => {
  const { handler } = make(said(EN));
  assert.equal((await run(handler, { method: 'GET' })).status, 405);
  assert.equal((await run(handler, { body: '{' })).status, 400);
  assert.equal((await run(handler, { body: {} })).status, 400);
  assert.equal((await run(handler, { body: { code: 'x'.repeat(TRANSLATE_LIMITS.code + 1), to: 'en' } })).status, 413);
  assert.equal((await run(handler, { body: ' '.repeat(TRANSLATE_LIMITS.body + 1) })).status, 413);
  assert.equal((await run(make(said(EN), { ANTHROPIC_API_KEY: '' }).handler, { body: { code: RU, to: 'en' } })).status, 503);
  assert.equal((await run(make(new Error('down')).handler, { body: { code: RU, to: 'en' } })).status, 502);
  const leak = said(EN.replace('"Check"', '"Current notation: bpmn"'));
  assert.equal((await run(make(leak).handler, { body: { code: RU, to: 'en' } })).status, 502);
});

test('the limits apply: the daily limit and the rate of requests', async () => {
  const limited = make(said(EN), { ANTHROPIC_API_KEY: KEY, AI_DAILY_LIMIT: '1' }).handler;
  assert.equal((await run(limited, { body: { code: RU, to: 'en' } })).status, 200);
  assert.equal((await run(limited, { body: { code: RU, to: 'en' } })).json().error.code, 'daily-limit');
  const rate = make(said(EN)).handler;
  let last;
  for (let i = 0; i < 40 && (last === undefined || last.status === 200); i += 1) last = await run(rate, { body: { code: RU, to: 'en' } });
  assert.equal(last.json().error.code, 'rate-limit');
});
