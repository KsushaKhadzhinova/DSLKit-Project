const { randomUUID } = require('node:crypto');
const { ConnectionError } = require('sequelize');
const { notFound } = require('../errors');
const { describe, errorPage } = require('../error-info');

const routeNotFound = (req, _res, next) => next(notFound(`Route ${req.method} ${req.path} not found`));

// A refused or timed-out connection (the database is down, unreachable, or there is no network) is not a bug in the
// request: the client should retry, so it gets 503 with a bilingual message, never a stack trace or a crash.
const DB_UNAVAILABLE_MESSAGE =
  'Service unavailable: the database cannot be reached, try again later. / Сервис недоступен: нет связи с базой данных, повторите попытку позже.';

// The text of the case: server errors never repeat the message of the exception, it goes to the server log only.
const reasonOf = (err, status, dbUnavailable) => {
  if (dbUnavailable) return DB_UNAVAILABLE_MESSAGE;
  if (status >= 500) return 'Internal server error';
  if (isCheckViolation(err)) return 'Value breaks a rule of the database';
  return err.type === 'entity.parse.failed' ? 'Malformed JSON in request body' : err.message;
};

// A row broke a CHECK rule of the database (code 23514 in PostgreSQL, the rule text in SQLite).
const isCheckViolation = (err) => err.original?.code === '23514' || /CHECK constraint failed/.test(err.original?.message ?? '');

// Express treats a function with four parameters as error-handling middleware.
const errorHandler = (err, req, res, next) => {
  // Once the response has started, only Express can close the connection properly.
  if (res.headersSent) return next(err);
  const dbUnavailable = err instanceof ConnectionError;
  const brokenRule = isCheckViolation(err);
  const status = err.type === 'entity.parse.failed' || brokenRule ? 400 : dbUnavailable ? 503 : (err.status ?? 500);
  // The number of the journal row; without a row (the journal failed, or the request was refused before it) a random one.
  const requestId = String(res.locals.requestId ?? randomUUID());
  if (dbUnavailable) console.error(`[request ${requestId}] Database unavailable:`, err.message);
  else if (status >= 500) console.error(`[request ${requestId}]`, err);
  const reason = reasonOf(err, status, dbUnavailable);
  if (err.retryAfter) res.set('Retry-After', String(err.retryAfter));
  res.status(status);
  // A browser asks for HTML and gets a page; API clients (and "any type") get JSON.
  if (req.accepts(['json', 'html']) === 'html') {
    // The page has its own small stylesheet, the policy of the API answers forbids all styles.
    res.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'");
    return res.type('html').send(errorPage(status, reason, requestId));
  }
  const { code, message } = describe(status);
  return res.json({ error: reason, code, message, requestId, ...(err.details && { details: err.details }) });
};

module.exports = { routeNotFound, errorHandler };
