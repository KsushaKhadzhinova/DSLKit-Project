import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { DEFAULT_MODEL, MAX_TEXT, buildSystemPrompt, createAiHandler, extractCode, handleAi } from './ai-api.js';
import { buildReference } from './dsl-reference.js';

const GOOD = 'diagram dfd "Shop"\nentity buyer "Buyer"\nprocess p1 "Order"\nflow buyer -> p1 "order"\nflow p1 -> buyer "receipt"';
const BAD = 'diagram dfd "Shop"\nflow a -> b';
// A fake secret that exists only in this file: the tests check that it never leaves the server.
const KEY = 'test-key-not-real';
const PNG = Buffer.concat([Buffer.from([0x89]), Buffer.from('PNG'), Buffer.alloc(12)]).toString('base64');

const run = async (handler, { method = 'POST', url = '/api/ai/generate', body, ip = '127.0.0.1', headers = {}, port = 5173 } = {}) => {
  const raw = body === undefined ? '' : typeof body === 'string' ? body : JSON.stringify(body);
  const req = Object.assign(Readable.from(raw === '' ? [] : [Buffer.from(raw)]), {
    method,
    url,
    headers: { host: `127.0.0.1:${port}`, ...headers },
    socket: { remoteAddress: ip, localPort: port },
  });
  const out = { status: 0, headers: {}, text: '' };
  const res = {
    writeHead: (status, headers) => Object.assign(out, { status, headers }),
    end: (text) => (out.text = text),
  };
  const handled = await handler(req, res);
  return { handled, ...out, json: () => JSON.parse(out.text) };
};

// A fake Claude API: the answers are taken from a list in order, the calls are kept.
const fakeApi = (answers) => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options, body: JSON.parse(options.body) });
    const next = answers[Math.min(calls.length - 1, answers.length - 1)];
    if (next instanceof Error) throw next;
    return next.ok === false ? { ok: false, status: next.status ?? 500, json: async () => ({}) } : { ok: true, json: async () => next };
  };
  return { fetchImpl, calls };
};
const text = (value) => ({ content: [{ type: 'text', text: value }] });
const make = (answers, env = { ANTHROPIC_API_KEY: KEY }, extra = {}) => {
  const api = fakeApi(answers);
  return { ...api, handler: createAiHandler({ env, fetchImpl: api.fetchImpl, readReference: () => 'REFERENCE', ...extra }) };
};

test('extractCode takes the fenced block or the whole text', () => {
  assert.equal(extractCode('Here:\n```dsl\n' + GOOD + '\n```\nDone'), GOOD);
  assert.equal(extractCode('  ' + GOOD + '  '), GOOD);
});

test('the system prompt lists notations, the reference and the language', () => {
  const ru = buildSystemPrompt('REF', 'ru');
  assert.match(ru, /diagram bpmn/);
  assert.match(ru, /REF/);
  assert.match(ru, /Russian/);
  assert.match(buildSystemPrompt('REF', 'en'), /English/);
});

test('other paths are not answered', async () => {
  const { handler } = make([]);
  assert.equal((await run(handler, { url: '/api/render' })).handled, false);
  assert.equal((await run(handler, { url: '/index.html' })).handled, false);
  assert.equal((await run(handleAi, { url: '/api/ai/nothing' })).status, 404);
});

test('the status tells whether the key is there and never shows it', async () => {
  const on = await run(make([]).handler, { method: 'GET', url: '/api/ai/status' });
  assert.deepEqual(on.json(), { available: true, provider: 'anthropic', model: DEFAULT_MODEL, maxImageMb: 5 });
  assert.ok(!on.text.includes(KEY));
  const off = await run(make([], { AI_MODEL: ' custom-model ', AI_MAX_IMAGE_MB: '2' }).handler, { method: 'GET', url: '/api/ai/status' });
  assert.deepEqual(off.json(), { available: false, provider: 'anthropic', model: 'custom-model', maxImageMb: 2 });
  const blank = await run(make([], { ANTHROPIC_API_KEY: '  ', AI_MODEL: 5, AI_MAX_IMAGE_MB: 'x' }).handler, { method: 'GET', url: '/api/ai/status' });
  assert.deepEqual(blank.json(), { available: false, provider: 'anthropic', model: DEFAULT_MODEL, maxImageMb: 5 });
  assert.equal((await run(make([]).handler, { method: 'POST', url: '/api/ai/status' })).status, 405);
  assert.equal((await run(make([]).handler, { method: 'GET' })).status, 405);
});

