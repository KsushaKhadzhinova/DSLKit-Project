import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseDiagram } from '../../site/js/notations/index.js';
import { MAX_COLUMNS, MAX_INPUT, MAX_TABLES } from '../../site/js/utils/reverse-erd.js';
import { openapiToClass, openapiToSequence } from '../../site/js/utils/reverse-openapi-uml.js';

const NL = String.fromCharCode(10);
const src = (...lines) => lines.join(NL);

const YAML = src(
  'openapi: 3.0.0',
  'paths:',
  '  /pets/{id}:',
  '    get:',
  '      parameters:',
  '        - name: id',
  '        - 5',
  '      responses:',
  "        '200':",
  '          description: OK',
  '          content:',
  '            application/json:',
  '              schema:',
  "                $ref: '#/components/schemas/Pet'",
  "        '404':",
  '          description: Not found',
  '    delete:',
  '      responses:',
  "        '204':",
  '          description: Deleted',
  '    put:',
  '      requestBody:',
  '        content:',
  '          application/json:',
  '            schema:',
  "              $ref: '#/components/schemas/Pet'",
  '      responses:',
  "        '200': {}",
  "        '400': 5",
  'components:',
  '  schemas:',
  '    Animal:',
  '      type: object',
  '      properties:',
  '        name:',
  '          type: string',
  '    Pet:',
  '      allOf:',
  "        - $ref: '#/components/schemas/Animal'",
  "        - $ref: '#/components/schemas/Missing'",
  '        - 7',
  '        - type: object',
  '          required: [id]',
  '          properties:',
  '            id:',
  '              type: integer',
  '              format: int64',
  '            owner:',
  "              $ref: '#/components/schemas/Owner'",
  '            tags:',
  '              type: array',
  '              items:',
  "                $ref: '#/components/schemas/Owner'",
  '            ghost:',
  "              $ref: '#/components/schemas/Nowhere'",
  '            list:',
  '              type: array',
  '              items:',
  '                type: string',
  '            plain: 5',
  '            loose: {}',
  '            state:',
  '              type: string',
  '              enum: [a, b]',
  '    Owner:',
  '      type: object',
  '      required: [kind]',
  '      properties:',
  '        kind:',
  '          type: string',
  '    Kind:',
  '      type: string',
  '      enum: [cat, dog]',
  '    Bad: 5',
);

const ok = (result) => {
  assert.equal(result.ok, true);
  assert.deepEqual(parseDiagram(result.code).problems, []);
  return result;
};

