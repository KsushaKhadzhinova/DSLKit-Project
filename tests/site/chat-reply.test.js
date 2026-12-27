import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { renderReply, splitDetails } from '../../site/js/components/chat-reply.js';
import { normalizeReply } from '../../tools/ai-reply.js';

const window = new JSDOM('<!doctype html><html lang="en"><body></body></html>').window;
const { document } = window;
const opt = (label, extra = {}) => ({ label, description: `${label} line`, ...extra });
const reply = (extra = {}) => normalizeReply({ summary: 'Short answer', ...extra });
const q = (sel, root) => root.querySelector(sel);
const qa = (sel, root) => [...root.querySelectorAll(sel)];
const click = (node) => node.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

test('an unknown language falls back to the default one of the site', () => {
  const root = renderReply(document, reply({ nextSteps: ['x'] }), { lang: 'xx' });
  assert.equal(root.querySelector('[role=group]').getAttribute('aria-label'), 'Дальше');
});

test('splitDetails separates text from fenced code with an optional language', () => {
  assert.deepEqual(splitDetails(''), []);
  assert.deepEqual(splitDetails('plain'), [{ type: 'text', value: 'plain' }]);
  assert.deepEqual(splitDetails('a\n```dsl\nx\n```\nb'), [
    { type: 'text', value: 'a\n' },
    { type: 'code', lang: 'dsl', value: 'x\n' },
    { type: 'text', value: '\nb' },
  ]);
  assert.deepEqual(splitDetails('```one line```'), [{ type: 'code', lang: '', value: 'one line' }]);
  assert.deepEqual(splitDetails('```\ncode\n```'), [{ type: 'code', lang: '', value: 'code\n' }]);
  assert.deepEqual(splitDetails('```a very long first line here\ncode```'), [{ type: 'code', lang: '', value: 'a very long first line here\ncode' }]);
  assert.deepEqual(splitDetails('open ``` never closed'), [{ type: 'text', value: 'open ``` never closed' }]);
});

test('the summary comes first, texts are text and never markup, empty blocks are skipped', () => {
  const root = renderReply(document, reply({ summary: '<b>x</b>', details: 'One\n\n\n\nTwo' }));
  assert.equal(root.firstChild.textContent, '<b>x</b>');
  assert.equal(root.querySelector('b'), null);
  assert.deepEqual(
    qa('.chat-reply__text', root).map((p) => p.textContent),
    ['One', 'Two'],
  );
  assert.equal(qa('.chat-reply__text', renderReply(document, reply({ details: '\n\n a \n\n' }))).length, 1);
});

test('a block of code shows its language and copies through the given clipboard', async () => {
  const written = [];
  const clipboard = { writeText: async (text) => written.push(text) };
  const root = renderReply(document, reply({ details: '```dsl\ndiagram dfd\n```' }), { lang: 'ru', clipboard });
  assert.equal(q('figcaption', root).firstChild.textContent, 'dsl');
  const button = q('figcaption button', root);
  assert.equal(button.textContent, 'Копировать');
  click(button);
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.deepEqual(written, ['diagram dfd']);
  assert.equal(button.textContent, 'Скопировано');
  const noClipboard = renderReply(document, reply({ details: '```\nx\n```' }));
  click(q('figcaption button', noClipboard));
  assert.equal(q('figcaption button', noClipboard).textContent, 'Copy');
});

test('status lists and assumptions appear in the language, empty lists do not', () => {
  const root = renderReply(document, reply({ status: { done: ['a'], notChecked: ['c'] }, assumptions: ['d'] }), { lang: 'ru' });
  assert.deepEqual(
    qa('h4', root).map((h) => h.textContent),
    ['Принято по умолчанию', 'Сделано', 'Не проверено'],
  );
  assert.equal(qa('h4', renderReply(document, reply())).length, 0);
  assert.equal(qa('h4', renderReply(document, reply({ status: { notDone: ['n'] } })))[0].textContent, 'Not done');
});

