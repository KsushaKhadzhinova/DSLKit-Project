'use strict';
const express = require('express');
const { createTokens } = require('./tokens');
const { createAiUsage } = require('./ai-usage');
const { createLoginLock } = require('./login-lock');
const { createRateLimiter } = require('./rate-limit');
const { securityHeaders, cors, requireJson, requestLog, authenticate, errorHandler, notFoundHandler } = require('./middleware');
const { gzipJson } = require('./compress');
const { createLogMailer } = require('./mailer');
const { authRoutes } = require('./routes-auth');
const { projectRoutes } = require('./routes-projects');
const { waitlistRoutes } = require('./routes-waitlist');
const { feedbackRoutes } = require('./routes-feedback');
const { adminRoutes } = require('./routes-admin');

function createApp({ config, db, now = Date.now, logger = console, mailer = createLogMailer({ logger, production: config.production }) }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);

  const tokens = createTokens({ config, db, now });
  const limit = createRateLimiter(now);
  const auth = authenticate({ db, tokens });
  const { limits } = config;
  const loginLock = createLoginLock({ now, maxAttempts: limits.loginMaxAttempts, baseMinutes: limits.loginLockMinutes });

  app.use(securityHeaders(config.production));
  app.use(cors(config.corsOrigins));
  app.use(gzipJson);
  const log = requestLog({ db, now, logger });
  app.use(log);
  app.use(limit({ name: 'general', max: limits.generalRateMax, windowMinutes: limits.generalRateWindowMinutes }));
  app.use(requireJson);
  app.use(express.json({ limit: limits.bodyBytes, strict: true }));

  const mailConfigured = mailer.configured !== false;
  app.get('/api/health', (_req, res) => res.json({ status: 'ok', mail: mailConfigured }));
  // Liveness stays cheap for the host's frequent probe; readiness really asks the database.
  app.get('/api/ready', async (_req, res) => {
    try {
      await db.sequelize.query('SELECT 1');
      res.json({ status: 'ready', database: 'ok' });
    } catch {
      res.status(503).json({ status: 'unavailable', database: 'down' });
    }
  });
  app.use('/api', authRoutes({ loginLock, config, db, tokens, now, limit, authenticate: auth, mailer, logger, mailConfigured, flushLog: log.flush }));
  app.use(
    '/api',
    projectRoutes({
      db,
      authenticate: auth,
      now,
      projectsPerUser: limits.projectsPerUser,
      projectsPerDay: limits.projectsPerDay,
      storageBytesPerUser: limits.storageBytesPerUser,
    }),
  );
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
  return { app, identify, aiUsage: createAiUsage({ db, now }) };
}

module.exports = { createApp };
