const helmet = require('helmet');
const { HttpError } = require('../errors');

// Headers for a JSON API: nothing it returns is meant to be framed, sniffed, cached or executed.
const protect = helmet({
  contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
  frameguard: { action: 'deny' },
  referrerPolicy: { policy: 'no-referrer' },
  strictTransportSecurity: false,
});
const hsts = helmet.hsts({ maxAge: 15552000, includeSubDomains: true });

const securityHeaders = (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  // HSTS only makes sense (and is only honoured) on an HTTPS connection.
  protect(req, res, () => (req.secure ? hsts(req, res, next) : next()));
};

const BODY_METHODS = ['POST', 'PUT', 'PATCH'];

// express.json() silently skips a body with another Content-Type, which would end as a confusing 400.
// A request that sends a body but is not JSON gets 415. A request without any body is left to the validators.
const requireJson = (req, _res, next) => {
  const type = (req.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  if (BODY_METHODS.includes(req.method) && type && type !== 'application/json' && !type.endsWith('+json')) {
    return next(new HttpError(415, 'Content-Type must be application/json'));
  }
  return next();
};

// Handler for route.all() placed after the supported methods:
// OPTIONS lists the methods (204), anything else is 405 with an Allow header. HEAD is answered by the GET handler.
const allowMethods = (methods) => {
  const allow = [...new Set([...methods, ...(methods.includes('GET') ? ['HEAD'] : []), 'OPTIONS'])].join(', ');
  return (req, res, next) => {
    res.set('Allow', allow);
    if (req.method === 'OPTIONS') return res.status(204).end();
    return next(new HttpError(405, `Method not allowed, use ${allow}`));
  };
};

module.exports = { securityHeaders, requireJson, allowMethods };
