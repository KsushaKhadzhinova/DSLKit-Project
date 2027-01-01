'use strict';
const { tooMany } = require('./errors');

// An IPv6 client owns a whole /64, so the key is its first four groups; IPv4, mapped IPv4 and ids without a colon stay as they are.
function clientKey(ip) {
  const text = String(ip);
  if (!text.includes(':')) return text;
  if (text.toLowerCase().startsWith('::ffff:') && text.includes('.')) return text.slice(7);
  const [head, tail = null] = text.split('::');
  const first = head === '' ? [] : head.split(':');
  const last = tail === null || tail === '' ? [] : tail.split(':');
  const groups = tail === null ? first : [...first, ...Array(Math.max(0, 8 - first.length - last.length)).fill('0'), ...last];
  return groups
    .slice(0, 4)
    .map((g) => g.toLowerCase().replace(/^0+(?=.)/, ''))
    .join(':');
}

// Fixed-window counter per client address in PostgreSQL, so every server instance counts into the same row.
// One atomic upsert per hit: a live window adds one, an expired window starts again at one.
const HIT = `
INSERT INTO rate_limits ("key", "count", "resetAt") VALUES (:key, 1, :resetAt)
ON CONFLICT ("key") DO UPDATE SET
  "count" = CASE WHEN rate_limits."resetAt" <= :now THEN 1 ELSE rate_limits."count" + 1 END,
  "resetAt" = CASE WHEN rate_limits."resetAt" <= :now THEN EXCLUDED."resetAt" ELSE rate_limits."resetAt" END
RETURNING "count", "resetAt"`;
const PEEK = 'SELECT "count", "resetAt" FROM rate_limits WHERE "key" = :key AND "resetAt" > :now';

function createRateLimiter(now, sequelize) {
  const run = (sql, replacements) => sequelize.query(sql, { replacements, type: 'SELECT' });
  const retryIn = (resetAt, t) => Math.max(1, Math.ceil((new Date(resetAt).getTime() - t) / 1000));

  async function hit(key, windowMinutes) {
    const t = now();
    const [row] = await run(HIT, { key, now: new Date(t), resetAt: new Date(t + windowMinutes * 60_000) });
    return { count: Number(row.count), retryAfter: retryIn(row.resetAt, t) };
  }
  // Reads the live window without counting; an expired or missing one reads as empty.
  async function peek(key) {
    const t = now();
    const [row] = await run(PEEK, { key, now: new Date(t) });
    return row ? { count: Number(row.count), retryAfter: retryIn(row.resetAt, t) } : { count: 0, retryAfter: 0 };
  }

  function limit({ name, max, windowMinutes }) {
    return async (req, _res, next) => {
      try {
        const { count, retryAfter } = await hit(`${name}:${clientKey(req.ip)}`, windowMinutes);
        if (count > max) return next(tooMany('rate_limited', 'Too many requests', retryAfter));
        return next();
      } catch {
        // A broken counter store must not take the site down: the request goes on, and the routes that need the database fail by themselves.
        return next();
      }
    };
  }
  // Counts events (failed logins) per client address; the caller decides when to count and when to ask.
  limit.counter = ({ name, max, windowMinutes }) => ({
    blocked: async (id) => (await peek(`${name}:${clientKey(id)}`)).count >= max,
    retryAfter: async (id) => (await peek(`${name}:${clientKey(id)}`)).retryAfter,
    add: async (id) => void (await hit(`${name}:${clientKey(id)}`, windowMinutes)),
  });
  return limit;
}

module.exports = { createRateLimiter, clientKey };
