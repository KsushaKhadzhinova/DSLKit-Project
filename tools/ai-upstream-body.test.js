import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_ATTACHMENT_CHARS, MAX_BLOCKS, MAX_MESSAGES, MAX_SYSTEM_CHARS, MAX_TEXT_CHARS, buildUpstreamBody, cleanMessages } from './ai-upstream-body.js';

const PNG = { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'iVBORw0KGgo=' } };
const PDF = { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: 'JVBERi0=' } };
const rejects = (system, messages, pattern) => assert.throws(() => buildUpstreamBody(system, messages), pattern);

test('a valid body is copied into new objects', () => {
  const messages = [
    { role: 'user', content: [{ type: 'text', text: 'hi', extra: 1 }, PNG, PDF] },
    { role: 'assistant', content: 'ok' },
  ];
  const body = buildUpstreamBody('S', messages);
  assert.deepEqual(body, {
    system: 'S',
    messages: [
      { role: 'user', content: [{ type: 'text', text: 'hi' }, PNG, PDF] },
      { role: 'assistant', content: 'ok' },
    ],
  });
  assert.notEqual(body.messages[0], messages[0]);
  assert.notEqual(body.messages[0].content[1], PNG);
  assert.deepEqual(cleanMessages([]), []);
});

test('wrong roles are rejected', () => {
  for (const role of ['system', 'tool', '', undefined, 5]) rejects('S', [{ role, content: 'x' }], /role/);
  rejects('S', [null], /role/);
  rejects('S', ['x'], /role/);
});

test('wrong block types and shapes are rejected', () => {
  rejects('S', [{ role: 'user', content: [{ type: 'tool_use', id: 'x' }] }], /block type/);
  rejects('S', [{ role: 'user', content: [null] }], /block/);
  rejects('S', [{ role: 'user', content: [{ type: 'text', text: 5 }] }], /text/);
  rejects('S', [{ role: 'user', content: [{ type: 'image' }] }], /source/);
  rejects('S', [{ role: 'user', content: [{ type: 'image', source: { type: 'url', url: 'http://x' } }] }], /source/);
  rejects('S', [{ role: 'user', content: [{ type: 'image', source: null }] }], /source/);
});

test('wrong media types are rejected', () => {
  const block = (type, media_type) => ({ type, source: { type: 'base64', media_type, data: 'AAAA' } });
  rejects('S', [{ role: 'user', content: [block('image', 'image/svg+xml')] }], /media type/);
  rejects('S', [{ role: 'user', content: [block('image', 'application/pdf')] }], /media type/);
  rejects('S', [{ role: 'user', content: [block('document', 'image/png')] }], /media type/);
});

test('bad or oversized attachments are rejected', () => {
  const image = (data) => [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data } }] }];
  rejects('S', image('not base64!'), /base64/);
  rejects('S', image(''), /size/);
  rejects('S', image(5), /size/);
  rejects('S', image('A'.repeat(MAX_ATTACHMENT_CHARS + 1)), /size/);
});

test('limits on text, system, messages and blocks', () => {
  rejects(5, [], /system/);
  rejects('x'.repeat(MAX_SYSTEM_CHARS + 1), [], /too long/);
  rejects('S', [{ role: 'user', content: 'x'.repeat(MAX_TEXT_CHARS + 1) }], /too long/);
  rejects('S', 'nope', /messages/);
  rejects(
    'S',
    Array.from({ length: MAX_MESSAGES + 1 }, () => ({ role: 'user', content: 'x' })),
    /messages/,
  );
  rejects('S', [{ role: 'user', content: Array.from({ length: MAX_BLOCKS + 1 }, () => ({ type: 'text', text: 'x' })) }], /content/);
  rejects('S', [{ role: 'user', content: [] }], /content/);
  rejects('S', [{ role: 'user', content: 5 }], /content/);
});
