import { randomUUID } from 'node:crypto';
import { rateLimit as expressRateLimit } from 'express-rate-limit';
import { ApiError } from './errors.js';

// Headers for a JSON-only API, set by hand without extra packages. The API sends no HTML, so the policy forbids everything.
export const securityHeaders = (req, res, next) => {
  res.set({
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store',
  });
  next();
};

// An IPv4 client reaching a dual-stack server is seen by Node as "::ffff:<ipv4>" on some connections and as the
// plain "<ipv4>" on others; without this the same client gets two separate buckets and can double its quota.
const bucketKey = (ip) => (typeof ip === 'string' && ip.startsWith('::ffff:') ? ip.slice(7) : ip ?? 'unknown');

// The counters of the rate limit, in the shape express-rate-limit asks of a store: one fixed window per client.
//
// Cleanup is amortized, not a periodic full scan: every call walks at most SWEEP_BATCH map entries (resuming
// where the previous call left off) and drops the ones that expired, so the per-request cost stays bounded
// however large the map has grown, instead of occasionally scanning the whole thing (a CPU-cost amplifier an
// attacker rotating addresses could lean on). maxClients is a hard ceiling on distinct addresses tracked at
// once: once it is reached, the oldest tracked address is evicted to make room, so the map itself cannot grow
// without bound even if the sweep never catches up (for example many different IPv6 addresses, each used once).
const SWEEP_BATCH = 500;

export const windowStore = ({ windowMs, now = Date.now, maxClients = 50000 }) => {
  const hits = new Map();
  let cursor = null;

  const sweep = (time) => {
    const iterator = cursor ?? hits.entries();
    for (let i = 0; i < SWEEP_BATCH; i += 1) {
      const next = iterator.next();
      if (next.done) {
        cursor = null;
        return;
      }
      const [key, entry] = next.value;
      if (entry.reset <= time) hits.delete(key);
    }
    cursor = iterator;
  };

  return {
    localKeys: true,
    increment: (key) => {
      const time = now();
      sweep(time);
      let entry = hits.get(key);
      if (!entry || entry.reset <= time) {
        if (!entry && hits.size >= maxClients) {
          const oldest = hits.keys().next().value;
          if (oldest !== undefined) hits.delete(oldest);
        }
        entry = { count: 0, reset: time + windowMs };
        hits.set(key, entry);
      }
      entry.count += 1;
      return { totalHits: entry.count, resetTime: new Date(entry.reset) };
    },
    decrement: (key) => {
      const entry = hits.get(key);
      if (entry) entry.count -= 1;
    },
    resetKey: (key) => {
      hits.delete(key);
    },
  };
};

// Fixed-window rate limit per client address (express-rate-limit with the store above). The answer is the usual JSON
// error with Retry-After.
export const rateLimit = ({ windowMs, max, now = Date.now, maxClients }) =>
  expressRateLimit({
    windowMs,
    limit: max,
    store: windowStore({ windowMs, now, maxClients }),
    keyGenerator: (req) => bucketKey(req.ip),
    standardHeaders: false,
    legacyHeaders: false,
    validate: false,
    handler: (req, res, next) => {
      const retryAfter = Math.max(1, Math.ceil((req.rateLimit.resetTime.getTime() - now()) / 1000));
      res.set('Retry-After', String(retryAfter));
      next(new ApiError(429, 'too_many_requests', `Too many requests, try again in ${retryAfter} s`));
    },
  });

// Request data in a log line could carry line breaks and forge extra lines, so it is written as a JSON string (escaped and quoted).
export const logSafe = (text) => JSON.stringify(String(text)).slice(0, 300);

// Every request gets its own id, always generated here (a client-supplied value could forge or collide with log
// lines). It travels in the X-Request-Id header, in the journal row and in every error answer.
export const requestId = (req, res, next) => {
  res.locals.requestId = randomUUID();
  res.set('X-Request-Id', res.locals.requestId);
  next();
};

// A deliberately small identity for this practical (there is no login): X-User-Id says who is acting, X-Role is
// "user" (the default) or "admin". Without X-User-Id the caller is anonymous and is not restricted, as before roles
// existed; with it, the ownership rules of the routes apply. The headers are trusted as they come, a real system
// would take them from a verified session.
export const identify = (findUser) => (req, res, next) => {
  const role = req.headers['x-role'] ?? 'user';
  if (role !== 'user' && role !== 'admin') return next(new ApiError(400, 'invalid_identity', 'X-Role must be user or admin'));
  const raw = req.headers['x-user-id'];
  if (raw === undefined) {
    req.actor = { role };
    return next();
  }
  if (!/^[1-9]\d{0,14}$/.test(raw)) return next(new ApiError(400, 'invalid_identity', 'X-User-Id must be a positive whole number'));
  if (!findUser(Number(raw))) return next(new ApiError(403, 'forbidden', 'X-User-Id names a user that does not exist'));
  req.actor = { userId: Number(raw), role };
  return next();
};

// The message carries parts of the request, so it is never used as a format string of the console.
export const printError = (message, ...rest) => console.error('%s', message, ...rest);