test('the default handler reads the real environment and answers 503 without a key', async () => {
  const saved = process.env.ANTHROPIC_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  try {
    const answer = await run(handleAi, { body: { mode: 'idea', text: 'x' } });
    assert.equal(answer.status, 503);
    assert.equal(answer.json().error.code, 'no-key');
  } finally {
    if (saved !== undefined) process.env.ANTHROPIC_API_KEY = saved;
  }
});

test('an idea becomes code in one request with the headers of the API', async () => {
  const { handler, calls } = make([text('```\n' + GOOD + '\n```')]);
  const answer = await run(handler, { body: { mode: 'idea', text: 'online shop', lang: 'en', notation: 'dfd' } });
  assert.equal(answer.status, 200);
  const body = answer.json();
  assert.equal(body.code, GOOD);
  assert.equal(body.notation, 'dfd');
  assert.equal(body.attempts, 1);
  assert.deepEqual(
    body.warnings.filter((item) => item.severity === 'error'),
    [],
  );
  assert.equal(calls[0].url, 'https://api.anthropic.com/v1/messages');
  assert.equal(calls[0].options.headers['x-api-key'], KEY);
  assert.equal(calls[0].options.headers['anthropic-version'], '2023-06-01');
  assert.equal(calls[0].body.model, DEFAULT_MODEL);
  assert.match(calls[0].body.messages[0].content[0].text, /Notation: dfd/);
  assert.ok(!answer.text.includes(KEY));
});

test('a wrong answer goes back with the list of problems, then the second answer is used', async () => {
  const { handler, calls } = make([text(BAD), text(GOOD)]);
  const answer = await run(handler, { body: { mode: 'code', text: 'graph TD; A-->B', notation: 'auto' } });
  assert.equal(answer.status, 200);
  assert.equal(answer.json().attempts, 2);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].body.messages.length, 3);
  assert.match(calls[1].body.messages[2].content, /line 2/);
});

test('three wrong answers give 422 with the code and the problems', async () => {
  const { handler, calls } = make([text(BAD)]);
  const answer = await run(handler, { body: { mode: 'idea', text: 'x' } });
  assert.equal(answer.status, 422);
  assert.equal(answer.json().error.code, 'invalid-dsl');
  assert.equal(answer.json().attempts, 3);
  assert.ok(answer.json().problems.length > 0);
  assert.equal(calls.length, 3);
});

test('a picture is sent as an image block after the checks of type, size and signature', async () => {
  const { handler, calls } = make([text(GOOD)]);
  const answer = await run(handler, { body: { mode: 'image', image: PNG, mediaType: 'image/png', text: 'a shop' } });
  assert.equal(answer.status, 200);
  const content = calls[0].body.messages[0].content;
  assert.deepEqual(content[0], { type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG } });
  assert.match(content[1].text, /a shop/);
});

test('every kind of picture has its own signature', async () => {
  const kinds = {
    'image/jpeg': Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    'image/webp': Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 ')]),
    'image/gif': Buffer.from('GIF89a....'),
  };
  for (const [mediaType, bytes] of Object.entries(kinds)) {
    const { handler } = make([text(GOOD)]);
    const answer = await run(handler, { body: { mode: 'image', image: bytes.toString('base64'), mediaType } });
    assert.equal(answer.status, 200, mediaType);
  }
  const { handler } = make([text(GOOD)]);
  const mismatch = await run(handler, { body: { mode: 'image', image: PNG, mediaType: 'image/gif' } });
  assert.equal(mismatch.status, 415);
});

