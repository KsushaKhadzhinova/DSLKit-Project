import { formatProblem, parseDiagram } from '../site/js/notations/index.js';
import { RULES, levelOf } from '../site/js/notations/rules.js';
import { checkCode } from '../site/js/utils/diagram-review.js';
import { CHECK_MODES, INJECTION_DEFENCE, dataBlock, leaksPrompt, notationKeyOf, redactClauses, registryPrompt } from './ai-registry.js';
import { TOPIC_FRAME } from './ai-topic.js';

// The mode "explain" of the AI endpoints: the violations of the rules of the registry are found by the parser (never by the model), the model
// explains them in plain words and offers one corrected text. The server drops a text that does not pass the check again, so the button of the page
// never applies something that is worse than the original.
export const EXPLAIN_LIMITS = { body: 60_000, code: 20_000, violations: 12, text: 600, change: 160, changes: 8 };

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

export const checkExplain = (body) => {
  if (!isObject(body)) return { code: 'body', message: 'The body must be a JSON object' };
  if (body.lang !== undefined && !['ru', 'en'].includes(body.lang)) return { code: 'lang', message: 'The language must be ru or en' };
  if (body.mode !== undefined && !Object.hasOwn(CHECK_MODES, body.mode))
    return { code: 'mode', message: `The mode must be one of: ${Object.keys(CHECK_MODES).join(', ')}` };
  if (typeof body.code !== 'string' || body.code.trim() === '') return { code: 'code', message: 'The "code" is required' };
  if (body.code.length > EXPLAIN_LIMITS.code) return { code: 'too-large', message: `The code is longer than ${EXPLAIN_LIMITS.code} characters` };
  return null;
};

// The violations of registered rules in a code, in the order of the lines. A clause is named only for a rule with verified:true.
export const violationsOf = (code, mode = 'strict', lang = 'en', registry = RULES) => {
  const model = parseDiagram(code, CHECK_MODES[mode]);
  const key = model.notation;
  const language = lang === 'ru' ? 'ru' : 'en';
  return model.problems
    .filter((item) => item.severity !== 'info' && registry.has(item.code))
    .map((item) => {
      const rule = registry.get(item.code);
      const { source } = rule;
      return {
        rule: rule.id,
        line: item.line,
        level: levelOf(rule, key, CHECK_MODES[mode]),
        message: formatProblem(item, language),
        fix: rule.fix[language],
        origin: source.origin,
        source: source.verified ? [source.doc, source.clause].filter(Boolean).join(', ') : null,
      };
    })
    .sort((a, b) => a.line - b.line)
    .slice(0, EXPLAIN_LIMITS.violations);
};

export const explainSystem = ({ code, mode, lang, notation }) =>
  [
    'You explain to a beginner why a DSLKit diagram breaks the rules of its notation, and you offer one corrected text.',
    `Answer in ${lang === 'ru' ? 'Russian' : 'English'}, in plain words, one or two sentences per violation, no jargon.`,
    'Answer with JSON ONLY: {"explanations":[{"rule":"rule id from the list","text":"plain explanation"}],"fix":{"changes":["what was changed"],"source":"the WHOLE corrected DSLKit text"}}.',
    'Explain only the violations listed in <violations>; use their rule ids. Name a clause of a standard only when the violation lists it as a source. Omit "fix" when you cannot correct the text safely.',
    'The fix keeps the notation, the meaning and the labels of the original and changes only what the violations need.',
    TOPIC_FRAME,
    registryPrompt({ key: notationKeyOf(code, notation), mode, lang }),
    ...INJECTION_DEFENCE,
  ].join('\n');

export const explainMessages = (code, violations) => [
  {
    role: 'user',
    content: [
      dataBlock('diagram', code),
      dataBlock(
        'violations',
        violations
          .map((item) => `${item.rule} | line ${item.line} | ${item.level} | ${item.message} | rule fix: ${item.fix} | source: ${item.source ?? 'none'}`)
          .join('\n'),
      ),
    ].join('\n\n'),
  },
];

const str = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

