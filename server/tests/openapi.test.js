'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startServer } = require('./helpers');
const spec = require('../openapi.json');

// Every route registered in Express, as "METHOD /path/{param}" (routers are all mounted on /api).
function routesOf(stack, prefix, out) {
  for (const layer of stack) {
    if (layer.route) {
      for (const method of Object.keys(layer.route.methods)) out.add(`${method.toUpperCase()} ${prefix}${layer.route.path.replace(/:(\w+)/g, '{$1}')}`);
    } else if (layer.handle?.stack) {
      routesOf(layer.handle.stack, prefix + '/api', out);
    }
  }
  return out;
}

test('openapi.json lists exactly the routes the server registers', async () => {
  const server = await startServer();
  try {
    const actual = routesOf(server.app.router.stack, '', new Set());
    const documented = new Set(Object.entries(spec.paths).flatMap(([p, ops]) => Object.keys(ops).map((m) => `${m.toUpperCase()} ${p}`)));
    assert.deepEqual([...actual].sort(), [...documented].sort());
  } finally {
    await server.close();
  }
});

test('every documented operation has a summary and responses, and every $ref resolves', () => {
  const text = JSON.stringify(spec);
  for (const [, name] of text.matchAll(/#\/components\/schemas\/(\w+)/g)) assert.ok(spec.components.schemas[name], name);
  for (const [path, ops] of Object.entries(spec.paths)) {
    for (const [method, op] of Object.entries(ops)) {
      assert.ok(op.summary && Object.keys(op.responses).length > 0, `${method} ${path}`);
      for (const param of path.matchAll(/\{(\w+)\}/g))
        assert.ok(
          op.parameters?.some((x) => x.in === 'path' && x.name === param[1]),
          `${method} ${path} {${param[1]}}`,
        );
    }
  }
});