test('bad requests are refused before any call to the API', async () => {
  const { handler, calls } = make([text(GOOD)]);
  const cases = [
    [{ mode: 'video', text: 'x' }, 400, 'mode'],
    [{ mode: 'idea', text: 'x', lang: 'de' }, 400, 'lang'],
    [{ mode: 'idea', text: 5 }, 400, 'text'],
    [{ mode: 'idea', text: '   ' }, 400, 'text'],
    [{ mode: 'idea' }, 400, 'text'],
    [{ mode: 'idea', text: 'x', notation: 'nope' }, 400, 'notation'],
    [{ mode: 'idea', text: 'x', notation: 3 }, 400, 'notation'],
    [{ mode: 'idea', text: 'x'.repeat(MAX_TEXT + 1) }, 413, 'too-large'],
    [{ mode: 'image', image: PNG, mediaType: 'image/bmp' }, 415, 'media-type'],
    [{ mode: 'image', image: 'not base64!', mediaType: 'image/png' }, 400, 'image'],
    [{ mode: 'image', mediaType: 'image/png' }, 400, 'image'],
    [{ mode: 'image', image: Buffer.from('plain text here').toString('base64'), mediaType: 'image/png' }, 415, 'media-type'],
    ['[1]', 400, 'body'],
    ['null', 400, 'body'],
    ['{bad', 400, 'json'],
  ];
  for (const [body, status, code] of cases) {
    const answer = await run(handler, { body });
    assert.equal(answer.status, status, JSON.stringify(body).slice(0, 60));
    assert.equal(answer.json().error.code, code);
  }
  assert.equal(calls.length, 0);
});

test('a big picture and a big body are refused', async () => {
  const { handler } = make([text(GOOD)], { ANTHROPIC_API_KEY: KEY, AI_MAX_IMAGE_MB: '0.00001' });
  const big = await run(handler, { body: { mode: 'image', image: PNG, mediaType: 'image/png' } });
  assert.equal(big.status, 413);
  assert.equal(big.json().error.code, 'image-too-large');
  const huge = await run(handler, { body: JSON.stringify({ mode: 'idea', text: 'x'.repeat(200_000) }) });
  assert.equal(huge.status, 413);
});

test('a failure of the API is a 502 without details', async () => {
  for (const answers of [[new Error('secret detail ' + KEY)], [{ ok: false, status: 401 }], [{ content: [] }], [text('   ')], [{}]]) {
    const answer = await run(make(answers).handler, { body: { mode: 'idea', text: 'x' } });
    assert.equal(answer.status, 502);
    assert.equal(answer.json().error.code, 'upstream');
    assert.ok(!answer.text.includes('secret'));
    assert.ok(!answer.text.includes(KEY));
  }
});

test('a failing reference does not stop the request', async () => {
  const readReference = () => {
    throw new Error('no reference');
  };
  const { handler } = make([text(GOOD)], { ANTHROPIC_API_KEY: KEY }, { readReference });
  assert.equal((await run(handler, { body: { mode: 'idea', text: 'x' } })).status, 200);
});

test('the default reference is built from the notations', async () => {
  const api = fakeApi([text(GOOD)]);
  const handler = createAiHandler({ env: { ANTHROPIC_API_KEY: KEY }, fetchImpl: api.fetchImpl });
  assert.equal((await run(handler, { body: { mode: 'idea', text: 'x' } })).status, 200);
  assert.ok(api.calls[0].body.system[0].text.includes(buildReference('en').trim()));
});

