// Builds the part of an AI request that goes to the provider (system prompt and messages) from checked primitives.
// Nothing from the caller is passed on as it is: every field is copied into a new object after a check, so a wrong
// role, an unknown block type or an oversized attachment stops here and never reaches the network.
export const MAX_SYSTEM_CHARS = 200_000;
export const MAX_MESSAGES = 100;
export const MAX_BLOCKS = 32;
export const MAX_TEXT_CHARS = 200_000;
export const MAX_ATTACHMENT_CHARS = 48 * 1024 * 1024;

const ROLES = new Set(['user', 'assistant']);
const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

const bad = (reason) => Object.assign(new Error(`invalid upstream body: ${reason}`), { code: 'upstream-body' });

const cleanText = (value, max, reason) => {
  if (typeof value !== 'string') throw bad(reason);
  if (value.length > max) throw bad(`${reason} too long`);
  return String(value);
};

const cleanData = (value) => {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_ATTACHMENT_CHARS) throw bad('attachment size');
  if (!BASE64.test(value)) throw bad('attachment is not base64');
  return String(value);
};

const cleanBlock = (block) => {
  if (block === null || typeof block !== 'object') throw bad('block');
  if (block.type === 'text') return { type: 'text', text: cleanText(block.text, MAX_TEXT_CHARS, 'text') };
  if (block.type !== 'image' && block.type !== 'document') throw bad('block type');
  const source = block.source;
  if (source === null || typeof source !== 'object' || source.type !== 'base64') throw bad('source');
  const allowed = block.type === 'image' ? IMAGE_TYPES.has(source.media_type) : source.media_type === 'application/pdf';
  if (!allowed) throw bad('media type');
  return { type: block.type, source: { type: 'base64', media_type: String(source.media_type), data: cleanData(source.data) } };
};

export const cleanSystem = (system) => cleanText(system, MAX_SYSTEM_CHARS, 'system');

export const cleanMessages = (messages) => {
  if (!Array.isArray(messages) || messages.length > MAX_MESSAGES) throw bad('messages');
  return messages.map((message) => {
    if (message === null || typeof message !== 'object' || !ROLES.has(message.role)) throw bad('role');
    const role = String(message.role);
    if (typeof message.content === 'string') return { role, content: cleanText(message.content, MAX_TEXT_CHARS, 'content') };
    if (!Array.isArray(message.content) || message.content.length === 0 || message.content.length > MAX_BLOCKS) throw bad('content');
    return { role, content: message.content.map(cleanBlock) };
  });
};

// The checked pair, ready for any provider.
export const buildUpstreamBody = (system, messages) => ({ system: cleanSystem(system), messages: cleanMessages(messages) });
