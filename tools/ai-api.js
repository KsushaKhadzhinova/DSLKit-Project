import { NOTATION_KEYS, formatProblem, parseDiagram } from '../site/js/notations/index.js';
import { handleChat } from './ai-chat.js';
import { handleExplain } from './ai-explain.js';
import { handleTranslate } from './ai-translate.js';
import { handleClarify } from './ai-questions.js';
import { PROVIDERS, checkBaseUrl, createAsk } from './ai-provider.js';
import {
  WORST_INPUT_TOKENS,
  DEFAULT_BUDGET_USD,
  DEFAULT_PRICE_IN,
  DEFAULT_PRICE_OUT,
  WARN_SHARE,
  budgetMessage,
  costMicro,
  createMemorySpend,
  monthEnd,
  monthOf,
  tokensOf,
  worstCase,
} from './ai-budget.js';
import { TOPIC_FRAME, checkTopic, refusalText } from './ai-topic.js';
import { reviewWithAi } from './ai-review.js';
import { CHECK_MODES, registryPrompt } from './ai-registry.js';
import { buildReference } from './dsl-reference.js';
import { listNotations } from './render-api.js';
import { VISION_SIGNATURES, VISION_TASK, VISION_TYPES, retryMessage, visionBlock, visionIssues } from './ai-vision.js';

// The AI endpoints of DSLKit: a description, a piece of code in another language or a picture becomes DSLKit code through an AI provider (AI_PROVIDER: anthropic by default, or openai for any OpenAI-compatible API).
// The key is read only from the environment of the server (ANTHROPIC_API_KEY, or AI_API_KEY for the provider openai). It is never written to a file, a log or an answer.
// Every result is checked by parseDiagram; a result with errors goes back to the model with the list of problems, at most twice.
export const MODES = ['idea', 'code', 'image', 'review'];
export const IMAGE_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpeg', 'image/webp': 'webp', 'image/gif': 'gif', ...VISION_TYPES };
export const MAX_TEXT = 20_000;
export const MAX_RETRIES = 2;
export const DEFAULT_MODEL = 'claude-sonnet-5-5';
// Recommended defaults, all set by environment variables: 200 requests a day for the whole server, 20 a day and 5 a minute for one account.
const DEFAULT_DAILY = 200;
const DEFAULT_USER_DAILY = 20;
const DEFAULT_USER_PER_MINUTE = 5;
const DEFAULT_MAX_INPUT = 8000;
const DEFAULT_MAX_OUTPUT = 2048;
const DEFAULT_IMAGE_MB = 5;
const RATE_LIMIT = 6;
const RATE_WINDOW_MS = 60_000;
const LANGS = ['ru', 'en'];
const MAX_REFERENCE = 60_000;

// The first bytes of a real picture of each kind: the declared type must match the content.
const SIGNATURES = {
  'image/png': (bytes) => bytes.length > 8 && bytes[0] === 0x89 && bytes.subarray(1, 4).toString('latin1') === 'PNG',
  'image/jpeg': (bytes) => bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
  'image/webp': (bytes) => bytes.length > 12 && bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP',
  'image/gif': (bytes) => bytes.length > 6 && /^GIF8[79]a$/.test(bytes.subarray(0, 6).toString('latin1')),
  ...VISION_SIGNATURES,
};

const positive = (value, fallback) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : fallback;
};

const TASKS = {
  idea: 'Turn the description of the user into a diagram. Choose the most fitting notation unless one is named.',
  code: 'Convert the given code (Mermaid, PlantUML, Graphviz DOT, or plain text) into DSLKit code. Keep every element and link that DSLKit can express.',
  image: VISION_TASK,
};