test('requests per address are limited in a sliding window', async () => {
  let time = Date.UTC(2026, 0, 1, 12);
  const { handler } = make([text(GOOD)], { ANTHROPIC_API_KEY: KEY }, { now: () => time });
  const send = (ip) => run(handler, { body: { mode: 'idea', text: 'x' }, ip });
  for (let i = 0; i < 6; i += 1) assert.equal((await send('127.0.0.9')).status, 200);
  const limited = await send('127.0.0.9');
  assert.equal(limited.status, 429);
  assert.equal(limited.json().error.code, 'rate-limit');
  assert.ok(Number(limited.headers['Retry-After']) > 0);
  assert.equal(limited.json().retryAfter, Number(limited.headers['Retry-After']));
  assert.equal((await send('127.0.0.8')).status, 200);
  time += 61_000;
  assert.equal((await send('127.0.0.9')).status, 200);
});

test('the daily ceiling is shared by all addresses and resets the next day', async () => {
  let time = Date.UTC(2026, 0, 1, 12);
  const { handler } = make([text(GOOD)], { ANTHROPIC_API_KEY: KEY, AI_DAILY_LIMIT: '2' }, { now: () => time });
  assert.equal((await run(handler, { body: { mode: 'idea', text: 'x' }, ip: '127.0.1.1' })).status, 200);
  assert.equal((await run(handler, { body: { mode: 'idea', text: 'x' }, ip: '127.0.1.2' })).status, 200);
  const over = await run(handler, { body: { mode: 'idea', text: 'x' }, ip: '127.0.1.3' });
  assert.equal(over.status, 429);
  assert.equal(over.json().error.code, 'daily-limit');
  assert.equal(over.json().limit, 2);
  assert.equal(over.json().resetAt, '2026-01-02T00:00:00.000Z');
  time += 24 * 3600 * 1000;
  assert.equal((await run(handler, { body: { mode: 'idea', text: 'x' }, ip: '127.0.1.3' })).status, 200);
});

test('a request without a socket address counts as public and a broken response is a 500', async () => {
  const { handler } = make([text(GOOD)], { ANTHROPIC_API_KEY: KEY }, { authorize: async () => 'u1' });
  const req = Object.assign(Readable.from([Buffer.from(JSON.stringify({ mode: 'idea', text: 'x' }))]), {
    method: 'POST',
    url: '/api/ai/generate',
    headers: { host: 'localhost:1' },
    socket: { localPort: 1 },
  });
  const out = {};
  await handler(req, { writeHead: (status) => (out.status = status), end: () => {} });
  assert.equal(out.status, 200);
  const statuses = [];
  const res = {
    writeHead: (status) => {
      statuses.push(status);
      if (statuses.length === 1) throw new Error('broken');
    },
    end: () => {},
  };
  await handler({ url: '/api/ai/status', method: 'GET', headers: { host: 'localhost:1' }, socket: { localPort: 1 } }, res);
  assert.deepEqual(statuses, [200, 500]);
});

test('warnings of a correct answer are returned and an unknown header gives 422 without a notation', async () => {
  const { handler } = make([text(GOOD + String.fromCharCode(10) + 'entity lonely "Lonely"')]);
  const answer = await run(handler, { body: { mode: 'idea', text: 'x' } });
  assert.equal(answer.status, 200);
  assert.ok(answer.json().warnings.length > 0);
  const wrong = await run(make([text('diagram zzz')]).handler, { body: { mode: 'idea', text: 'x' } });
  assert.equal(wrong.status, 422);
});

test('the proxy answers 403 for a foreign Origin or Host and for rebinding names, on every endpoint', async () => {
  const { handler, calls } = make([text(GOOD)]);
  const body = { mode: 'idea', text: 'x' };
  const bad = [
    { headers: { origin: 'https://evil.example' } },
    { headers: { origin: 'null' } },
    { headers: { origin: 'http://localhost:9999' } },
    { headers: { origin: 'http://127.0.0.1:5173.evil.example' } },
    { headers: { origin: 'http://evil.example/127.0.0.1:5173' } },
    { headers: { host: 'evil.example' } },
    { headers: { host: 'localhost.evil.example:5173' } },
    { headers: { host: '127.0.0.1:5173@evil.example' } },
    { headers: { host: '127.0.0.1:9999' } },
    { headers: { host: '127.0.0.1' } },
    { headers: { host: ['127.0.0.1:5173'] } },
    { headers: { host: undefined } },
  ];
  for (const extra of bad) {
    for (const url of ['/api/ai/generate', '/api/ai/status', '/api/ai/clarify']) {
      const answer = await run(handler, { url, method: url.endsWith('status') ? 'GET' : 'POST', body, ...extra });
      assert.equal(answer.status, 403, JSON.stringify(extra) + url);
      assert.equal(answer.json().error.code, 'origin');
    }
  }
  assert.equal(calls.length, 0);
});

