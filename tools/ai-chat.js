import { buildUpstreamBody } from './ai-upstream-body.js';
import { parseReply, systemPrompt } from './ai-reply.js';
import { checkTopic, refusalReply, replyOnTopic } from './ai-topic.js';

// The mode "chat" of the AI endpoints: one turn of a conversation. The page sends the message, the current diagram, the problems of the panel
// and the earlier turns; the answer is a reply in the shape of ai-reply.js (summary, question cards, status, diagram changes, next steps).
export const CHAT_LIMITS = { body: 120_000, message: 4000, code: 20_000, problems: 20, problem: 300, history: 10, turn: 4000 };
const ROLES = ['user', 'assistant'];

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const checkCode = (code) => {
  if (code === undefined) return null;
  if (typeof code === 'string' && code.length <= CHAT_LIMITS.code) return null;
  return {
    code: code?.length > CHAT_LIMITS.code ? 'too-large' : 'code',
    message: `The "code" must be a text of at most ${CHAT_LIMITS.code} characters`,
  };
};

const checkProblems = (problems) => {
  if (problems === undefined) return null;
  const fine = Array.isArray(problems) && problems.length <= CHAT_LIMITS.problems && problems.every((item) => typeof item === 'string');
  return fine ? null : { code: 'problems', message: `The "problems" must be a list of at most ${CHAT_LIMITS.problems} texts` };
};

const checkHistory = (history) => {
  if (history === undefined) return null;
  const fine =
    Array.isArray(history) &&
    history.length <= CHAT_LIMITS.history &&
    history.every((turn) => isObject(turn) && ROLES.includes(turn.role) && typeof turn.content === 'string' && turn.content.length <= CHAT_LIMITS.turn);
  return fine ? null : { code: 'history', message: `The "history" must be at most ${CHAT_LIMITS.history} turns of user and assistant texts` };
};

// The message of the body is checked here; the answer is null or { code, message }.
export const checkChat = (body) => {
  if (!isObject(body)) return { code: 'body', message: 'The body must be a JSON object' };
  if (body.lang !== undefined && !['ru', 'en'].includes(body.lang)) return { code: 'lang', message: 'The language must be ru or en' };
  if (typeof body.message !== 'string' || body.message.trim() === '') return { code: 'message', message: 'The "message" is required' };
  if (body.message.length > CHAT_LIMITS.message) return { code: 'too-large', message: `The message is longer than ${CHAT_LIMITS.message} characters` };
  return checkCode(body.code) ?? checkProblems(body.problems) ?? checkHistory(body.history);
};

// The turns for the provider: the earlier turns, then the message with the diagram and the problems as data to work on.
export const chatMessages = (body) => {
  const parts = [body.message.trim()];
  if (typeof body.code === 'string' && body.code.trim() !== '') parts.push(`Current diagram:\n${body.code}`);
  const problems = (body.problems ?? []).map((item) => item.slice(0, CHAT_LIMITS.problem));
  if (problems.length > 0) parts.push(`Problems of the panel:\n${problems.join('\n')}`);
  return [...(body.history ?? []).map(({ role, content }) => ({ role, content })), { role: 'user', content: parts.join('\n\n') }];
};

// A model that did not follow the JSON shape still gets heard: its text becomes the summary, without cards.
export const replyOf = (text) =>
  parseReply(text) ?? {
    summary: text.trim().slice(0, 2000) || '…',
    details: '',
    status: { done: [], notDone: [], notChecked: [] },
    questions: [],
    assumptions: [],
    diagram: null,
    nextSteps: [],
  };

// A lone question outside a talk about a diagram, and any attempt to change the rules, is refused before the model is called.
const questionOnTopic = (body) => {
  const context = (body.code ?? '').trim() !== '' || (body.history ?? []).length > 0;
  return checkTopic(body.message, { neutral: context }).ok;
};

// ctx: { req, res, config, ask, readBody, json, fail, rateLimited, exhausted } from the handler of ai-api.js.
export const handleChat = async (c) => {
  const { req, res, config } = c;
  if (req.method !== 'POST') return c.fail(res, 405, 'method', 'Use POST', {}, { Allow: 'POST' });
  if (config.key === '') return c.fail(res, 503, 'no-key', 'The AI is not connected: the server has no AI provider key');
  let body;
  try {
    body = JSON.parse(await c.readBody(req, CHAT_LIMITS.body));
  } catch (error) {
    if (error.status === 413) return c.fail(res, 413, 'too-large', 'The request is too large');
    return c.fail(res, 400, 'json', 'The body is not valid JSON');
  }
  const bad = checkChat(body);
  if (bad) return c.fail(res, bad.code === 'too-large' ? 413 : 400, bad.code, bad.message);
  const wait = c.rateLimited();
  if (wait > 0) return c.fail(res, 429, 'rate-limit', 'Too many requests, try again later', { retryAfter: wait }, { 'Retry-After': String(wait) });
  // Before the model: a question about something else is refused for free. After it: a reply that is not about diagrams is replaced.
  const lang = body.lang ?? 'en';
  if (!questionOnTopic(body)) return c.json(res, 200, { reply: refusalReply(lang), model: config.model, refused: true });
  if (await c.exhausted()) return true;
  try {
    const upstream = buildUpstreamBody(systemPrompt(lang), chatMessages(body));
    const text = await c.ask(config, upstream.system, upstream.messages);
    const reply = replyOf(text);
    return replyOnTopic(reply)
      ? c.json(res, 200, { reply, model: config.model })
      : c.json(res, 200, { reply: refusalReply(lang), model: config.model, refused: true });
  } catch {
    return c.fail(res, 502, 'upstream', 'The AI service failed, try again later');
  }
};
