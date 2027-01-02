'use strict';
const express = require('express');
const { createTokens } = require('./tokens');
const { createAiUsage } = require('./ai-usage');
const { createAiSpend } = require('./ai-spend');
const { createLoginLock } = require('./login-lock');
const { createRateLimiter } = require('./rate-limit');
const { requestId, securityHeaders, cors, requireJson, requestLog, authenticate, errorHandler, notFoundHandler } = require('./middleware');
const { gzipJson } = require('./compress');
const { createLogMailer } = require('./mailer');
const { authRoutes } = require('./routes-auth');
const { projectRoutes } = require('./routes-projects');
const { waitlistRoutes } = require('./routes-waitlist');
const { feedbackRoutes } = require('./routes-feedback');
const { adminRoutes } = require('./routes-admin');
const { lessonRoutes } = require('./routes-lessons');
const { jobRoutes } = require('./routes-jobs');
const { createJobQueue } = require('./jobs');
const { billingRoutes } = require('./routes-billing');
const { createProvider } = require('./billing/provider');
const { effectivePlan, limitsFor } = require('./plans');

function createApp({
  config,
  db,
  now = Date.now,
  logger = console,
  mailer = createLogMailer({ logger, production: config.production }),
  billingFetch,
  readyTimeoutMs = 2000,
  jobHandlers = {},
  jobOptions = {},
}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);

  const tokens = createTokens({ config, db, now });
  const limit = createRateLimiter(now, db.sequelize);
  const auth = authenticate({ db, tokens });
  const { limits } = config;
  const loginLock = createLoginLock({ now, maxAttempts: limits.loginMaxAttempts, baseMinutes: limits.loginLockMinutes });

  app.use(requestId);
  app.use(securityHeaders(config.production));
  app.use(cors(config.corsOrigins));
  app.use(gzipJson);
  const log = requestLog({ db, now, logger });
  app.use(log);
  const general = limit({ name: 'general', max: limits.generalRateMax, windowMinutes: limits.generalRateWindowMinutes });
  // The readiness probe answers for the database itself, so it must not wait for the counter in that database.
  app.use((req, res, next) => (req.path === '/api/ready' ? next() : general(req, res, next)));
  app.use(requireJson);
  // The webhook signature is made over the exact bytes, so its raw body is kept next to the parsed one.
  const verifyRaw = (req, _res, buf) => {
    if (req.originalUrl === '/api/billing/webhook') req.rawBody = buf;
  };
  // Only saving diagrams and jobs may carry a big body; every other route (sign-in, registration, password reset,
  // feedback, waitlist...) is cut at a small limit, so an anonymous caller cannot make the server buffer megabytes.
  const bigBody = express.json({ limit: limits.bodyBytes, strict: true, verify: verifyRaw });
  const smallBody = express.json({ limit: limits.publicBodyBytes, strict: true, verify: verifyRaw });
  const takesBigBody = (path) => /^\/api\/(projects|jobs)(\/|$)/.test(path);
  app.use((req, res, next) => (takesBigBody(req.path) ? bigBody : smallBody)(req, res, next));

  const mailConfigured = mailer.configured !== false;
  app.get('/api/health', (_req, res) => res.json({ status: 'ok', mail: mailConfigured }));
  // Liveness stays cheap for the host's frequent probe; readiness really asks the database.
  // A database that hangs counts as down: the answer comes within readyTimeoutMs.
  app.get('/api/ready', async (_req, res) => {
    let timer;
    try {
      const timeout = new Promise((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('database timeout')), readyTimeoutMs);
      });
      await Promise.race([db.sequelize.query('SELECT 1'), timeout]);
      res.json({ status: 'ready', database: 'ok' });
    } catch {
      res.status(503).json({ status: 'unavailable', database: 'down' });
    } finally {
      clearTimeout(timer);
    }
  });
  app.use('/api', authRoutes({ loginLock, config, db, tokens, now, limit, authenticate: auth, mailer, logger, mailConfigured, flushLog: log.flush }));
  app.use(
    '/api',
    projectRoutes({
      db,
      authenticate: auth,
      now,
      limits,
      mailer,
      logger,
      siteUrl: config.siteUrl,
      limit,
    }),
  );
  const provider = createProvider(config.billing, config.siteUrl, billingFetch);
  app.use('/api', billingRoutes({ config, db, authenticate: auth, limit, now, provider, logger }));
  app.use('/api', lessonRoutes({ db, authenticate: auth, now }));
  const jobs = createJobQueue({ db, now, logger, handlers: jobHandlers, ...jobOptions });
  app.use('/api', jobRoutes({ jobs, authenticate: auth }));
  app.use('/api', waitlistRoutes({ db, authenticate: auth, limit, now }));
  app.use(
    '/api',
    feedbackRoutes({
      db,
      tokens,
      limit,
      now,
      perIp: limits.feedbackRateMax,
      perUser: limits.feedbackPerUserMax,
      windowMinutes: limits.feedbackRateWindowMinutes,
    }),
  );
  app.use('/api', adminRoutes({ loginLock, db, authenticate: auth, now }));

  app.use(notFoundHandler);
  app.use(errorHandler(logger));
  // For the AI proxy that stands next to the API: the account behind a request, or null.
  const identify = (req) => new Promise((resolve) => auth(req, null, (error) => resolve(error ? null : req.user.id)));
  // For the AI proxy: whether the account has confirmed its email address (read from the database on each call).
  const confirmed = async (userId) => Boolean((await db.User.findByPk(userId))?.emailVerifiedAt);
  // For the AI proxy: plan and AI limits of an account (null for an unknown one), read from the database on each call.
  const quotaFor = async (userId) => {
    const user = await db.User.findByPk(userId);
    if (!user) return null;
    const plan = effectivePlan(user, now());
    const { aiPerDay, aiPerMinute } = limitsFor(limits, plan);
    return { plan, aiPerDay, aiPerMinute };
  };
  return { app, jobs, identify, confirmed, quotaFor, aiUsage: createAiUsage({ db, now }), aiSpend: createAiSpend({ db }) };
}

module.exports = { createApp };