test('the proxy accepts the served origin, loopback names with the served port and the hosts of AI_ALLOWED_HOSTS', async () => {
  const { handler } = make([text(GOOD)], { ANTHROPIC_API_KEY: KEY, AI_ALLOWED_HOSTS: ' App.Example.com , ' }, { authorize: async () => 'u1' });
  const body = { mode: 'idea', text: 'x' };
  for (const host of ['127.0.0.1:5173', 'localhost:5173', '[::1]:5173', 'LOCALHOST:5173', 'app.example.com']) {
    assert.equal((await run(handler, { ip: '127.0.0.2', body, headers: { host, origin: `http://${host}` } })).status, 200, host);
  }
  assert.equal((await run(handler, { ip: '127.0.0.3', body, headers: { host: 'app.example.com', origin: 'https://app.example.com' } })).status, 200);
  assert.equal((await run(handler, { ip: '127.0.0.4', body, port: 8080, headers: { host: 'localhost:8080', origin: 'http://localhost:8080' } })).status, 200);
  assert.equal((await run(handler, { ip: '127.0.0.5', body, port: 8080, headers: { host: 'localhost:5173' } })).status, 403);
  assert.equal((await run(handler, { ip: '127.0.0.6', method: 'GET', url: '/api/ai/status', headers: { origin: 'http://localhost:5173' } })).status, 200);
});

test('no answer or error carries the key or the text of the request, and the proxy never logs', async () => {
  const logged = [];
  const originals = ['log', 'error', 'warn', 'info', 'debug'].map((name) => [name, console[name]]);
  originals.forEach(([name]) => (console[name] = (...args) => logged.push(args.join(' '))));
  try {
    const secret = 'PRIVATE-TEXT-' + 'x'.repeat(10);
    const fail = make([new Error(`boom ${KEY}`)]);
    const answer = await run(fail.handler, { body: { mode: 'idea', text: secret } });
    assert.equal(answer.status, 502);
    assert.ok(!answer.text.includes(KEY) && !answer.text.includes(secret));
    const broken = await run(fail.handler, { body: '{"mode":"idea","text":"' + secret });
    assert.equal(broken.status, 400);
    assert.ok(!broken.text.includes(secret));
    const huge = await run(fail.handler, { body: { mode: 'idea', text: 'y'.repeat(MAX_TEXT + 1) } });
    assert.equal(huge.status, 413);
    assert.ok(!huge.text.includes('yyyy'));
  } finally {
    originals.forEach(([name, fn]) => (console[name] = fn));
  }
  assert.deepEqual(logged, []);
});

test('a request body over the limit is cut off with 413 before it is parsed', async () => {
  const { handler, calls } = make([text(GOOD)]);
  const answer = await run(handler, { body: JSON.stringify({ mode: 'idea', text: 'a'.repeat(9 * 1024 * 1024) }) });
  assert.equal(answer.status, 413);
  assert.equal(calls.length, 0);
});

