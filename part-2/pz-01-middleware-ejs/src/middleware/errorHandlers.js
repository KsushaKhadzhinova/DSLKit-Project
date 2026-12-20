import { entryFor } from '../errors.js';
import { safeLogText } from './security.js';
import { translate } from '../i18n.js';
import { hideAuth } from './requestLogger.js';

export const notFound = (req, res) => {
  const lang = res.locals.lang ?? 'en';
  const t = res.locals.t ?? ((key, vars) => translate(lang, key, vars));
  const entry = entryFor({ userCode: undefined }, 404, lang);
  res.status(404).render('404', { title: t('title.notFound'), url: req.originalUrl, ...entry });
};

// Last resort when even the 500 template fails: still a styled page, never a bare text screen.
const fallbackPage = (status) =>
  `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${status} – DSLKit</title><link rel="stylesheet" href="/dslkit.css"><link rel="stylesheet" href="/pz.css"></head>` +
  `<body class="page"><main class="main"><section class="error"><p class="error__code">Error code: ${status}</p><h1 class="error__title">${status} – server error</h1><p class="error__text">The error page could not be drawn. The error was logged.</p><a class="button button--primary" href="/">Back to the list</a></section></main></body></html>`;

// The line carries parts of the request, so it is never used as a format string of the console.
export const printError = (message, ...rest) => console.error('%s', safeLogText(message, 2000).replace(/[\r\n]/g, ' '), ...rest);

// Four parameters mark this as the error-handling middleware. It is mounted after every route and
// middleware, so any failure ends on the 500 page (or the 4xx variant for client errors).
export const serverError =
  (write = printError) =>
  (err, req, res, _next) => {
    // Errors from body-parser and others carry their own 4xx/5xx status.
    const status = err.status >= 400 && err.status < 600 ? err.status : 500;
    // An ordinary 4xx (a bad address, a missing token, too many requests) is one line with no stack:
    // it is expected traffic, not a server fault, and a flood of them must not flood the console.
    const line = `[error] ${res.locals?.requestId ?? '-'} ${safeLogText(req.method)} ${safeLogText(hideAuth(req.originalUrl))} ${status}`;
    if (status >= 500) write(line, err);
    else write(line);
    if (res.headersSent) return res.end();
    if (err.retryAfter) res.set('Retry-After', String(err.retryAfter));
    // The failure may happen before the i18n middleware ran (a very early crash), so the page needs its own default.
    const lang = res.locals.lang ?? 'en';
    // The page tells what the error is, why it happened and how to solve it (see errors.js).
    const { heading, what, why, fix } = entryFor(err, status, lang);
    const locals = {
      title: heading,
      heading,
      status,
      message: err.publicMessage ?? '',
      what,
      why,
      fix,
      // The failure may happen before fakeAuth ran, so the page needs its own defaults.
      user: res.locals.user ?? { name: 'Guest', guest: true },
      authQuery: res.locals.authQuery ?? '',
      path: '',
      lang,
      t: res.locals.t ?? ((key, vars) => translate(lang, key, vars)),
      langHref: res.locals.langHref ?? { ru: `${req.originalUrl}?lang=ru`, en: `${req.originalUrl}?lang=en` },
    };
    return res.status(status).render('500', locals, (renderError, html) => {
      if (renderError) {
        write('[error] the 500 page failed to render', renderError);
        return res.type('html').send(fallbackPage(status));
      }
      return res.send(html);
    });
  };
