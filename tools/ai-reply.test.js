import assert from 'node:assert/strict';
import { test } from 'node:test';
import { REPLY_LIMITS, REPLY_SCHEMA, normalizeReply, parseReply, systemPrompt } from './ai-reply.js';

const opt = (label, extra = {}) => ({ label, description: `${label} line`, ...extra });

test('the system prompt follows the language and states the rules', () => {
  const en = systemPrompt('en');
  assert.match(en, /Answer in English/);
  assert.match(systemPrompt('ru'), /Answer in Russian/);
  assert.match(systemPrompt('xx'), /Answer in English/);
  assert.match(en, /recommended/);
  assert.match(en, /At most 4 questions/);
  assert.match(en, /not checked/);
});

test('the schema asks for a summary and closes the question shape', () => {
  assert.deepEqual(REPLY_SCHEMA.required, ['summary']);
  assert.equal(REPLY_SCHEMA.properties.questions.maxItems, 4);
  assert.equal(REPLY_SCHEMA.properties.questions.items.properties.options.maxItems, 4);
});

test('a reply without a summary or not an object is refused', () => {
  assert.equal(normalizeReply(null), null);
  assert.equal(normalizeReply([]), null);
  assert.equal(normalizeReply({ summary: '  ' }), null);
});

test('a minimal reply gets safe empty fields', () => {
  const reply = normalizeReply({ summary: ' Done ' });
  assert.deepEqual(reply, {
    summary: 'Done',
    details: '',
    status: { done: [], notDone: [], notChecked: [] },
    questions: [],
    assumptions: [],
    diagram: null,
    nextSteps: [],
  });
});

test('questions: at most 4, 2 to 4 options, the recommended one first and alone, Other always allowed', () => {
  const question = (n, options, extra = {}) => ({ question: `Q${n}`, options, ...extra });
  const reply = normalizeReply({
    summary: 's',
    questions: [
      question(1, [opt('a'), opt('b', { recommended: true }), opt('c', { recommended: true }), opt('d'), opt('e')], { id: 'x', multiple: true }),
      question(2, [opt('only')]),
      question(3, [opt('a'), opt('')]),
      { options: [opt('a'), opt('b')] },
      null,
      question(4, [opt('a'), opt('b')]),
      question(5, [opt('a'), opt('b')]),
      question(6, [opt('a'), opt('b')]),
      question(7, [opt('a'), opt('b')]),
    ],
  });
  assert.equal(reply.questions.length, REPLY_LIMITS.questions);
  const [first, second] = reply.questions;
  assert.equal(first.id, 'x');
  assert.equal(first.multiple, true);
  assert.deepEqual(
    first.options.map((item) => item.label),
    ['b', 'a', 'c', 'd'],
  );
  assert.deepEqual(
    first.options.map((item) => item.recommended),
    [true, false, false, false],
  );
  assert.equal(first.allowOther, true);
  assert.equal(second.id, 'q6');
  assert.equal(second.multiple, false);
  assert.equal(second.options[0].recommended, false);
});

test('status, assumptions, next steps and the diagram are trimmed and limited', () => {
  const reply = normalizeReply({
    summary: 's',
    status: { done: ['a', 5, ''], notChecked: ['n'] },
    assumptions: ['x'],
    nextSteps: ['1', '2', '3', '4'],
    diagram: { changes: ['added A'], source: 'diagram idef0' },
  });
  assert.deepEqual(reply.status, { done: ['a'], notDone: [], notChecked: ['n'] });
  assert.equal(reply.nextSteps.length, 3);
  assert.deepEqual(reply.diagram, { changes: ['added A'], source: 'diagram idef0' });
  assert.equal(normalizeReply({ summary: 's', diagram: { changes: ['x'] } }).diagram, null);
});

test('parseReply reads plain JSON, fenced JSON and JSON after an introduction, and refuses the rest', () => {
  assert.equal(parseReply('{"summary":"a"}').summary, 'a');
  assert.equal(parseReply('```json\n{"summary":"b"}\n```').summary, 'b');
  assert.equal(parseReply('Here you go: {"summary":"c"} thanks').summary, 'c');
  assert.equal(parseReply('no json here'), null);
  assert.equal(parseReply('{"summary": }'), null);
});
