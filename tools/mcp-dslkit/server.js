import { createInterface } from 'node:readline';
import { TOOL_LIST, callTool } from './tools.js';

// A small MCP server (stdio, JSON-RPC 2.0, one message per line). It needs no outside package: it speaks the part of the protocol that tools need.
export const SERVER_INFO = { name: 'dslkit', version: '1.0.0' };
export const PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
// A line longer than this is dropped: the biggest source is 100 000 characters, a few times that in JSON escapes.
export const MAX_LINE = 800_000;

const reply = (id, result) => ({ jsonrpc: '2.0', id, result });
const error = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

// Answers one message. A notification (no id) gets no answer.
export const handleMessage = async (message) => {
  if (message === null || typeof message !== 'object' || Array.isArray(message) || typeof message.method !== 'string' || message.jsonrpc !== '2.0')
    return error(null, -32600, 'Invalid request: jsonrpc must be "2.0"');
  const { id, method, params } = message;
  const isNotification = id === undefined;
  if (isNotification) return null;
  if (method === 'initialize') {
    const asked = params?.protocolVersion;
    return reply(id, {
      protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
      capabilities: { tools: {} },
      serverInfo: SERVER_INFO,
      instructions:
        'Tools for DSLKit diagrams as code: list_notations, get_template, parse, validate, render, explain_rule, convert, export, editor_link. Start with get_template, then validate.',
    });
  }
  if (method === 'ping') return reply(id, {});
  if (method === 'tools/list') return reply(id, { tools: TOOL_LIST });
  if (method === 'tools/call') {
    if (typeof params?.name !== 'string') return error(id, -32602, 'Invalid params: name is required');
    return reply(id, await callTool(params.name, params.arguments));
  }
  return error(id, -32601, `Method not found: ${method}`);
};

export const handleLine = async (line) => {
  if (line.length > MAX_LINE) return error(null, -32600, 'Message too long');
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return error(null, -32700, 'Parse error');
  }
  return handleMessage(message);
};

// Reads lines from `input` and writes answers to `output`; resolves when the input ends.
export const serve = async (input, output) => {
  const pending = [];
  const lines = createInterface({ input, crlfDelay: Infinity });
  lines.on('line', (line) => {
    if (line.trim() === '') return;
    pending.push(
      handleLine(line).then((answer) => {
        if (answer !== null) output.write(`${JSON.stringify(answer)}\n`);
      }),
    );
  });
  await new Promise((resolve) => lines.on('close', resolve));
  await Promise.all(pending);
};
