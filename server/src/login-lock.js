'use strict';

const DAY_MS = 86_400_000;

// A lock belongs to one pair, account and address: whoever guesses wrongly locks only their own address out of the account,
// so a stranger cannot shut the owner out. Repeated locks of a pair last twice as long each time, up to a day.
function createLoginLock({ now, maxAttempts, baseMinutes }) {
  const pairs = new Map();
  const key = (userId, ip) => `${userId}|${ip}`;
  const sweep = () => {
    for (const [k, v] of pairs) if (v.until <= now() && now() - v.last > DAY_MS) pairs.delete(k);
  };
  return {
    // Seconds left of a lock, 0 when the pair may try.
    retryAfter(userId, ip) {
      const entry = pairs.get(key(userId, ip));
      return entry && entry.until > now() ? Math.ceil((entry.until - now()) / 1000) : 0;
    },
    // Counts a wrong password; true when this one started a lock.
    fail(userId, ip) {
      sweep();
      const entry = pairs.get(key(userId, ip)) ?? { fails: 0, level: 0, until: 0, last: 0 };
      if (now() - entry.last > DAY_MS) entry.level = 0;
      entry.fails += 1;
      entry.last = now();
      let locked = false;
      if (entry.fails >= maxAttempts) {
        entry.fails = 0;
        entry.level += 1;
        entry.until = now() + Math.min(baseMinutes * 2 ** (entry.level - 1) * 60_000, DAY_MS);
        locked = true;
      }
      pairs.set(key(userId, ip), entry);
      return locked;
    },
    succeed(userId, ip) {
      pairs.delete(key(userId, ip));
    },
    // The administrator lifts every lock of the account.
    clear(userId) {
      for (const k of pairs.keys()) if (k.startsWith(`${userId}|`)) pairs.delete(k);
    },
  };
}

module.exports = { createLoginLock };