test('only this computer spends the key without an account; elsewhere the account is asked and limited on its own', async () => {
  const body = { mode: 'idea', text: 'x' };
  const env = { ANTHROPIC_API_KEY: KEY, AI_ALLOWED_HOSTS: 'app.example.com' };
  const outsiders = [
    { ip: '203.0.113.5', headers: { host: 'localhost:5173' } },
    { ip: '127.0.0.1', headers: { host: 'app.example.com' } },
    { ip: '::1', headers: { 'x-forwarded-for': '203.0.113.5' } },
    { ip: '::ffff:127.0.0.1', headers: { forwarded: 'for=203.0.113.5' } },
  ];
  const closed = make([text(GOOD)], env);
  const anonymous = make([text(GOOD)], env, { authorize: async () => null });
  for (const outsider of outsiders) {
    for (const url of ['/api/ai/generate', '/api/ai/clarify']) {
      assert.equal((await run(closed.handler, { ...outsider, url, body })).json().error.code, 'auth');
      assert.equal((await run(anonymous.handler, { ...outsider, url, body })).status, 401);
    }
  }
  assert.equal(closed.calls.length + anonymous.calls.length, 0);
  const signed = make([text(GOOD)], env, { authorize: async (req) => req.headers.authorization ?? null });
  const send = (user) => run(signed.handler, { ip: '127.0.0.1', body, headers: { host: 'app.example.com', authorization: user } });
  for (let i = 0; i < 5; i += 1) assert.equal((await send('first')).status, 200);
  assert.equal((await send('first')).status, 429);
  assert.equal((await send('second')).status, 200);
});

test('an account with an unconfirmed email gets 403 on every spending route and no token is spent', async () => {
  const env = { ANTHROPIC_API_KEY: KEY, AI_ALLOWED_HOSTS: 'app.example.com' };
  const body = { mode: 'idea', text: 'a flowchart of an order' };
  const seen = [];
  const { handler, calls } = make([text(GOOD)], env, {
    authorize: async (req) => req.headers.authorization ?? null,
    confirmed: async (user) => (seen.push(user), user === 'ok'),
  });
  const send = (url, user) => run(handler, { ip: '203.0.113.5', url, body, headers: { host: 'app.example.com', authorization: user } });
  for (const url of ['/api/ai/generate', '/api/ai/clarify', '/api/ai/chat']) {
    const refused = await send(url, 'new');
    assert.equal(refused.status, 403);
    assert.equal(refused.json().error.code, 'email-not-confirmed');
    assert.match(refused.json().error.message, /Confirm your email.*Подтвердите почту/);
  }
  assert.equal(calls.length, 0);
  assert.equal((await send('/api/ai/generate', 'ok')).status, 200);
  // A guest is told to sign in and confirm, in both languages.
  const guest = await run(make([text(GOOD)], env, { authorize: async () => null, confirmed: async () => true }).handler, {
    ip: '203.0.113.5',
    url: '/api/ai/generate',
    body,
    headers: { host: 'app.example.com' },
  });
  assert.equal(guest.status, 401);
  assert.match(guest.json().error.message, /Sign in and confirm your email.*Войдите и подтвердите почту/);
  assert.deepEqual(seen.includes('ok'), true);
});

test('an account has its own daily limit kept by the store, a cap on the input and on the answer (security scenario S-11)', async () => {
  const env = { ANTHROPIC_API_KEY: KEY, AI_USER_DAILY_LIMIT: '2', AI_MAX_INPUT_CHARS: '100', AI_MAX_OUTPUT_TOKENS: '300', AI_ALLOWED_HOSTS: 'app.example.com' };
  const taken = [];
  const usage = {
    take: async (user, limit) => {
      taken.push(user);
      const used = taken.filter((item) => item === user).length;
      return used > limit ? { ok: false, limit, resetAt: '2027-01-01T00:00:00.000Z' } : { ok: true, limit };
    },
  };
  const { handler, calls } = make([text(GOOD), text(GOOD)], env, { authorize: async () => 'u1', usage });
  const send = (body) => run(handler, { ip: '127.0.0.1', headers: { host: 'app.example.com' }, body });
  assert.equal((await send({ mode: 'idea', text: 'x'.repeat(101) })).status, 413);
  assert.equal((await send({ mode: 'idea', text: 'order' })).status, 200);
  assert.equal(calls[0].body.max_tokens, 300);
  assert.equal((await send({ mode: 'idea', text: 'order' })).status, 200);
  assert.equal((await send({ mode: 'idea', text: 'order' })).status, 429, 'the third answered request; the one, refused for its size, was not counted');
  const refused = await send({ mode: 'idea', text: 'order' });
  assert.equal(refused.json().error.code, 'user-daily-limit');
  assert.equal(refused.json().resetAt, '2027-01-01T00:00:00.000Z');
});

