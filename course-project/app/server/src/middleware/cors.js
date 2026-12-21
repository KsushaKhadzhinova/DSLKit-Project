const cors = require('cors');

// A browser app on another origin (the React client) may call the API only when the server allows that origin.
// origin: the single allowed origin such as http://localhost:5178. It is compared with the Origin header of the request:
// only an equal value gets the Access-Control-Allow-* headers, every other origin gets none and the browser blocks the answer.
// Vary: Origin is always sent so a shared cache never gives the answer for one origin to another.
// A browser preflight (OPTIONS with Access-Control-Request-Method) is answered with 204 here and never reaches the token check.
// A plain OPTIONS request without that header goes on to the routes, which answer it with the Allow header.
// The headers themselves are written by the cors package; the wrapper keeps the rules above.
const createCors = (origin) => {
  if (!origin || origin === '*') throw new Error('corsOrigin must be one exact origin, not * (see .env.example)');
  const allow = cors({
    // Only the one configured origin is reflected; every other request origin gets no Allow-Origin header.
    origin: (requestOrigin, done) => done(null, requestOrigin === origin),
    methods: 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    allowedHeaders: 'Content-Type, Authorization',
    // Lets the browser app read the total size of a paged list.
    exposedHeaders: 'X-Total-Count',
    maxAge: 600,
    preflightContinue: true,
  });
  return (req, res, next) => {
    res.vary('Origin');
    const preflight = req.method === 'OPTIONS' && Boolean(req.get('Access-Control-Request-Method'));
    const done = () => (preflight ? res.status(204).end() : next());
    return req.get('Origin') === origin ? allow(req, res, done) : done();
  };
};

module.exports = { createCors };