export const parseJson = (text) => {
  const body = /```(?:json)?\r?\n([\s\S]*?)```/.exec(text)?.[1] ?? text;
  try {
    return JSON.parse(body.slice(body.indexOf('{'), body.lastIndexOf('}') + 1));
  } catch {
    return null;
  }
};

// The fix is usable only when the same check that the editor runs finds fewer errors (or equal errors and fewer warnings) than in the original.
export const acceptFix = (raw, original) => {
  const source = str(raw?.source, EXPLAIN_LIMITS.code);
  if (source === '' || source === original.trim()) return null;
  const before = checkCode(original);
  const after = checkCode(source);
  const better = after.errors < before.errors || (after.errors === before.errors && after.warnings < before.warnings);
  if (!better || after.notation !== before.notation) return null;
  const changes = (Array.isArray(raw.changes) ? raw.changes : [])
    .map((item) => str(item, EXPLAIN_LIMITS.change))
    .filter(Boolean)
    .slice(0, EXPLAIN_LIMITS.changes);
  return { source, changes, errors: after.errors, warnings: after.warnings, before: { errors: before.errors, warnings: before.warnings } };
};

// Every violation gets a text: the one of the model when it is about a listed rule, else the text of the registry. Clauses the registry did not confirm are crossed out.
export const explainResult = (text, { code, violations, lang }) => {
  const data = parseJson(text) ?? {};
  const said = new Map();
  (Array.isArray(data.explanations) ? data.explanations : []).forEach((item) => {
    const rule = str(item?.rule, 80);
    const words = redactClauses(str(item?.text, EXPLAIN_LIMITS.text), lang).text;
    if (words !== '' && !said.has(rule)) said.set(rule, words);
  });
  const explanations = violations.map((item) => ({
    rule: item.rule,
    line: item.line,
    level: item.level,
    text: said.get(item.rule) ?? `${item.message} ${item.fix}`,
    source: item.source,
    ai: said.has(item.rule),
  }));
  const reply = { explanations, fix: acceptFix(data.fix, code) };
  const spoken = { summary: explanations.map((item) => item.text).join('\n'), details: '', diagram: reply.fix && { source: reply.fix.source } };
  return leaksPrompt(spoken) ? null : reply;
};

// ctx: the same as for handleChat in ai-chat.js.
export const handleExplain = async (c) => {
  const { req, res, config } = c;
  if (req.method !== 'POST') return c.fail(res, 405, 'method', 'Use POST', {}, { Allow: 'POST' });
  if (config.key === '') return c.fail(res, 503, 'no-key', 'The AI is not connected: the server has no AI provider key');
  let body;
  try {
    body = JSON.parse(await c.readBody(req, EXPLAIN_LIMITS.body));
  } catch (error) {
    if (error.status === 413) return c.fail(res, 413, 'too-large', 'The request is too large');
    return c.fail(res, 400, 'json', 'The body is not valid JSON');
  }
  const bad = checkExplain(body);
  if (bad) return c.fail(res, bad.code === 'too-large' ? 413 : 400, bad.code, bad.message);
  const wait = c.rateLimited();
  if (wait > 0) return c.fail(res, 429, 'rate-limit', 'Too many requests, try again later', { retryAfter: wait }, { 'Retry-After': String(wait) });
  const lang = body.lang ?? 'en';
  const mode = body.mode ?? 'strict';
  // Nothing to explain: no tokens are spent.
  const violations = violationsOf(body.code, mode, lang);
  if (violations.length === 0) return c.json(res, 200, { explanations: [], fix: null, model: config.model });
  if (await c.exhausted()) return true;
  try {
    const text = await c.ask(config, explainSystem({ code: body.code, mode, lang, notation: body.notation }), explainMessages(body.code, violations));
    const result = explainResult(text, { code: body.code, violations, lang });
    return result === null ? c.fail(res, 502, 'upstream', 'The AI service failed, try again later') : c.json(res, 200, { ...result, model: config.model });
  } catch {
    return c.fail(res, 502, 'upstream', 'The AI service failed, try again later');
  }
};
