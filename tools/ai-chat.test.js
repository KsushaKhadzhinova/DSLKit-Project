import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { createAiHandler } from './ai-api.js';
import { CHAT_LIMITS, checkChat, chatMessages, replyOf } from './ai-chat.js';

const KEY = 'test-key-not-real';
const run = async (handler, { method = 'POST', body, ip = '127.0.0.1' } = {}) => {
  const raw = body === undefined ? '' : typeof body === 'string' ? body : JSON.stringify(body);
  const req = Object.assign(Readable.from(raw === '' ? [] : [Buffer.from(raw)]), {
    method,
    url: '/api/ai/chat',
    headers: { host: '127.0.0.1:5173' },
    socket: { remoteAddress: ip, localPort: 5173 },
  });
  const out = { status: 0, text: '' };
  const res = { writeHead: (status) => (out.status = status), end: (text) => (out.text = text) };
  await handler(req, res);
  return { ...out, json: () => JSON.parse(out.text) };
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
const REPLY = JSON.stringify({
  summary: 'Added a node',
  questions: [
    {
      question: 'Which?',
      options: [
        { label: 'A', description: 'a' },
        { label: 'B', description: 'b', recommended: true },
      ],
    },
  ],
  nextSteps: ['Validate'],
});

test('checkChat accepts a good body and names the first fault of a bad one', () => {
  assert.equal(checkChat({ message: 'check my diagram' }), null);
  assert.equal(checkChat({ message: 'check my diagram', lang: 'ru', code: 'x', problems: ['p'], history: [{ role: 'user', content: 'a' }] }), null);
  const codes = (body) => checkChat(body).code;
  assert.equal(codes(null), 'body');
  assert.equal(codes([]), 'body');
  assert.equal(codes({ message: 'x', lang: 'de' }), 'lang');
  assert.equal(codes({ message: ' ' }), 'message');
  assert.equal(codes({}), 'message');
  assert.equal(codes({ message: 'x'.repeat(CHAT_LIMITS.message + 1) }), 'too-large');
  assert.equal(codes({ message: 'x', code: 5 }), 'code');
  assert.equal(codes({ message: 'x', code: 'y'.repeat(CHAT_LIMITS.code + 1) }), 'too-large');
  assert.equal(codes({ message: 'x', problems: 'p' }), 'problems');
  assert.equal(codes({ message: 'x', problems: [1] }), 'problems');
  assert.equal(codes({ message: 'x', problems: Array(CHAT_LIMITS.problems + 1).fill('p') }), 'problems');
  assert.equal(codes({ message: 'x', history: 'h' }), 'history');
  assert.equal(codes({ message: 'x', history: [{ role: 'system', content: 'a' }] }), 'history');
  assert.equal(codes({ message: 'x', history: [{ role: 'user', content: 5 }] }), 'history');
  assert.equal(codes({ message: 'x', history: Array(CHAT_LIMITS.history + 1).fill({ role: 'user', content: 'a' }) }), 'history');
  assert.equal(codes({ message: 'x', history: [null] }), 'history');
  assert.equal(codes({ message: 'x', mode: 'loose' }), 'mode');
  assert.equal(codes({ message: 'x', notation: 5 }), 'notation');
  assert.equal(checkChat({ message: 'x', mode: 'standard', notation: 'bpmn' }), null);
});

test('chatMessages puts the earlier turns first and the diagram and problems into the last turn', () => {
  const list = chatMessages({ message: ' hi ', code: 'diagram dfd', problems: ['line 2: bad'], history: [{ role: 'assistant', content: 'old', extra: 1 }] });
  assert.deepEqual(list[0], { role: 'assistant', content: '<earlier_reply>\nold\n</earlier_reply>' });
  assert.equal(
    list[1].content,
    '<user_message>\nhi\n</user_message>\n\n<diagram>\ndiagram dfd\n</diagram>\n\n<panel_problems>\nline 2: bad\n</panel_problems>',
  );
  assert.equal(chatMessages({ message: 'check my diagram', code: '  ' })[0].content, '<user_message>\ncheck my diagram\n</user_message>');
  assert.equal(chatMessages({ message: 'x', history: [{ role: 'user', content: 'old' }] })[0].content, '<earlier_message>\nold\n</earlier_message>');
});

test('replyOf keeps a model text that is not JSON as the summary', () => {
  assert.equal(replyOf('{"summary":"ok"}').summary, 'ok');
  assert.equal(replyOf('  plain words ').summary, 'plain words');
  assert.equal(replyOf('   ').summary, '…');
  assert.deepEqual(replyOf('x').questions, []);
});

test('the chat endpoint answers with a normalized reply and sends the language prompt and context', async () => {
  const { handler, calls } = make(REPLY);
  const answer = await run(handler, { body: { message: 'add a node', lang: 'ru', code: 'diagram dfd', problems: ['p'] } });
  assert.equal(answer.status, 200);
  const { reply } = answer.json();
  assert.equal(reply.summary, 'Added a node');
  assert.equal(reply.questions[0].options[0].label, 'B');
  assert.equal(reply.questions[0].allowOther, true);
  assert.match(JSON.stringify(calls[0].system), /Russian/);
  assert.match(calls[0].messages.at(-1).content, /<diagram>/);
  assert.match(JSON.stringify(calls[0].system), /Current notation: dfd/);
  const en = await run(make(REPLY).handler, { body: { message: 'check my diagram' } });
  assert.equal(en.status, 200);
});

test('no key gives an honest 503, a wrong method 405, a broken body 400, a bad field 400, a huge body 413', async () => {
  assert.equal((await run(make(REPLY, {}).handler, { body: { message: 'check my diagram' } })).json().error.code, 'no-key');
  const { handler } = make(REPLY);
  assert.equal((await run(handler, { method: 'GET' })).status, 405);
  assert.equal((await run(handler, { body: '{' })).json().error.code, 'json');
  assert.equal((await run(handler, { body: { message: '' } })).json().error.code, 'message');
  assert.equal((await run(handler, { body: { message: 'x'.repeat(CHAT_LIMITS.message + 1) } })).status, 413);
  assert.equal((await run(handler, { body: 'x'.repeat(CHAT_LIMITS.body + 10) })).status, 413);
});

test('a failing provider is a 502 and the limits apply', async () => {
  assert.equal((await run(make(new Error('down')).handler, { body: { message: 'check my diagram' } })).json().error.code, 'upstream');
  const limited = make(REPLY, { ANTHROPIC_API_KEY: KEY, AI_DAILY_LIMIT: '1' }).handler;
  assert.equal((await run(limited, { body: { message: 'diagram a' } })).status, 200);
  assert.equal((await run(limited, { body: { message: 'diagram b' } })).json().error.code, 'daily-limit');
  const rate = make(REPLY).handler;
  let last;
  for (let i = 0; i < 40 && (last === undefined || last.status === 200); i += 1) last = await run(rate, { body: { message: 'diagram a' } });
  assert.equal(last.json().error.code, 'rate-limit');
});

test('on a server the chat needs a sign-in and counts the daily limit of the account', async () => {
  const taken = [];
  const usage = {
    take: async (user, limit) => {
      taken.push(user);
      return taken.length > limit ? { ok: false, limit, resetAt: '2027-01-01T00:00:00.000Z' } : { ok: true, limit };
    },
  };
  const env = { ANTHROPIC_API_KEY: KEY, AI_USER_DAILY_LIMIT: '1', AI_ALLOWED_HOSTS: 'app.example.com' };
  const fetchImpl = async () => ({ ok: true, json: async () => ({ content: [{ type: 'text', text: REPLY }] }) });
  const call = (authorize) => {
    const handler = createAiHandler({ env, fetchImpl, readReference: () => 'REF', authorize, usage });
    const req = Object.assign(Readable.from([Buffer.from('{"message":"check my diagram"}')]), {
      method: 'POST',
      url: '/api/ai/chat',
      headers: { host: 'app.example.com', origin: 'https://app.example.com' },
      socket: { remoteAddress: '10.0.0.5', localPort: 5173 },
    });
    const out = { status: 0, text: '' };
    const res = { writeHead: (status) => (out.status = status), end: (text) => (out.text = text) };
    return handler(req, res).then(() => ({ ...out, json: () => JSON.parse(out.text) }));
  };
  assert.equal((await call(async () => null)).json().error.code, 'auth');
  assert.equal((await call(async () => 'u1')).status, 200);
  assert.equal((await call(async () => 'u1')).json().error.code, 'user-daily-limit');
});
