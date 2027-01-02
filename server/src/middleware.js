'use strict';
const { HttpError, unauthorized, forbidden, notFound } = require('./errors');
const { randomUUID } = require('node:crypto');
const { can } = require('./permissions');
const { ConnectionError, TimeoutError } = require('sequelize');

// Every request gets an id: the caller's X-Request-Id when it is short and plain, else a new one. It goes back in the
// response header and into the log line, so one report from a user finds the line of the server.
const REQUEST_ID = /^[\w.-]{8,64}$/;
function requestId(req, res, next) {
  const given = req.get('x-request-id');
  req.id = given && REQUEST_ID.test(given) ? given : randomUUID();
  res.set('X-Request-Id', req.id);
  next();
}

function securityHeaders(production) {
  return (_req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    });
    if (production) res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    next();
  };
}

// Only origins from the allow-list are echoed; the refresh cookie is guarded by the X-Requested-With header (see cookie.js).
function cors(allowed) {
  return (req, res, next) => {
    res.vary('Origin');
    // The value sent back is the configured entry itself, never the text of the request header.
    const origin = allowed.find((entry) => entry === req.headers.origin);
    const ok = origin !== undefined;
    if (ok)
      res.set({
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Credentials': 'true',
        // Without this the browser hides these headers from the page script on cross-origin responses.
        'Access-Control-Expose-Headers': 'Retry-After,X-Request-Id',
      });
    if (req.method === 'OPTIONS' && req.headers['access-control-request-method']) {
      if (ok) {
        res.set({
          'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
          'Access-Control-Allow-Headers': 'Authorization,Content-Type,X-Requested-With',
          'Access-Control-Max-Age': '600',
        });
      }
      return res.status(204).end();
    }
    return next();
  };
}

const BODY_METHODS = new Set(['POST', 'PUT', 'PATCH']);
function requireJson(req, _res, next) {
  const hasBody = Number(req.headers['content-length']) > 0 || req.headers['transfer-encoding'] !== undefined;
  if (BODY_METHODS.has(req.method) && hasBody && !req.is('application/json'))
    return next(new HttpError(415, 'unsupported_media_type', 'Send application/json'));
  return next();
}

const LOG_QUEUE_MAX = 1000;

// One write at a time, the rows that arrive meanwhile go together in the next one. A burst can neither pile up writes that
// other queries wait behind nor grow the memory: what does not fit the queue is dropped and counted.
function logWriter({ db, logger }) {
  let queue = [];
  let dropped = 0;
  let writing = false;
  let inflight = Promise.resolve();
  const drain = async () => {
    writing = true;
    while (queue.length) {
      const rows = queue;
      queue = [];
      try {
        await db.RequestLog.bulkCreate(rows);
      } catch (err) {
        logger.error(`request log failed: ${err.message}`);
      }
      if (dropped) logger.error(`request log full, ${dropped} entries dropped`);
      dropped = 0;
    }
    writing = false;
  };
  const write = (row) => {
    if (queue.length >= LOG_QUEUE_MAX) dropped += 1;
    else queue.push(row);
    if (!writing) inflight = drain();
  };
  // Resolves when everything queued so far is written; account deletion waits for it so no row outlives its user.
  write.flush = () => inflight;
  return write;
}

function requestLog({ db, now, logger }) {
  const write = logWriter({ db, logger });
  const middleware = (req, res, next) => {
    const started = now();
    const url = req.originalUrl.split('?')[0].slice(0, 200);
    res.on('finish', () => {
      // Probes of unknown paths would only fill the table; known routes (also their 404s) are logged.
      // Health checks come every few seconds from the host and say nothing.
      if ((res.statusCode === 404 && !req.route) || url === '/api/health' || url === '/api/ready') return;
      const durationMs = Math.max(0, now() - started);
      // One JSON line per request for the host's log search; the database row below has the same fields.
      logger.info(JSON.stringify({ requestId: req.id, method: req.method, path: url, status: res.statusCode, userId: req.user?.id ?? null, durationMs }));
      write({
        method: req.method,
        path: url,
        status: res.statusCode,
        userId: req.user?.id ?? null,
        ip: req.ip ?? null,
        durationMs,
      });
    });
    next();
  };
  middleware.flush = write.flush;
  return middleware;
}

function authenticate({ db, tokens }) {
  return async (req, _res, next) => {
    try {
      const [scheme, token, extra] = (req.headers.authorization || '').split(' ');
      if (scheme !== 'Bearer' || !token || extra !== undefined) throw unauthorized();
      const claims = tokens.verifyAccess(token);
      // Role and existence are read per request, so role changes and deletions apply at once.
      const user = await db.User.findByPk(claims.sub);
      if (!user) throw unauthorized();
      const changed = user.passwordChangedAt ? Math.floor(user.passwordChangedAt.getTime() / 1000) : 0;
      if (claims.iat < changed) throw unauthorized();
      req.user = user;
      next();
    } catch (err) {
      next(err);
    }
  };
}

const requireAction = (action) => (req, _res, next) => (can(req.user.role, action) ? next() : next(forbidden()));

function errorHandler(logger) {
  return (err, _req, res, _next) => {
    let status = 500;
    let body = { code: 'internal_error', message: 'Internal server error' };
    if (err instanceof HttpError) {
      status = err.status;
      body = { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) };
      if (err.retryAfter) res.set('Retry-After', String(err.retryAfter));
    } else if (err.type === 'entity.too.large') {
      status = 413;
      body = { code: 'payload_too_large', message: 'Request body is too large' };
    } else if (err.type === 'entity.parse.failed') {
      status = 400;
      body = { code: 'invalid_json', message: 'Body is not valid JSON' };
    } else if (err.type === 'charset.unsupported' || err.type === 'encoding.unsupported') {
      status = 415;
      body = { code: 'unsupported_media_type', message: 'Unsupported charset or encoding' };
    } else if (err.status >= 400 && err.status < 500) {
      status = err.status;
      body = { code: 'bad_request', message: 'Bad request' };
    } else if (err instanceof ConnectionError || err instanceof TimeoutError) {
      // The database is down or too slow: a 503 with a pause tells the client to keep its data and ask again, a 500 would look like a bug of the request.
      logger.error(err);
      status = 503;
      body = { code: 'service_unavailable', message: 'The service is temporarily unavailable, try again in a few seconds' };
      res.set('Retry-After', '5');
    } else logger.error(err);
    res.status(status).json({ error: body });
  };
}

const notFoundHandler = (_req, _res, next) => next(notFound());

module.exports = { LOG_QUEUE_MAX, requestId, securityHeaders, cors, requireJson, requestLog, authenticate, requireAction, errorHandler, notFoundHandler };
