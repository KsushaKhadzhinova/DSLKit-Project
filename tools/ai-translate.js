import { checkCode } from '../site/js/utils/diagram-review.js';
import { INJECTION_DEFENCE, dataBlock, leaksPrompt, notationKeyOf, registryPrompt } from './ai-registry.js';
import { parseJson } from './ai-explain.js';
import { TOPIC_FRAME } from './ai-topic.js';

// The mode "translate" of the AI endpoints: the labels and the titles in the quotes of a diagram text are translated between Russian and English. The keywords,
// the identifiers and the arrows of the DSL are never given to the model to change: the server compares the text without the quoted parts with the original
// and drops an answer that differs. The page shows the pairs "was, became" and applies the text only after a click of the user.
export const TRANSLATE_LIMITS = { body: 60_000, code: 20_000, changes: 200, label: 300 };

const QUOTED = /"[^"\n]*"/g;
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

export const checkTranslate = (body) => {
  if (!isObject(body)) return { code: 'body', message: 'The body must be a JSON object' };
  if (!['ru', 'en'].includes(body.to)) return { code: 'to', message: 'The target language "to" must be ru or en' };
  if (typeof body.code !== 'string' || body.code.trim() === '') return { code: 'code', message: 'The "code" is required' };
  if (body.code.length > TRANSLATE_LIMITS.code) return { code: 'too-large', message: `The code is longer than ${TRANSLATE_LIMITS.code} characters` };
  return null;
};

export const labelsOf = (code) => code.match(QUOTED) ?? [];
// The text with every quoted part emptied: what the translation must leave as it is.
export const skeletonOf = (code) => code.replace(QUOTED, '""');

export const translateSystem = ({ code, to, notation }) =>
  [
    `You translate the labels and the titles of a DSLKit diagram into ${to === 'ru' ? 'Russian' : 'English'}.`,
    'Translate ONLY the text inside the double quotes. Keep every keyword, identifier, arrow, number, line and the order of the lines exactly as they are.',
    'Keep the quotes. Keep abbreviations, product names and formulas that are not translated in the target language. A label already in the target language stays.',
    'Answer with JSON ONLY: {"source":"the WHOLE DSLKit text with the translated labels"}.',
    TOPIC_FRAME,
    registryPrompt({ key: notationKeyOf(code, notation), mode: 'strict', lang: to }),
    ...INJECTION_DEFENCE,
  ].join('\n');

export const translateMessages = (code) => [{ role: 'user', content: dataBlock('diagram', code) }];

// The translation is usable only when nothing but the quoted parts changed and the check of the editor finds no more errors than in the original.
export const acceptTranslation = (raw, original) => {
  const source = typeof raw?.source === 'string' ? raw.source.trim() : '';
  const base = original.trim();
  if (source === '' || source === base || source.length > TRANSLATE_LIMITS.code) return null;
  if (skeletonOf(source) !== skeletonOf(base)) return null;
  const before = checkCode(base);
  const after = checkCode(source);
  if (after.notation !== before.notation || after.errors > before.errors) return null;
  const from = labelsOf(base);
  const to = labelsOf(source);
  const changes = from
    .map((label, index) => ({ from: label.slice(1, -1), to: to[index].slice(1, -1) }))
    .filter((item) => item.from !== item.to)
    .slice(0, TRANSLATE_LIMITS.changes)
    .map((item) => ({ from: item.from.slice(0, TRANSLATE_LIMITS.label), to: item.to.slice(0, TRANSLATE_LIMITS.label) }));
  return { source, changes, errors: after.errors, warnings: after.warnings };
};

export const translateResult = (text, { code }) => {
  const translation = acceptTranslation(parseJson(text) ?? {}, code);
  const spoken = { summary: '', details: '', diagram: translation && { source: translation.source } };
  return leaksPrompt(spoken) ? null : { translation, reason: translation ? null : 'rejected' };
};

// ctx: the same as for handleChat in ai-chat.js.
export const handleTranslate = async (c) => {
  const { req, res, config } = c;
  if (req.method !== 'POST') return c.fail(res, 405, 'method', 'Use POST', {}, { Allow: 'POST' });
  if (config.key === '') return c.fail(res, 503, 'no-key', 'The AI is not connected: the server has no AI provider key');
  let body;
  try {
    body = JSON.parse(await c.readBody(req, TRANSLATE_LIMITS.body));
  } catch (error) {
    if (error.status === 413) return c.fail(res, 413, 'too-large', 'The request is too large');
    return c.fail(res, 400, 'json', 'The body is not valid JSON');
  }
  const bad = checkTranslate(body);
  if (bad) return c.fail(res, bad.code === 'too-large' ? 413 : 400, bad.code, bad.message);
  const wait = c.rateLimited();
  if (wait > 0) return c.fail(res, 429, 'rate-limit', 'Too many requests, try again later', { retryAfter: wait }, { 'Retry-After': String(wait) });
  // Nothing to translate: no tokens are spent.
  if (labelsOf(body.code).length === 0) return c.json(res, 200, { translation: null, reason: 'no-labels', model: config.model });
  if (await c.exhausted()) return true;
  try {
    const text = await c.ask(config, translateSystem({ code: body.code, to: body.to, notation: body.notation }), translateMessages(body.code));
    const result = translateResult(text, { code: body.code });
    return result === null ? c.fail(res, 502, 'upstream', 'The AI service failed, try again later') : c.json(res, 200, { ...result, model: config.model });
  } catch {
    return c.fail(res, 502, 'upstream', 'The AI service failed, try again later');
  }
};