test('class: fields, $ref, allOf, enum', () => {
  const result = ok(openapiToClass(YAML, 'en', 'Pets'));
  assert.match(result.code, /^diagram uml class "Pets"/);
  assert.match(result.code, /class Animal \{\n {2}\+ name: string\?\n\}/);
  assert.match(result.code, /\+ id: int64\n/);
  assert.match(result.code, /\+ owner: Owner\?/);
  assert.match(result.code, /\+ tags: Owner\[\]\?/);
  assert.match(result.code, /\+ ghost: Nowhere\?/);
  assert.match(result.code, /\+ list: string\[\]\?/);
  assert.match(result.code, /\+ plain: string\?/);
  assert.match(result.code, /\+ loose: object\?/);
  assert.match(result.code, /\+ state: enum\?/);
  assert.match(result.code, /\+ kind: string\n/);
  assert.match(result.code, /class Kind <<enum>> \{\n {2}\+ cat\n {2}\+ dog/);
  assert.match(result.code, /Pet "1" --> "0..1" Owner : owner/);
  assert.match(result.code, /Pet "1" --> "0..\*" Owner : tags/);
  assert.match(result.code, /Pet --\|> Animal/);
  assert.doesNotMatch(result.code, /--> "0..1" Nowhere|--\|> Missing/);
  assert.match(result.code, /class Bad \{\n\}/);
});

test('class: JSON, Swagger 2 and an object, default title and language', () => {
  const json = JSON.stringify({ definitions: { A: { properties: { b: { $ref: '#/definitions/B' } } }, B: { properties: {} } } });
  const result = ok(openapiToClass(json));
  assert.match(result.code, /^diagram uml class "OpenAPI"/);
  assert.match(result.code, /A "1" --> "0..1" B : b/);
  assert.equal(
    ok(openapiToClass({ components: { schemas: { 'a"b': { properties: { x: { type: 'string' } } } } } }, 'en', 'T"q')).code.split(NL)[0],
    'diagram uml class "T\'q"',
  );
});

test('class: failures', () => {
  assert.deepEqual(openapiToClass('x'.repeat(MAX_INPUT + 1), 'en').reason, 'too-large');
  assert.equal(openapiToClass('[1, 2', 'en').reason, 'syntax');
  assert.equal(openapiToClass('openapi: 3.0.0', 'ru').reason, 'empty');
  assert.match(openapiToClass({ components: { schemas: {} } }, 'en').warnings[0], /no components\.schemas/);
  assert.match(openapiToClass({ components: { schemas: {} } }, 'ru').warnings[0], /components\.schemas/);
});

test('class: the limits', () => {
  const schemas = {};
  for (let n = 0; n < MAX_TABLES + 1; n += 1) schemas[`S${n}`] = { properties: {} };
  const many = openapiToClass({ components: { schemas } }, 'en');
  assert.equal(many.ok, true);
  assert.equal(many.warnings.length, 1);
  assert.equal(many.code.includes(`class S${MAX_TABLES} `), false);
  const properties = {};
  const values = [];
  for (let n = 0; n < MAX_COLUMNS + 1; n += 1) {
    properties[`f${n}`] = { type: 'string' };
    values.push(`v${n}`);
  }
  const wide = openapiToClass({ components: { schemas: { W: { properties }, E: { enum: values } } } }, 'en');
  assert.equal(wide.warnings.length, 1);
  assert.equal(wide.code.includes(`f${MAX_COLUMNS}:`), false);
  assert.equal(wide.code.includes(`v${MAX_COLUMNS}`), false);
});

test('sequence: one operation with responses', () => {
  const result = ok(openapiToSequence(YAML, '/pets/{id}', 'get', 'en', 'Get pet'));
  assert.equal(
    result.code,
    src(
      'diagram uml sequence "Get pet"',
      'actor Client',
      'participant Server',
      'Client -> Server : GET /pets/{id} (id)',
      'alt "200"',
      '  Server --> Client : 200 Pet OK',
      'else "404"',
      '  Server ->> Client : 404 Not found',
      'end',
    ),
  );
});

test('sequence: a single response, a body, an empty answer', () => {
  const single = ok(openapiToSequence(YAML, '/pets/{id}', 'DELETE', 'en'));
  assert.match(single.code, /Client -> Server : DELETE \/pets\/\{id\}\nServer --> Client : 204 Deleted$/);
  const put = ok(openapiToSequence(YAML, '/pets/{id}', 'put', 'en'));
  assert.match(put.code, /PUT \/pets\/\{id\} \(Pet\)/);
  assert.match(put.code, /Server --> Client : 200\n/);
  assert.match(put.code, /Server ->> Client : 400\n/);
  const none = ok(openapiToSequence({ paths: { '/x': { get: { responses: [] } } } }, '/x', 'get'));
  assert.equal(none.code.endsWith('GET /x'), true);
  const text = ok(openapiToSequence({ paths: { '/x': { get: { requestBody: { content: { a: 5 } }, parameters: 5 } } } }, '/x', 'get'));
  assert.equal(text.code.endsWith('GET /x'), true);
});

test('sequence: every operation of a path, default title', () => {
  const result = ok(openapiToSequence(YAML, '/pets/{id}', '', 'en'));
  assert.match(result.code, /^diagram uml sequence "OpenAPI"/);
  assert.equal(result.code.match(/^Client -> Server/gm).length, 3);
});

test('sequence: failures', () => {
  assert.equal(openapiToSequence('x'.repeat(MAX_INPUT + 1), '/a', '', 'en').reason, 'too-large');
  assert.equal(openapiToSequence('[1, 2', '/a', '', 'en').reason, 'syntax');
  assert.equal(openapiToSequence(YAML, '/nope', 'get', 'en').reason, 'no-path');
  assert.equal(openapiToSequence({ paths: 5 }, '/a', 'get', 'ru').reason, 'no-path');
  assert.match(openapiToSequence(YAML, '/pets/{id}', 'patch', 'en').warnings[0], /no patch operation/);
  assert.equal(openapiToSequence({ paths: { '/a': {} } }, '/a', '', 'ru').reason, 'no-operation');
});
