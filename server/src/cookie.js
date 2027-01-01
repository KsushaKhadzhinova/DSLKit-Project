'use strict';

// The refresh token lives in an HttpOnly cookie so a script on the page cannot read it.
const NAME = 'dslkit_rt';
const HEADER = 'x-requested-with';
const MARK = 'dslkit';

function readRefreshCookie(req) {
  for (const part of (req.headers.cookie || '').split(';')) {
    const at = part.indexOf('=');
    if (at > 0 && part.slice(0, at).trim() === NAME) {
      try {
        return decodeURIComponent(part.slice(at + 1).trim());
      } catch {
        return null; // a broken percent-escape is the same as no cookie
      }
    }
  }
  return null;
}

// A custom header cannot be sent by a plain form or image from another site (it needs a CORS preflight, which only allowed origins pass).
const isCookieClient = (req) => req.get(HEADER) === MARK;

// Only plain flags and numbers from the config reach the header; the token is the only variable text.
function attributes({ production, cookieDomain }, maxAge) {
  const parts = [`Path=/api/auth`, `Max-Age=${Number(maxAge)}`, 'HttpOnly', 'SameSite=Lax'];
  if (production === true) parts.push('Secure');
  if (cookieDomain) parts.push(`Domain=${cookieDomain}`);
  return parts.join('; ');
}

const setRefreshCookie = (res, config, token) =>
  res.append('Set-Cookie', `${NAME}=${encodeURIComponent(token)}; ${attributes(config, config.limits.refreshTokenDays * 86400)}`);
const clearRefreshCookie = (res, config) => res.append('Set-Cookie', `${NAME}=; ${attributes(config, 0)}`);

module.exports = { readRefreshCookie, isCookieClient, setRefreshCookie, clearRefreshCookie };
