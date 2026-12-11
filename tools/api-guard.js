import { isLocal } from './ai-api.js';

// When the site and the account server share one process (SITE_ROOT), only the account routes pass through the middleware of
// that server. The drawing, validating and AI routes are answered here, so they get their own limit, sign-in rule and log line.
export const API_RATE_MAX = 120;
export const API_RATE_WINDOW_MS = 60_000;

// The client address by the "trust proxy" rule of the account app, so a visitor behind the proxy of the host has an own counter
// and a forged X-Forwarded-For from an untrusted connection is ignored.
export const clientAddress = (req, trust) => {
  const forwarded = String(req.headers['x-forwarded-for'] ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .reverse();
  let address = req.socket.remoteAddress;
  for (let hop = 0; hop < forwarded.length && trust?.(address, hop); hop += 1) address = forwarded[hop];
  return address;
};

const refuse = (res, status, code, message, headers = {}) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify({ error: { code, message } }));
  return false;
};

// Resolves to true when the request may go on; otherwise it has been answered.
export const createApiGuard = ({ trust, authorize, now = Date.now, logger = console } = {}) => {
  const hits = new Map();
  let nextSweep = 0;

  const waitSeconds = (address) => {
    const time = now();
    if (time >= nextSweep) {
      for (const [key, entry] of hits) if (entry.resetAt <= time) hits.delete(key);
      nextSweep = time + API_RATE_WINDOW_MS;
    }
    let entry = hits.get(address);
    if (!entry || entry.resetAt <= time) {
      entry = { count: 0, resetAt: time + API_RATE_WINDOW_MS };
      hits.set(address, entry);
    }
    entry.count += 1;
    return entry.count > API_RATE_MAX ? Math.ceil((entry.resetAt - time) / 1000) : 0;
  };

  return async (req, res) => {
    const started = now();
    const path = req.url.split('?')[0].slice(0, 200);
    let user = null;
    // Neither the source of a diagram nor the query nor the address of the visitor goes to the log.
    res.on('finish', () => logger.log(JSON.stringify({ method: req.method, path, status: res.statusCode, userId: user, durationMs: now() - started })));
    const wait = waitSeconds(clientAddress(req, trust));
    if (wait > 0) return refuse(res, 429, 'rate-limit', 'Too many requests, try again later', { 'Retry-After': String(wait) });
    // The proxy to the outside drawing service is not for anonymous visitors: the editor does not need it.
    // Dots are resolved first, the same way the API reads the address.
    if (new URL(req.url, 'http://localhost').pathname.startsWith('/api/external/') && !isLocal(req)) {
      // A check that fails is the same as no account.
      user = (await authorize?.(req)?.catch(() => null)) ?? null;
      if (!user) return refuse(res, 401, 'auth', 'Sign in to use the outside drawing service on this server');
    }
    return true;
  };
};
