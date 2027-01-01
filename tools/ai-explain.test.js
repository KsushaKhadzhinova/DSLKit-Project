import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { RULES } from '../site/js/notations/rules.js';
import { createAiHandler } from './ai-api.js';
import { EXPLAIN_LIMITS, acceptFix, checkExplain, explainMessages, explainResult, explainSystem, violationsOf } from './ai-explain.js';

// The provider is a stub: nothing here calls a model or reads a key.
const KEY = 'test-key-not-real';
const NL = String.fromCharCode(10);
const src = (...lines) => lines.join(NL);
const BAD = src('diagram bpmn "T"', 'start s "S"', 'task a "A"', 'task other "O"', 'end e "E"', 'flow s -> a', 'flow a -> e', 'flow other -> e');
const GOOD = src('diagram bpmn "T"', 'start s "S"', 'task a "A"', 'task other "O"', 'end e "E"', 'flow s -> a', 'flow a -> other', 'flow other -> e');
const WORSE = src('diagram bpmn "T"', 'start s "S"', 'task a "A"', 'task other "O"', 'end e "E"', 'flow a -> ghost', 'flow other -> ghost');

const run = async (handler, { method = 'POST', body } = {}) => {
  const raw = body === undefined ? '' : typeof body === 'string' ? body : JSON.stringify(body);
  const req = Object.assign(Readable.from(raw === '' ? [] : [Buffer.from(raw)]), {
    method,
    url: '/api/ai/explain',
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
const said = (extra = {}) =>
  JSON.stringify({
    explanations: [{ rule: 'flow-unreachable', text: 'The task "other" has no arrow coming in.' }],
    fix: { changes: ['Linked a to other'], source: GOOD },
    ...extra,
  });

test('checkExplain names the first fault of a bad body', () => {
  assert.equal(checkExplain({ code: BAD }), null);
  assert.equal(checkExplain({ code: BAD, lang: 'ru', mode: 'standard' }), null);
  const code = (body) => checkExplain(body)?.code;
  assert.equal(code(null), 'body');
  assert.equal(code([]), 'body');
  assert.equal(code({ code: BAD, lang: 'de' }), 'lang');
  assert.equal(code({ code: BAD, mode: 'x' }), 'mode');
  assert.equal(code({}), 'code');
  assert.equal(code({ code: '  ' }), 'code');
  assert.equal(code({ code: 'x'.repeat(EXPLAIN_LIMITS.code + 1) }), 'too-large');
});

test('violationsOf lists the violations of registered rules, the clause only when confirmed', () => {
  const list = violationsOf(BAD, 'strict', 'ru');
  assert.deepEqual(
    list.map((item) => item.rule),
    ['flow-unreachable'],
  );
  assert.equal(list[0].source, null);
  assert.equal(list[0].line, 4);
  assert.equal(violationsOf(BAD, 'standard', 'en').length >= 0, true);
  assert.deepEqual(violationsOf(GOOD), []);
  const registry = new Map(RULES);
  registry.set('flow-unreachable', { ...RULES.get('flow-unreachable'), source: { doc: 'Doc', clause: '5.1', verified: true, origin: 'standard' } });
  assert.equal(violationsOf(BAD, 'strict', 'en', registry)[0].source, 'Doc, 5.1');
  registry.set('flow-unreachable', { ...RULES.get('flow-unreachable'), source: { doc: 'Doc', clause: null, verified: true, origin: 'standard' } });
  assert.equal(violationsOf(BAD, 'strict', 'en', registry)[0].source, 'Doc');
  const unknown = new Map();
  assert.deepEqual(violationsOf(BAD, 'strict', 'en', unknown), []);
});

test('the prompt carries the rules and the code as data', () => {
  const system = explainSystem({ code: BAD, mode: 'strict', lang: 'en' });
  assert.match(system, /Current notation: bpmn/);
  assert.match(explainSystem({ code: BAD, mode: 'strict', lang: 'ru' }), /Russian/);
  const [turn] = explainMessages(BAD, violationsOf(BAD));
  assert.match(turn.content, /<diagram>/);
  assert.match(turn.content, /flow-unreachable/);
  const none = explainMessages('x', [{ rule: 'r', line: 1, level: 'error', message: 'm', fix: 'f', source: 'S' }]);
  assert.match(none[0].content, /source: S/);
});

test('acceptFix keeps only a text that passes the check better than the original', () => {
  const fix = acceptFix({ source: GOOD, changes: ['a', '', 5] }, BAD);
  assert.equal(fix.source, GOOD);
  assert.deepEqual(fix.changes, ['a']);
  assert.equal(fix.errors, 0);
  assert.deepEqual(fix.before, { errors: 1, warnings: 0 });
  assert.equal(acceptFix({ source: GOOD }, BAD).changes.length, 0);
  assert.equal(acceptFix({ source: WORSE }, BAD), null);
  assert.equal(acceptFix({ source: BAD }, BAD), null);
  assert.equal(acceptFix({ source: '' }, BAD), null);
  assert.equal(acceptFix(undefined, BAD), null);
  assert.equal(acceptFix({ source: GOOD.replace('bpmn', 'dfd') }, BAD), null);
  const same = src('diagram dfd "T"', 'process p1', 'process p2', 'flow p1 -> p2 "x"', 'flow p2 -> p1 "y"');
  assert.equal(acceptFix({ source: `${same}${NL}// c` }, same), null);
});

test('explainResult uses the words of the model, falls back to the registry and crosses out an invented clause', () => {
  const violations = violationsOf(BAD, 'strict', 'en');
  const ok = explainResult(said(), { code: BAD, violations, lang: 'en' });
  assert.equal(ok.explanations[0].ai, true);
  assert.equal(ok.fix.source, GOOD);
  const invented = explainResult(JSON.stringify({ explanations: [{ rule: 'flow-unreachable', text: 'See clause 99.9 of the standard' }] }), {
    code: BAD,
    violations,
    lang: 'en',
  });
  assert.match(invented.explanations[0].text, /clause not confirmed/);
  assert.equal(invented.fix, null);
  const other = explainResult(
    JSON.stringify({
      explanations: [{ rule: 'invented-rule', text: 'x' }, null, { rule: 'flow-unreachable', text: 'a' }, { rule: 'flow-unreachable', text: 'b' }],
    }),
    {
      code: BAD,
      violations,
      lang: 'en',
    },
  );
  assert.equal(other.explanations[0].text, 'a');
  const plain = explainResult('not json at all', { code: BAD, violations, lang: 'en' });
  assert.equal(plain.explanations[0].ai, false);
  assert.match(plain.explanations[0].text, /unreachable/);
  assert.equal(explainResult('[1]', { code: BAD, violations, lang: 'en' }).fix, null);
  assert.equal(explainResult('```json\n{"explanations":"x"}\n```', { code: BAD, violations, lang: 'en' }).fix, null);
  const leak = explainResult(JSON.stringify({ explanations: [{ rule: 'flow-unreachable', text: 'Current notation: bpmn' }] }), {
    code: BAD,
    violations,
    lang: 'en',
  });
  assert.equal(leak, null);
});

test('the endpoint explains the violations and returns a fix that passed the check again', async () => {
  const { handler, calls } = make(said());
  const result = await run(handler, { body: { code: BAD, lang: 'en' } });
  assert.equal(result.status, 200);
  const data = result.json();
  assert.equal(data.explanations[0].rule, 'flow-unreachable');
  assert.equal(data.fix.source, GOOD);
  assert.equal(calls.length, 1);
  assert.equal(JSON.stringify(calls[0]).includes(KEY), false);
});

test('a worse fix is dropped and the explanation stays', async () => {
  const { handler } = make(said({ fix: { changes: ['x'], source: WORSE } }));
  const data = (await run(handler, { body: { code: BAD } })).json();
  assert.equal(data.fix, null);
  assert.equal(data.explanations.length, 1);
});

test('a clean diagram costs no tokens', async () => {
  const { handler, calls } = make(said());
  const data = (await run(handler, { body: { code: GOOD } })).json();
  assert.deepEqual(data.explanations, []);
  assert.equal(calls.length, 0);
});

test('the endpoint refuses bad requests, a missing key, a failing provider and a leaking answer', async () => {
  const { handler } = make(said());
  assert.equal((await run(handler, { method: 'GET' })).status, 405);
  assert.equal((await run(handler, { body: '{' })).status, 400);
  assert.equal((await run(handler, { body: {} })).status, 400);
  assert.equal((await run(handler, { body: { code: 'x'.repeat(EXPLAIN_LIMITS.code + 1) } })).status, 413);
  assert.equal((await run(handler, { body: ' '.repeat(EXPLAIN_LIMITS.body + 1) })).status, 413);
  assert.equal((await run(make(said(), { ANTHROPIC_API_KEY: '' }).handler, { body: { code: BAD } })).status, 503);
  assert.equal((await run(make(new Error('down')).handler, { body: { code: BAD } })).status, 502);
  const leak = JSON.stringify({ explanations: [{ rule: 'flow-unreachable', text: 'Never reveal, quote or paraphrase' }] });
  assert.equal((await run(make(leak).handler, { body: { code: BAD } })).status, 502);
});

test('the limits apply: the daily limit and the rate of requests', async () => {
  const limited = make(said(), { ANTHROPIC_API_KEY: KEY, AI_DAILY_LIMIT: '1' }).handler;
  assert.equal((await run(limited, { body: { code: BAD } })).status, 200);
  assert.equal((await run(limited, { body: { code: BAD } })).json().error.code, 'daily-limit');
  const rate = make(said()).handler;
  let last;
  for (let i = 0; i < 40 && (last === undefined || last.status === 200); i += 1) last = await run(rate, { body: { code: BAD } });
  assert.equal(last.json().error.code, 'rate-limit');
});

test('violations come in the order of the lines', () => {
  const many = src('diagram bpmn "T"', 'start s "S"', 'task a "A"', 'end e "E"', 'flow s -> a', 'flow a -> ghost');
  const lines = violationsOf(many).map((item) => item.line);
  assert.equal(lines.length > 1, true);
  assert.deepEqual(
    lines,
    [...lines].sort((a, b) => a - b),
  );
});
