'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { startServer, validProject } = require('./helpers');
const { hasControl } = require('../src/schema');

const NUL = '\u0000';

test('hasControl: NUL always refused, \\n \\t \\r only in text mode, passwords refuse NUL only', () => {
  assert.equal(hasControl(`a${NUL}b`, 'text'), true);
  assert.equal(hasControl(`a${NUL}b`, 'nul'), true);
  assert.equal(hasControl('a\nb\tc\r'), true);
  assert.equal(hasControl('a\nb\tc\r', 'text'), false);
  assert.equal(hasControl('a\u0007b', 'text'), true);
  assert.equal(hasControl('a\u0007b', 'nul'), false);
  assert.equal(hasControl('plain текст'), false);
});

const failed = (res) => {
  assert.equal(res.status, 400, res.text);
  assert.equal(res.body.error.code, 'validation_failed');
};

test('NUL in any accepted string is a 400 validation_failed, not a 500', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const { api } = server;
  const user = await server.signup();
  const token = user.token;

  failed(await api('POST', '/api/auth/register', { body: { email: `a${NUL}@example.test`, displayName: 'Ann' } }));
  failed(await api('POST', '/api/auth/register', { body: { email: 'ok@example.test', displayName: `A${NUL}` } }));
  failed(await api('POST', '/api/auth/login', { body: { email: `a${NUL}@example.test`, password: 'x' } }));
  failed(await api('POST', '/api/auth/login', { body: { email: user.email, password: `p${NUL}1` } }));
  failed(await api('POST', '/api/auth/confirm-email', { body: { token: `t${NUL}`, password: user.password } }));
  failed(await api('POST', '/api/auth/confirm-email', { body: { token: 't', password: `${user.password}${NUL}` } }));
  failed(await api('POST', '/api/auth/confirm-email/resend', { body: { email: `a${NUL}@example.test` } }));
  failed(await api('POST', '/api/auth/refresh', { body: { refreshToken: `r${NUL}` } }));
  failed(await api('POST', '/api/auth/logout', { body: { refreshToken: `r${NUL}` } }));
  failed(await api('POST', '/api/auth/password-reset/request', { body: { email: `a${NUL}@example.test` } }));
  failed(await api('POST', '/api/auth/password-reset/confirm', { body: { token: `t${NUL}`, password: user.password } }));
  failed(await api('DELETE', '/api/me', { token, body: { password: `p${NUL}` } }));

  failed(await api('POST', '/api/projects', { token, body: validProject({ title: `T${NUL}` }) }));
  failed(await api('POST', '/api/projects', { token, body: validProject({ title: 'T\u0007' }) }));
  failed(await api('POST', '/api/projects', { token, body: validProject({ description: `d${NUL}` }) }));
  failed(await api('POST', '/api/projects', { token, body: validProject({ source: `a${NUL}b` }) }));
  failed(await api('POST', '/api/projects', { token, body: validProject({ clientId: `c${NUL}` }) }));

  const ok = await api('POST', '/api/projects', { token, body: validProject({ source: 'a\n\tb\r\n' }) });
  assert.equal(ok.status, 201, ok.text);
  const id = ok.body.project?.id ?? ok.body.id;
  failed(await api('PATCH', `/api/projects/${id}`, { token, body: { title: `T${NUL}` } }));
  failed(await api('PATCH', `/api/projects/${id}`, { token, body: { source: `a${NUL}` } }));
  failed(await api('GET', '/api/projects?q=a%00b', { token }));

  failed(await api('POST', `/api/projects/${id}/invitations`, { token, body: { email: `a${NUL}@example.test`, role: 'viewer' } }));
});

test('NUL in waitlist and feedback forms is a 400 validation_failed', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const { api } = server;
  const application = { name: 'Alex Smith', email: 'alex@example.test', notation: 'idef0', team: 0, comment: 'Demo', language: 'en', consent: true };
  assert.equal((await api('POST', '/api/waitlist', { body: { ...application, comment: 'line\nbreak' } })).status, 202);
  failed(await api('POST', '/api/waitlist', { body: { ...application, comment: `c${NUL}` } }));
  failed(await api('POST', '/api/waitlist', { body: { ...application, email: `a${NUL}@example.test` } }));
  failed(await api('POST', '/api/waitlist', { body: { ...application, name: `Al${NUL}ex` } }));

  const report = { kind: 'bug', message: 'Broken', consent: true, language: 'en' };
  const post = (over) => api('POST', '/api/feedback', { body: { ...report, ...over } });
  assert.equal((await post({ message: 'a\nb', diagram: 'x\ty' })).status, 202);
  failed(await post({ message: `m${NUL}` }));
  failed(await post({ email: `a${NUL}@example.test` }));
  failed(await post({ diagram: `d${NUL}` }));
  failed(await post({ tech: { browser: `b${NUL}` } }));
});