export const buildSystemPrompt = (reference, lang) => {
  const notations = listNotations('en')
    .map((item) => `- ${item.header}  (${item.name})`)
    .join('\n');
  return [
    'You write diagrams in DSLKit, a text language for diagrams. You answer with DSLKit code ONLY: no explanation, no Markdown fence, no comments about the work.',
    'The first line is the header `diagram <notation> ["Title"]` (UML adds the kind: `diagram uml class "Shop"`). One line is one element or one link.',
    `Use only these notations:\n${notations}`,
    `Write the labels in ${lang === 'en' ? 'English' : 'Russian'} unless the input uses another language. Identifiers may be Latin or Cyrillic letters, digits, "_" and "-"; labels go in double quotes.`,
    'Every link must point to declared elements. Give every diagram a start and an end where the notation has them.',
    `Language reference:\n${reference.slice(0, MAX_REFERENCE)}`,
    TOPIC_FRAME,
  ].join('\n\n');
};

// The code of the model's answer: a fenced block when there is one, the whole text otherwise.
export const extractCode = (text) => {
  const fenced = /```[\w-]*\r?\n([\s\S]*?)```/.exec(text);
  return (fenced ? fenced[1] : text).trim();
};

// The answer is checked by the parser with the rules of the registry in the mode of the page (strict by default).
const problemsOf = (code, lang, checkMode = 'strict') => {
  const model = parseDiagram(code, CHECK_MODES[checkMode]);
  const problems = model.problems.map((item) => ({ line: item.line, severity: item.severity, code: item.code, message: formatProblem(item, lang) }));
  return { notation: model.notation ?? null, problems, errors: problems.filter((item) => item.severity === 'error') };
};

const json = (res, status, body, headers = {}) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify(body));
  return true;
};
const fail = (res, status, code, message, extra = {}, headers) => json(res, status, { error: { code, message }, ...extra }, headers);

// Reads the body up to a limit; a bigger body ends the read with status 413.
const readBody = (req, limit) =>
  new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) return reject(Object.assign(new Error('too large'), { status: 413 }));
      return chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });

// Who may call the proxy: a page served from this server (127.0.0.1, localhost or [::1] with the port the server listens on)
// and the hosts named in AI_ALLOWED_HOSTS (a comma list of host:port, for a real deployment). Compared by strict equality of the
// whole header, never by a substring or a pattern, so "localhost.evil.com" or a DNS-rebinding name cannot pass.
export const allowedHosts = (port, extra = '') =>
  new Set(
    [`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`, ...String(extra).split(',')]
      .map((item) => item.trim().toLowerCase())
      .filter((item) => item !== ''),
  );
export const originAllowed = (req, hosts) => {
  const host = req.headers?.host;
  if (typeof host !== 'string' || !hosts.has(host.toLowerCase())) return false;
  const { origin } = req.headers;
  if (origin === undefined) return true;
  return typeof origin === 'string' && [...hosts].some((item) => origin.toLowerCase() === `http://${item}` || origin.toLowerCase() === `https://${item}`);
};

const LOOPBACK = /^(::1|(::ffff:)?127\.\d+\.\d+\.\d+)$/;
// The owner working on this computer: the connection, the Host and the missing proxy headers all say so. Anything else is public.
export const isLocal = (req) =>
  LOOPBACK.test(req.socket?.remoteAddress ?? '') &&
  req.headers['x-forwarded-for'] === undefined &&
  req.headers.forwarded === undefined &&
  originAllowed(req, allowedHosts(req.socket.localPort));
const SPENDING = new Set(['/api/ai/generate', '/api/ai/clarify', '/api/ai/chat', '/api/ai/explain']);

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

// The handler keeps its own counters, so a test (or a second server) never shares the limits of another.
// `authorize` names the account behind a request (or null); without it only this computer may spend the key.
// `quotaFor(user)` gives `{plan, aiPerDay, aiPerMinute}`; the limits of a Pro account replace the defaults.
// `usage.take(user, limit)` keeps the requests of each account per day in the database (see server/src/ai-usage.js); without it only the limits in memory apply.
// A request is counted right before the provider is called, and `usage.refund(user, day)` gives it back when the provider did not answer.
// The modes that need only the shared quota and limits.
const QUOTA_MODES = { '/api/ai/explain': handleExplain, '/api/ai/translate': handleTranslate };

