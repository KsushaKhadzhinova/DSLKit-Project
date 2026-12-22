// The model of a clarifying question of the AI assistant (T103.2).
// Kinds: `text` (open answer), `yesno`, `choice` (one option), `multi` (several options).
// A `choice` and a `multi` question may allow "other" (a free text instead of the listed options); every question can be skipped.
export const QUESTION_KINDS = ['text', 'yesno', 'choice', 'multi'];
export const MAX_OPTIONS = 8;
export const MAX_QUESTION = 300;
export const MAX_OPTION = 120;
export const OTHER = 'other';
export const ANSWER_SEPARATOR = '; ';

const both = (value) => ({ ru: value, en: value });
const words = (value, limit) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, limit) : '');

// A question written by the model: anything unknown or too poor (a choice with one option) becomes an open question.
export const readQuestion = (raw, id) => {
  const options = [];
  for (const item of Array.isArray(raw.options) ? raw.options : []) {
    const label = words(item, MAX_OPTION);
    if (label !== '' && !options.includes(label)) options.push(label);
  }
  const listed = options.slice(0, MAX_OPTIONS);
  const asked = ['choice', 'multi'].includes(raw.kind) && listed.length >= 2 ? raw.kind : raw.kind === 'yesno' ? 'yesno' : 'text';
  return {
    id,
    kind: asked,
    text: both(words(raw.text, MAX_QUESTION)),
    options: ['choice', 'multi'].includes(asked) ? listed.map((value) => ({ value, label: both(value) })) : [],
    other: ['choice', 'multi'].includes(asked) && raw.other !== false,
    target: { line: 0, id: '' },
    priority: 5,
  };
};

// The chosen options of a `multi` question become one text for the request and back.
export const joinAnswer = (values) =>
  values
    .map((value) => words(value, MAX_OPTION))
    .filter((value) => value !== '')
    .join(ANSWER_SEPARATOR);
export const splitAnswer = (answer) => (answer === '' ? [] : String(answer).split(ANSWER_SEPARATOR));
