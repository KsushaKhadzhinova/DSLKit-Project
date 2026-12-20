const { rateLimit } = require('express-rate-limit');

// One limit for the whole API, set before every route, so a flood from one address cannot keep the database busy.
// The health probe is inside the limit too: Docker asks every few seconds, far below the ceiling.
const createRateLimiter = (options) =>
  rateLimit({
    windowMs: 60_000,
    limit: 600,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many requests, try again later' },
    ...options,
  });

module.exports = { createRateLimiter };