export const createAiHandler = ({
  env = process.env,
  fetchImpl = globalThis.fetch,
  now = Date.now,
  readReference,
  authorize,
  confirmed,
  usage,
  spend = createMemorySpend(),
  warn = console.warn,
  quotaFor,
} = {}) => {
  const hits = new Map();
  const day = { key: '', count: 0 };
  const refunds = { key: '', counts: new Map() };
  // Built in memory from the notations: no file content ever goes into the request to the provider.
  const reference = readReference ?? (() => buildReference('en'));
  const clean = (value) => (typeof value === 'string' ? value.trim() : '');
  const settings = () => {
    const provider = clean(env.AI_PROVIDER).toLowerCase() || 'anthropic';
    const openai = provider === 'openai';
    const key = clean(openai ? env.AI_API_KEY : env.ANTHROPIC_API_KEY);
    const baseUrl = clean(env.AI_BASE_URL);
    const model = clean(env.AI_MODEL) || (openai ? '' : DEFAULT_MODEL);
    const ready = PROVIDERS.includes(provider) && key !== '' && model !== '' && (!openai || checkBaseUrl(baseUrl));
    return {
      provider,
      key: ready ? key : '',
      baseUrl,
      model,
      daily: positive(env.AI_DAILY_LIMIT, DEFAULT_DAILY),
      userDaily: positive(env.AI_USER_DAILY_LIMIT, DEFAULT_USER_DAILY),
      userPerMinute: positive(env.AI_USER_PER_MINUTE, DEFAULT_USER_PER_MINUTE),
      maxInput: positive(env.AI_MAX_INPUT_CHARS, DEFAULT_MAX_INPUT),
      maxTokens: positive(env.AI_MAX_OUTPUT_TOKENS, DEFAULT_MAX_OUTPUT),
      imageBytes: positive(env.AI_MAX_IMAGE_MB, DEFAULT_IMAGE_MB) * 1024 * 1024,
      budget: Math.round(positive(env.AI_MONTHLY_BUDGET_USD, DEFAULT_BUDGET_USD) * 1_000_000),
      prices: { input: positive(env.AI_PRICE_INPUT_USD, DEFAULT_PRICE_IN), output: positive(env.AI_PRICE_OUTPUT_USD, DEFAULT_PRICE_OUT) },
    };
  };

  // A sliding window per address: the times of the latest requests are kept, the old ones are forgotten.
  const rateLimited = (ip, max = RATE_LIMIT) => {
    const time = now();
    const recent = (hits.get(ip) ?? []).filter((at) => time - at < RATE_WINDOW_MS);
    if (recent.length >= max) {
      hits.set(ip, recent);
      return Math.ceil((RATE_WINDOW_MS - (time - recent[0])) / 1000);
    }
    hits.set(ip, [...recent, time]);
    // Addresses that stopped calling are forgotten, so the map does not grow with every visitor.
    if (hits.size > 1000) for (const [key, list] of hits) if (list.every((at) => time - at >= RATE_WINDOW_MS)) hits.delete(key);
    return 0;
  };
  // What the user needs to know about the daily limit: how many requests a day and when the count starts again (00:00 UTC).
  const dayInfo = (limit) => {
    const time = new Date(now());
    return { limit, resetAt: new Date(Date.UTC(time.getUTCFullYear(), time.getUTCMonth(), time.getUTCDate() + 1)).toISOString() };
  };
  const dayExhausted = (limit) => {
    const key = new Date(now()).toISOString().slice(0, 10);
    if (day.key !== key) Object.assign(day, { key, count: 0 });
    if (day.count >= limit) return true;
    day.count += 1;
    return false;
  };

  const costOf = (body, config) => costMicro(tokensOf(body) ?? { input: WORST_INPUT_TOKENS, output: config.maxTokens }, config.prices);
  // One warning to the log when a month passes 80% of its money.
  const warned = { month: '' };
  const warnAt = (month, spent, limit) => {
    if (spent < limit * WARN_SHARE || warned.month === month) return;
    warned.month = month;
    warn(`AI budget: ${Math.round((spent / limit) * 100)}% of the month ${month} is used (${(spent / 1e6).toFixed(2)} of ${(limit / 1e6).toFixed(2)} USD)`);
  };

  // Counts one provider request of an account. `refused` is the answer of the store when the day is used up;
  // `settle` gives the request back unless the provider answered. An account gets back at most `limit` requests a day,
  // so failures made on purpose cannot call the provider without end.
  const meter = (user, limit) => {
    let taken = null;
    let answered = false;
    let reserved = null;
    let cost = 0;
    return {
      // Takes the worst case of this request from the money of the month; answers the refusal or null.
      async reserve(config) {
        const month = monthOf(now());
        const amount = worstCase(config) * (MAX_RETRIES + 1);
        const result = await spend.reserve(month, amount, config.budget);
        if (!result.ok) return { resetAt: monthEnd(now()) };
        reserved = { month, amount, limit: config.budget };
        return null;
      },
      async charge() {
        if (!usage || user === null) return null;
        const used = await usage.take(user, limit);
        if (!used.ok) return used;
        taken = used;
        return null;
      },
      ask: (config, system, messages) =>
        createAsk({
          ...config,
          fetchImpl: async (url, options) => {
            const answer = await fetchImpl(url, options);
            answered ||= answer.ok;
            if (!answer.ok) return answer;
            // The real cost comes from the tokens of the answer; an answer without them is counted at its worst case.
            return {
              ok: true,
              status: answer.status,
              json: async () => {
                const body = await answer.json();
                cost += costOf(body, config);
                return body;
              },
            };
          },
        })(system, messages),
      async settle() {
        if (reserved !== null) {
          const { month, amount, limit } = reserved;
          reserved = null;
          // The reservation is replaced by the real cost; a failing store only keeps the reservation, which is the safe side.
          await spend
            .adjust(month, cost - amount)
            .then((spent) => warnAt(month, spent, limit))
            .catch(() => {});
        }
        if (taken === null || answered) return;
        if (refunds.key !== taken.day) {
          refunds.key = taken.day;
          refunds.counts.clear();
        }
        const given = refunds.counts.get(user) ?? 0;
        if (given >= limit) return;
        refunds.counts.set(user, given + 1);
        // The answer is already sent; a failing store only leaves the request counted.
        await usage.refund(user, taken.day).catch(() => {});
      },
    };
  };
  // The limit of the whole server, then the limit of the account. Answers the request and is true when one of them is used up.
  const exhausted = async (res, config, quota) => {
    const over = await quota.reserve(config);
    if (over) return fail(res, 429, 'budget-exhausted', budgetMessage, { resetAt: over.resetAt });
    if (dayExhausted(config.daily)) {
      await quota.settle();
      return fail(res, 429, 'daily-limit', 'The daily limit of AI requests is used up', dayInfo(config.daily));
    }
    const refused = await quota.charge();
    if (!refused) return false;
    day.count -= 1;
    await quota.settle();
    return fail(res, 429, 'user-daily-limit', 'Your daily limit of AI requests is used up', { limit: refused.limit, resetAt: refused.resetAt });
  };

  const firstMessage = ({ mode, text, notation, image, mediaType }) => {
    const parts = [];
    if (mode === 'image') parts.push(visionBlock(mediaType, image));
    const wanted = notation ? `Notation: ${notation}.\n` : '';
    parts.push({ type: 'text', text: `${TASKS[mode]}\n${wanted}${text ? `\nInput:\n${text}` : ''}` });
    return { role: 'user', content: parts };
  };

  const generate = async (ask, settingsNow, input, lang) => {
    const base = buildSystemPrompt(safeReference(), lang);
    // The rules of the notation come from the registry: from the named notation at once, from the detected one on the next attempt.
    const systemFor = (key) => (key ? `${base}\n\n${registryPrompt({ key, mode: input.checkMode, lang })}` : base);
    const messages = [firstMessage(input)];
    let key = input.notation;
    let result = null;
    for (let attempt = 1; attempt <= MAX_RETRIES + 1; attempt += 1) {
      const text = await ask(settingsNow, systemFor(key), messages);
      const code = extractCode(text);
      result = { code, attempts: attempt, ...problemsOf(code, lang, input.checkMode) };
      key = result.notation ?? key;
      visionIssues(result, input.mode).forEach((item) => {
        result.problems.push(item);
        result.errors.push(item);
      });
      if (result.errors.length === 0) return result;
      messages.push(
        { role: 'assistant', content: text },
        {
          role: 'user',
          content: retryMessage(result.errors, input.mode),
        },
      );
    }
    return result;
  };
  const safeReference = () => {
    try {
      return reference();
    } catch {
      return '';
    }
  };

  // Validates the body; the answer is { input } or { status, code, message }.
  const check = (body, limits) => {
    if (body === null || typeof body !== 'object' || Array.isArray(body)) return { status: 400, code: 'body', message: 'The body must be a JSON object' };
    if (!MODES.includes(body.mode)) return { status: 400, code: 'mode', message: `The mode must be one of: ${MODES.join(', ')}` };
    if (body.lang !== undefined && !LANGS.includes(body.lang))
      return { status: 400, code: 'lang', message: `The language must be one of: ${LANGS.join(', ')}` };
    if (body.text !== undefined && typeof body.text !== 'string') return { status: 400, code: 'text', message: 'The "text" must be a string' };
    if (body.notation !== undefined && !(typeof body.notation === 'string' && (body.notation === 'auto' || NOTATION_KEYS.includes(body.notation))))
      return { status: 400, code: 'notation', message: 'Unknown notation' };
    if (body.checkMode !== undefined && !Object.hasOwn(CHECK_MODES, body.checkMode))
      return { status: 400, code: 'check-mode', message: `The checkMode must be one of: ${Object.keys(CHECK_MODES).join(', ')}` };
    const text = body.text ?? '';
    const cap = Math.min(MAX_TEXT, limits.maxInput);
    if (text.length > cap) return { status: 413, code: 'too-large', message: `The text is longer than ${cap} characters` };
    const input = { mode: body.mode, text: text.trim(), notation: body.notation === 'auto' ? undefined : body.notation, checkMode: body.checkMode ?? 'strict' };
    if (body.mode !== 'image') {
      if (input.text === '') return { status: 400, code: 'text', message: 'The "text" is required' };
      return { input };
    }
    if (!Object.hasOwn(IMAGE_TYPES, body.mediaType)) return { status: 415, code: 'media-type', message: 'Use a png, jpeg, webp or gif picture' };
    if (typeof body.image !== 'string' || !BASE64.test(body.image)) return { status: 400, code: 'image', message: 'The "image" must be base64 data' };
    const bytes = Buffer.from(body.image, 'base64');
    if (bytes.length > limits.imageBytes) return { status: 413, code: 'image-too-large', message: 'The picture is too large' };
    if (!SIGNATURES[body.mediaType](bytes)) return { status: 415, code: 'media-type', message: 'The file is not the picture it claims to be' };
    return { input: { ...input, image: body.image, mediaType: body.mediaType } };
  };

  const handler = async (req, res) => {
    try {
      const { pathname } = new URL(req.url, 'http://localhost');
      if (pathname !== '/api/ai' && !pathname.startsWith('/api/ai/')) return false;
      if (!originAllowed(req, allowedHosts(req.socket?.localPort, env.AI_ALLOWED_HOSTS)))
        return fail(res, 403, 'origin', 'This address or page is not allowed to use the AI');
      let client = req.socket?.remoteAddress ?? 'unknown';
      let account = null;
      if (SPENDING.has(pathname) && !isLocal(req)) {
        const user = authorize ? await authorize(req) : null;
        if (!user) return fail(res, 401, 'auth', 'Sign in and confirm your email to use the AI / Войдите и подтвердите почту, чтобы пользоваться ИИ');
        // The AI is for accounts whose email address is confirmed; a server without the check (`confirmed`) keeps the old rule.
        if (confirmed && !(await confirmed(user)))
          return fail(res, 403, 'email-not-confirmed', 'Confirm your email to use the AI / Подтвердите почту, чтобы пользоваться ИИ');
        // Behind a proxy every visitor has one address, so the limit follows the account.
        client = `user:${user}`;
        account = user;
      }
      const config = settings();
      // Pro accounts get the limits of their plan; Free keeps the values of the environment.
      const plan = account !== null && quotaFor ? await quotaFor(account) : null;
      if (plan?.plan === 'pro') {
        config.userDaily = plan.aiPerDay;
        config.userPerMinute = plan.aiPerMinute;
      }
      const perMinute = client.startsWith('user:') ? config.userPerMinute : RATE_LIMIT;
      if (pathname === '/api/ai/status') {
        if (req.method !== 'GET') return fail(res, 405, 'method', 'Use GET', {}, { Allow: 'GET' });
        return json(res, 200, { available: config.key !== '', provider: config.provider, model: config.model, maxImageMb: config.imageBytes / 1024 / 1024 });
      }
      const quota = meter(account, config.userDaily);
      const viaQuota = async (handle, extra) => {
        try {
          return await handle({
            req,
            res,
            config,
            ask: quota.ask,
            readBody,
            json,
            fail,
            rateLimited: () => rateLimited(client, perMinute),
            exhausted: () => exhausted(res, config, quota),
            ...extra,
          });
        } finally {
          await quota.settle();
        }
      };
      if (pathname === '/api/ai/clarify') return viaQuota(handleClarify, { system: (lang) => buildSystemPrompt(safeReference(), lang) });
      if (pathname === '/api/ai/chat') return viaQuota(handleChat, {});
      if (Object.hasOwn(QUOTA_MODES, pathname)) return viaQuota(QUOTA_MODES[pathname], {});
      if (pathname !== '/api/ai/generate') return fail(res, 404, 'not-found', `Unknown endpoint ${pathname}`);
      if (req.method !== 'POST') return fail(res, 405, 'method', 'Use POST', {}, { Allow: 'POST' });
      if (config.key === '') return fail(res, 503, 'no-key', 'The AI is not connected: the server has no AI provider key');
      let body;
      try {
        body = JSON.parse(await readBody(req, Math.ceil(config.imageBytes * 1.4) + MAX_TEXT * 4 + 4096));
      } catch (error) {
        if (error.status === 413) return fail(res, 413, 'too-large', 'The request is too large');
        return fail(res, 400, 'json', 'The body is not valid JSON');
      }
      const checked = check(body, config);
      if (checked.input === undefined) return fail(res, checked.status, checked.code, checked.message);
      const wait = rateLimited(client, perMinute);
      if (wait > 0) return fail(res, 429, 'rate-limit', 'Too many requests, try again later', { retryAfter: wait }, { 'Retry-After': String(wait) });
      // A question about something else gets a refusal before any token is spent. Code, pictures and reviews are checked by the parser.
      if (checked.input.mode === 'idea' && !checkTopic(checked.input.text).ok) return fail(res, 422, 'off-topic', refusalText(body.lang ?? 'ru'));
      if (await exhausted(res, config, quota)) return true;
      let result;
      try {
        if (checked.input.mode === 'review') {
          const ask1 = (system, messages) => quota.ask(config, system, messages);
          return json(
            res,
            200,
            await reviewWithAi({ code: checked.input.text, lang: body.lang ?? 'ru', ask: ask1, reference: safeReference(), model: config.model }),
          );
        }
        result = await generate(quota.ask, config, checked.input, body.lang ?? 'ru');
      } catch (error) {
        if (error.code === 'pdf-provider') return fail(res, 415, 'pdf-provider', error.message);
        return fail(res, 502, 'upstream', 'The AI service failed, try again later');
      } finally {
        await quota.settle();
      }
      if (result.errors.length > 0) {
        return fail(res, 422, 'invalid-dsl', 'The AI did not return correct DSLKit code', {
          code: result.code,
          problems: result.problems,
          attempts: result.attempts,
        });
      }
      return json(res, 200, {
        code: result.code,
        notation: result.notation,
        warnings: result.problems.filter((item) => item.severity !== 'error'),
        attempts: result.attempts,
        model: config.model,
      });
    } catch {
      return fail(res, 500, 'internal', 'The request could not be processed');
    }
  };
  // The server uses the same check of the account for its other guarded routes.
  return Object.assign(handler, { authorize });
};

export const handleAi = createAiHandler();