test('a diagram change lists what changes, applies and undoes through events', () => {
  const root = renderReply(document, reply({ diagram: { changes: ['added A'], source: 'diagram dfd' } }));
  const events = [];
  root.addEventListener('chat-apply', (event) => events.push(['apply', event.detail.source]));
  root.addEventListener('chat-undo', () => events.push(['undo']));
  const [apply, undo] = qa('.chat-reply__actions button', root);
  assert.equal(undo.disabled, true);
  click(apply);
  assert.equal(apply.disabled, true);
  assert.equal(undo.disabled, false);
  click(undo);
  assert.equal(apply.disabled, false);
  assert.deepEqual(events, [['apply', 'diagram dfd'], ['undo']]);
  assert.equal(q('.chat-reply__actions', renderReply(document, reply())), null);
});

test('question cards: recommended first with a badge, Other with free text, single and multiple choice', () => {
  const answers = [];
  const root = renderReply(
    document,
    reply({
      questions: [
        { id: 'one', question: 'Pick one', options: [opt('A'), opt('B', { recommended: true })] },
        { id: 'many', question: 'Pick some', multiple: true, options: [opt('X'), opt('Y'), opt('Z')] },
      ],
    }),
    { onAnswer: (list) => answers.push(list) },
  );
  const sets = qa('fieldset', root);
  assert.equal(sets.length, 2);
  assert.match(qa('label', sets[0])[0].textContent, /^1\. B/);
  assert.equal(qa('strong', sets[0])[0].textContent, 'Recommended');
  assert.equal(qa('strong', root).length, 1);
  assert.equal(qa('input[type=radio]', sets[0]).length, 3);
  assert.equal(qa('input[type=checkbox]', sets[1]).length, 4);
  const free = qa('input[type=text]', sets[0])[0];
  assert.equal(free.getAttribute('aria-label'), 'Your own answer');
  const form = q('form', root);
  const submit = () => form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  submit();
  assert.deepEqual(answers.at(-1), []);
  free.value = ' my own ';
  free.dispatchEvent(new window.Event('input'));
  qa('input[type=checkbox]', sets[1])[0].checked = true;
  qa('input[type=checkbox]', sets[1])[1].checked = true;
  submit();
  assert.deepEqual(answers.at(-1), [
    { id: 'one', question: 'Pick one', answer: 'my own' },
    { id: 'many', question: 'Pick some', answer: 'X; Y' },
  ]);
  free.value = '';
  free.dispatchEvent(new window.Event('input'));
  qa('input[type=radio]', sets[0])[1].checked = true;
  qa('input[type=radio]', sets[0])[2].checked = true;
  submit();
  assert.deepEqual(
    answers.at(-1).map((item) => item.id),
    ['many'],
  );
  const quiet = renderReply(document, reply({ questions: [{ question: 'Q', options: [opt('A'), opt('B')] }] }));
  q('form', quiet).dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
});

test('the keys 1 to 4 pick an option of the card, a digit with no option or inside the text field does nothing', () => {
  const root = renderReply(
    document,
    reply({
      questions: [
        { id: 'k', question: 'Q', options: [opt('A'), opt('B')] },
        { id: 'm', question: 'M', multiple: true, options: [opt('A'), opt('B')] },
      ],
    }),
  );
  const [single, multi] = qa('fieldset', root);
  const key = (target, value) => {
    const event = new window.KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  };
  assert.equal(key(single, '2'), true);
  assert.equal(qa('input', single)[1].checked, true);
  assert.equal(key(single, '4'), false);
  assert.equal(key(single, 'a'), false);
  assert.equal(key(qa('input[type=text]', single)[0], '1'), false);
  assert.equal(key(multi, '1'), true);
  assert.equal(qa('input', multi)[0].checked, true);
  key(multi, '1');
  assert.equal(qa('input', multi)[0].checked, false);
});

test('next-step chips are buttons in a labelled group and report their text', () => {
  const picked = [];
  const root = renderReply(document, reply({ nextSteps: ['Validate', 'Export'] }), { lang: 'ru', onChip: (text) => picked.push(text) });
  const group = q('[role=group]', root);
  assert.equal(group.getAttribute('aria-label'), 'Дальше');
  click(qa('button', group)[1]);
  assert.deepEqual(picked, ['Export']);
  assert.equal(q('[role=group]', renderReply(document, reply())), null);
  click(qa('button', renderReply(document, reply({ nextSteps: ['x'] })))[0]);
});
