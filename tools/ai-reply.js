import { TOPIC_FRAME } from './ai-topic.js';
// The shape of an answer of the AI chat and the system prompt that asks for it. The model answers with one JSON object (REPLY_SCHEMA);
// normalizeReply makes whatever came back safe for the page: limits, order and the always-present "Other" are enforced here, not trusted to the model.
export const REPLY_LIMITS = { questions: 4, options: 4, minOptions: 2, nextSteps: 3, text: 2000, label: 80, description: 140, change: 160, changes: 12 };

const OPTION = {
  type: 'object',
  properties: {
    label: { type: 'string', maxLength: REPLY_LIMITS.label },
    description: { type: 'string', maxLength: REPLY_LIMITS.description, description: 'One line.' },
    recommended: { type: 'boolean' },
  },
  required: ['label', 'description'],
};

export const REPLY_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string', maxLength: REPLY_LIMITS.text, description: 'The short conclusion, first.' },
    details: {
      type: 'string',
      maxLength: REPLY_LIMITS.text * 4,
      description: 'Markdown: numbered steps for actions, tables for comparisons, fenced code with a language.',
    },
    status: {
      type: 'object',
      properties: {
        done: { type: 'array', items: { type: 'string' } },
        notDone: { type: 'array', items: { type: 'string' } },
        notChecked: { type: 'array', items: { type: 'string' } },
      },
    },
    questions: {
      type: 'array',
      maxItems: REPLY_LIMITS.questions,
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          question: { type: 'string', maxLength: 200 },
          multiple: { type: 'boolean' },
          options: { type: 'array', minItems: REPLY_LIMITS.minOptions, maxItems: REPLY_LIMITS.options, items: OPTION },
        },
        required: ['question', 'options'],
      },
    },
    assumptions: { type: 'array', items: { type: 'string' }, description: 'Defaults chosen instead of asking.' },
    diagram: { type: 'object', properties: { changes: { type: 'array', items: { type: 'string' } }, source: { type: 'string' } } },
    nextSteps: { type: 'array', maxItems: REPLY_LIMITS.nextSteps, items: { type: 'string', maxLength: 60 } },
  },
  required: ['summary'],
};

const NAMES = { ru: 'Russian', en: 'English' };

export const systemPrompt = (lang) =>
  [
    `You are the assistant of DSLKit, an editor of diagrams written as code. Answer in ${NAMES[lang === 'ru' ? 'ru' : 'en']}, briefly and politely, with no filler and no repetition.`,
    'Answer with one JSON object that follows the given schema, and nothing else.',
    'Start with a short conclusion (summary). Put the details after it: numbered steps for actions, a table for a comparison, fenced code blocks with the language named.',
    `Ask a question only when you cannot go on without the answer. Otherwise choose a sensible default and list it in assumptions. At most ${REPLY_LIMITS.questions} questions at once, each with ${REPLY_LIMITS.minOptions} to ${REPLY_LIMITS.options} options of one line; mark the best option recommended and put it first. Do not add an "Other" option: the page always adds it.`,
    'Say plainly what is done, what is not done and what is not checked (status).',
    'When you change the diagram, list what changes in diagram.changes and give the full new text in diagram.source; the user applies or rejects it.',
    `Finish with ${REPLY_LIMITS.nextSteps - 1} to ${REPLY_LIMITS.nextSteps} short next steps (nextSteps).`,
    TOPIC_FRAME,
    'In this chat a refusal is the summary alone, with no questions and no diagram.',
  ].join('\n');

const str = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const strings = (list, max, count) =>
  Array.isArray(list)
    ? list
        .map((item) => str(item, max))
        .filter(Boolean)
        .slice(0, count)
    : [];

const normalizeQuestion = (raw, index) => {
  const options = (Array.isArray(raw?.options) ? raw.options : [])
    .map((item) => ({
      label: str(item?.label, REPLY_LIMITS.label),
      description: str(item?.description, REPLY_LIMITS.description),
      recommended: item?.recommended === true,
    }))
    .filter((item) => item.label !== '')
    .slice(0, REPLY_LIMITS.options);
  const question = str(raw?.question, 200);
  if (question === '' || options.length < REPLY_LIMITS.minOptions) return null;
  // One recommended option, and it comes first.
  const best = options.findIndex((item) => item.recommended);
  options.forEach((item, at) => (item.recommended = at === best));
  if (best > 0) options.unshift(...options.splice(best, 1));
  return { id: str(raw.id, 40) || `q${index + 1}`, question, multiple: raw.multiple === true, options, allowOther: true };
};

// The reply the page shows. Null when the model gave nothing usable (no summary).
export const normalizeReply = (raw) => {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const summary = str(raw.summary, REPLY_LIMITS.text);
  if (summary === '') return null;
  const status = raw.status ?? {};
  const source = str(raw.diagram?.source, 200_000);
  return {
    summary,
    details: str(raw.details, REPLY_LIMITS.text * 4),
    status: { done: strings(status.done, 200, 8), notDone: strings(status.notDone, 200, 8), notChecked: strings(status.notChecked, 200, 8) },
    questions: (Array.isArray(raw.questions) ? raw.questions : []).map(normalizeQuestion).filter(Boolean).slice(0, REPLY_LIMITS.questions),
    assumptions: strings(raw.assumptions, 200, 8),
    diagram: source === '' ? null : { changes: strings(raw.diagram.changes, REPLY_LIMITS.change, REPLY_LIMITS.changes), source },
    nextSteps: strings(raw.nextSteps, 60, REPLY_LIMITS.nextSteps),
  };
};

// The text of the model to a reply: the JSON may come inside a code fence or after a word of introduction.
export const parseReply = (text) => {
  const body = /```(?:json)?\r?\n([\s\S]*?)```/.exec(text)?.[1] ?? text;
  try {
    return normalizeReply(JSON.parse(body.slice(body.indexOf('{'), body.lastIndexOf('}') + 1)));
  } catch {
    return null;
  }
};