const quota = (limit = 20) => {
  const state = { used: 0 };
  const usage = {
    take: async () => {
      if (state.used >= limit) return { ok: false, limit, resetAt: '2027-01-01T00:00:00.000Z', day: '2026-12-31' };
      state.used += 1;
      return { ok: true, limit, day: '2026-12-31' };
    },
    refund: async () => {
      state.used -= 1;
    },
  };
  return { state, usage };
};
const remote = { host: 'app.example.com' };
const REMOTE_ENV = { ANTHROPIC_API_KEY: KEY, AI_ALLOWED_HOSTS: 'app.example.com', AI_USER_PER_MINUTE: '100', AI_MAX_INPUT_CHARS: '100' };
const account = (answers, env = REMOTE_ENV, limit = 20) => {
  const { state, usage } = quota(limit);
  const made = make(answers, env, { authorize: async () => 'u1', usage });
  return { ...made, state, send: (extra) => run(made.handler, { headers: remote, body: { mode: 'idea', text: 'order' }, ...extra }) };
};
const DOWN = { ok: false, status: 503 };

test('a request that never reaches the provider takes nothing from the daily limit of the account', async () => {
  const { send, state, calls } = account([text(GOOD)]);
  const statuses = [];
  for (const extra of [
    { method: 'GET', body: undefined },
    { body: '{' },
    { body: { mode: 'idea', text: '' } },
    { body: { mode: 'idea', text: 'x'.repeat(101) } },
    { url: '/api/ai/clarify', body: { step: 'nope' } },
  ])
    statuses.push((await send(extra)).status);
  assert.deepEqual(statuses, [405, 400, 400, 413, 400]);
  const noKey = account([text(GOOD)], { ...REMOTE_ENV, ANTHROPIC_API_KEY: '' });
  assert.equal((await noKey.send()).status, 503);
  assert.equal((await noKey.send({ url: '/api/ai/clarify', body: { step: 'questions', code: GOOD } })).status, 200);
  assert.equal(state.used + noKey.state.used + calls.length, 0);
});

test('a failure of the provider gives the request back in every mode', async () => {
  const { send, state } = account([DOWN]);
  assert.equal((await send()).status, 502);
  assert.equal((await send({ body: { mode: 'review', text: BAD } })).json().aiError, 'upstream');
  assert.equal((await send({ url: '/api/ai/clarify', body: { step: 'questions', code: GOOD } })).json().fallback, true);
  assert.equal(state.used, 0);
});

test('an answer the provider did give stays counted, also when a later attempt fails or the code is wrong', async () => {
  const later = account([text(BAD), DOWN]);
  assert.equal((await later.send()).status, 502);
  assert.equal(later.state.used, 1);
  const wrong = account([text(BAD)]);
  assert.equal((await wrong.send()).status, 422);
  assert.equal(wrong.state.used, 1);
});

test('the requests given back are limited per account and day, so failures cannot call the provider without end', async () => {
  const { send, state, calls } = account([DOWN], { ...REMOTE_ENV, AI_USER_DAILY_LIMIT: '2' }, 2);
  const statuses = [];
  for (let i = 0; i < 6; i += 1) statuses.push((await send()).status);
  assert.deepEqual(statuses, [502, 502, 502, 502, 429, 429]);
  assert.equal(calls.length, 4);
  assert.equal(state.used, 2);
});

