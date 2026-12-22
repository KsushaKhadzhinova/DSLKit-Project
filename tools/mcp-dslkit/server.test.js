import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { spawn } from 'node:child_process';
import { test } from 'node:test';
import { MAX_LINE, PROTOCOL_VERSIONS, handleLine, handleMessage, serve } from './server.js';

test('initialize answers the version the client asks for, else the newest', async () => {
  const old = await handleMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05' } });
  assert.equal(old.result.protocolVersion, '2024-11-05');
  const other = await handleMessage({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '1999' } });
  assert.equal(other.result.protocolVersion, PROTOCOL_VERSIONS[0]);
  const none = await handleMessage({ jsonrpc: '2.0', id: 3, method: 'initialize' });
  assert.equal(none.result.serverInfo.name, 'dslkit');
});

test('ping, tools/list and tools/call work; a notification gets no answer', async () => {
  assert.deepEqual((await handleMessage({ jsonrpc: '2.0', id: 1, method: 'ping' })).result, {});
  assert.equal((await handleMessage({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).result.tools.length, 7);
  assert.equal(await handleMessage({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
  const called = await handleMessage({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'list_notations' } });
  assert.equal(called.result.content[0].type, 'text');
});

test('wrong requests get JSON-RPC errors', async () => {
  assert.equal((await handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: {} })).error.code, -32602);
  assert.equal((await handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/call' })).error.code, -32602);
  assert.equal((await handleMessage({ jsonrpc: '2.0', id: 1, method: 'resources/list' })).error.code, -32601);
  assert.equal((await handleMessage(null)).error.code, -32600);
  assert.equal((await handleMessage([])).error.code, -32600);
  assert.equal((await handleMessage({ jsonrpc: '2.0', id: 1 })).error.code, -32600);
});

test('handleLine rejects broken and oversized lines', async () => {
  assert.equal((await handleLine('{')).error.code, -32700);
  assert.equal((await handleLine('x'.repeat(MAX_LINE + 1))).error.code, -32600);
  assert.equal((await handleLine('{"jsonrpc":"2.0","id":1,"method":"ping"}')).id, 1);
});

test('a message without jsonrpc "2.0" is an invalid request', async () => {
  assert.equal((await handleLine('{"id":1,"method":"ping"}')).error.code, -32600);
  assert.equal((await handleLine('{"jsonrpc":"1.0","id":1,"method":"ping"}')).error.code, -32600);
  assert.equal((await handleMessage({ id: 1, method: 'ping' })).error.code, -32600);
  assert.equal(await handleMessage({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
});

test('serve reads lines and writes one answer per request', async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  const chunks = [];
  output.on('data', (chunk) => chunks.push(chunk));
  const done = serve(input, output);
  input.write('\n{"jsonrpc":"2.0","id":1,"method":"ping"}\n{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  input.end('{"jsonrpc":"2.0","id":2,"method":"tools/list"}');
  await done;
  const lines = Buffer.concat(chunks).toString().trim().split('\n');
  assert.equal(lines.length, 2);
  assert.deepEqual(lines.map((line) => JSON.parse(line).id).sort(), [1, 2]);
});

test('the command line program speaks MCP over stdio', async () => {
  const child = spawn(process.execPath, [new URL('./cli.js', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')], {
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  let out = '';
  child.stdout.on('data', (chunk) => (out += chunk));
  child.stdin.end('{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_template","arguments":{"notation":"gost"}}}\n');
  await new Promise((resolve) => child.on('close', resolve));
  assert.match(JSON.parse(out).result.content[0].text, /^diagram gost/);
});
