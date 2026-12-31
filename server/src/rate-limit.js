'use strict';
const { tooMany } = require('./errors');

// An IPv6 client owns a whole /64, so the key is its first four groups; IPv4 and mapped IPv4 stay as they are.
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

// Fixed-window counter per client address, kept in memory (one process; use a shared store when scaling out).
function createRateLimiter(now) {
  const hits = new Map();
  let nextSweep = 0;
  function touch(key, windowMinutes) {
    const t = now();
    if (t >= nextSweep) {
      for (const [k, v] of hits) if (v.resetAt <= t) hits.delete(k);
      nextSweep = t + 60_000;
    }
    if (hits.get(key)?.resetAt <= t) hits.delete(key);
    let entry = hits.get(key);
    if (!entry) {
      entry = { count: 0, resetAt: t + windowMinutes * 60_000 };
      hits.set(key, entry);
    }
    return { entry, retryAfter: () => Math.ceil((entry.resetAt - t) / 1000) };
  }
  function limit({ name, max, windowMinutes }) {
    return (req, _res, next) => {
      const { entry, retryAfter } = touch(`${name}:${clientKey(req.ip)}`, windowMinutes);
      entry.count += 1;
      if (entry.count > max) return next(tooMany('rate_limited', 'Too many requests', retryAfter()));
      return next();
    };
  }
  // Counts events (failed logins) per client address; the caller decides when to count and when to ask.
  limit.counter = ({ name, max, windowMinutes }) => ({
    blocked: (ip) => touch(`${name}:${clientKey(ip)}`, windowMinutes).entry.count >= max,
    retryAfter: (ip) => touch(`${name}:${clientKey(ip)}`, windowMinutes).retryAfter(),
    add: (ip) => {
      touch(`${name}:${clientKey(ip)}`, windowMinutes).entry.count += 1;
    },
  });
  return limit;
}

module.exports = { createRateLimiter, clientKey };