test('the limit of the whole server is not used by an account that has no requests left, and a failing store breaks nothing', async () => {
  const empty = account([text(GOOD)], { ...REMOTE_ENV, AI_DAILY_LIMIT: '1' }, 0);
  assert.equal((await empty.send()).json().error.code, 'user-daily-limit');
  assert.equal((await empty.send()).json().error.code, 'user-daily-limit');
  const usage = { take: async () => ({ ok: true, day: '2026-12-31' }), refund: async () => Promise.reject(new Error('db')) };
  const broken = make([DOWN], REMOTE_ENV, { authorize: async () => 'u1', usage });
  assert.equal((await run(broken.handler, { headers: remote, body: { mode: 'idea', text: 'order' } })).status, 502);
});

test('a Pro account gets the limits of its plan, Free and an unknown account keep the limits of the environment', async () => {
  const send = async (quotaFor, env = {}) => {
    const { usage, state } = quota(20);
    const taken = [];
    const wrapped = { ...usage, take: async (user, limit) => (taken.push(limit), usage.take(user, limit)) };
    const made = make([text(GOOD), text(GOOD), text(GOOD)], { ...REMOTE_ENV, ...env }, { authorize: async () => 'u1', usage: wrapped, quotaFor });
    const send1 = () => run(made.handler, { headers: remote, body: { mode: 'idea', text: 'order' } });
    const statuses = [(await send1()).status, (await send1()).status];
    return { statuses, taken, state };
  };
  const pro = await send(async () => ({ plan: 'pro', aiPerDay: 200, aiPerMinute: 1 }));
  assert.deepEqual(pro.statuses, [200, 429]);
  assert.deepEqual(pro.taken, [200]);
  const free = await send(async () => ({ plan: 'free', aiPerDay: 7, aiPerMinute: 1 }));
  assert.deepEqual(free.statuses, [200, 200]);
  assert.deepEqual(free.taken, [20, 20]);
  const unknown = await send(async () => null);
  assert.deepEqual(unknown.taken, [20, 20]);
});

// A self-flow: an error in the strict mode, a warning in the standard one.
const SELF = 'diagram dfd "Shop"\nentity buyer "B"\nprocess 1 "Order"\nflow buyer -> 1 "o"\nflow 1 -> 1 "s"';

test('the rules of the named notation come from the registry in the first request', async () => {
  const { handler, calls } = make([text(GOOD)]);
  const answer = await run(handler, { body: { mode: 'idea', text: 'online shop', notation: 'dfd', checkMode: 'standard' } });
  assert.equal(answer.status, 200);
  assert.match(calls[0].body.system[0].text, /Current notation: dfd .*Check mode: standard/);
});

test('without a named notation the registry block appears after the first answer names one', async () => {
  const { handler, calls } = make([text(BAD), text(GOOD)]);
  const answer = await run(handler, { body: { mode: 'idea', text: 'online shop' } });
  assert.equal(answer.json().attempts, 2);
  assert.doesNotMatch(calls[0].body.system[0].text, /Current notation:/);
  assert.match(calls[1].body.system[0].text, /Current notation: dfd .*Check mode: strict/);
});

test('a rule of the registry is an error in the strict mode: the answer goes back twice and is then refused', async () => {
  const { handler, calls } = make([text(SELF)]);
  const answer = await run(handler, { body: { mode: 'idea', text: 'shop', checkMode: 'strict' } });
  assert.equal(answer.status, 422);
  assert.equal(answer.json().attempts, 3);
  assert.equal(calls.length, 3);
  assert.ok(answer.json().problems.some((item) => item.code === 'strict-self-loop'));
});

test('the same answer is only a warning in the standard mode and passes at once', async () => {
  const { handler, calls } = make([text(SELF)]);
  const answer = await run(handler, { body: { mode: 'idea', text: 'shop', checkMode: 'standard' } });
  assert.equal(answer.status, 200);
  assert.equal(answer.json().attempts, 1);
  assert.equal(calls.length, 1);
});

test('the check mode must be strict or standard', async () => {
  const { handler, calls } = make([text(GOOD)]);
  const answer = await run(handler, { body: { mode: 'idea', text: 'x', checkMode: 'loose' } });
  assert.equal(answer.status, 400);
  assert.equal(answer.json().error.code, 'check-mode');
  assert.equal(calls.length, 0);
});
