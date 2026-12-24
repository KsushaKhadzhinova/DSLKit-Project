'use strict';
// Process entry point: reads .env (via --env-file), opens the database and starts listening.
const { loadConfig, ConfigError } = require('./config');
const { createDatabase } = require('./db');
const { createApp } = require('./app');
const { bootstrapAdmin } = require('./bootstrap-admin');
const { purgeOldRecords } = require('./retention');
const { resetLetter, confirmLetter, noticeLetter } = require('./mail-text');
const { waitlistMailer, deliverWaitlist } = require('./waitlist-mail');
const { deliverFeedback } = require('./feedback-mail');

async function main() {
  const config = loadConfig(process.env);
  const mailer = waitlistMailer(process.env);
  const db = await createDatabase(config);
  const boot = await bootstrapAdmin({ db, config, email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD });
  if (boot.created) console.log('First administrator created');
  const passwordMailer = mailer && {
    sendPasswordReset: (mail) => mailer.send({ to: mail.to, ...resetLetter(mail) }),
    sendEmailConfirmation: (mail) => mailer.send({ to: mail.to, ...confirmLetter(mail) }),
    sendRegistrationNotice: (mail) => mailer.send({ to: mail.to, ...noticeLetter(mail) }),
  };
  const { app, identify, aiUsage } = createApp({ config, db, mailer: passwordMailer || undefined });
  if (config.production && !mailer) console.warn('RESEND_API_KEY is not set: password reset and application letters are not sent');
  const purge = () =>
    purgeOldRecords({ db, config, now: Date.now })
      .then((out) => {
        if (out.resets) console.log(`Purged ${out.resets} expired password-reset tokens`);
      })
      .catch((err) => console.error(`Purge failed: ${err.message}`));
  await purge();
  const timers = [setInterval(purge, 3600_000).unref()];
  if (mailer) timers.push(setInterval(() => deliverWaitlist({ db, mailer }).catch(() => console.error('Waitlist mail failed')), 60_000).unref());
  if (mailer) timers.push(setInterval(() => deliverFeedback({ db, mailer }).catch(() => console.error('Feedback mail failed')), 60_000).unref());
  const siteRoot = process.env.SITE_ROOT;
  let server;
  if (siteRoot) {
    const { staticServer } = await import('../../tools/server.js');
    const { createAiHandler } = await import('../../tools/ai-api.js');
    server = staticServer(siteRoot, undefined, app, createAiHandler({ authorize: identify, usage: aiUsage }));
  } else server = require('node:http').createServer(app);
  server.listen(config.port, config.host, () => console.log(`DSLKit server listening on ${config.host}:${server.address().port}`));
  const stop = () => {
    timers.forEach(clearInterval);
    server.close(() => db.sequelize.close().then(() => process.exit(0)));
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

// Only a name taken from this fixed list is printed, never text built from the environment.
const VARIABLES = ['BCRYPT_ROUNDS', 'CORS_ORIGINS', 'DATABASE_URL', 'DB_DIALECT', 'JWT_SECRET', 'PORT', 'MAIL_OWNER_TO', 'RESEND_API_KEY', 'TRUST_PROXY'];

main().catch((err) => {
  const variable = err instanceof ConfigError ? VARIABLES.find((name) => name === err.variable) : undefined;
  console.error(
    variable ? `Startup failed: invalid configuration of ${variable}, see .env.example` : 'Startup failed: invalid configuration or unexpected error',
  );
  process.exit(1);
});
