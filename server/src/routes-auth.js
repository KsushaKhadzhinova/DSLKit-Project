'use strict';
const express = require('express');
const bcrypt = require('bcrypt');
const crypto = require('node:crypto');
const { UniqueConstraintError, Op } = require('sequelize');
const { validateBody } = require('./schema');
const { HttpError, unauthorized, badRequest, conflict, forbidden, tooMany } = require('./errors');
const { sha256 } = require('./tokens');
const { readRefreshCookie, isCookieClient, setRefreshCookie, clearRefreshCookie } = require('./cookie');

const ownUser = (u) => ({ id: u.id, email: u.email, displayName: u.displayName, role: u.role });

const MAIL_DOWN_MS = 5 * 60_000;

// A refusal of one recipient (4xx other than auth, timeout, rate limit) says nothing about the provider itself.
function isProviderFailure(error) {
  const status = error?.status;
  if (!Number.isInteger(status) || status < 400 || status >= 500) return true;
  return [401, 403, 408, 429].includes(status);
}

// Status and reason only: never the address, the link or the key.
function describeMailError(error) {
  const status = Number.isInteger(error?.status) ? error.status : 'none';
  const reason = String(error?.code ?? error?.name ?? 'Error')
    .replace(/[^\w.-]/g, '')
    .slice(0, 60);
  return `status=${status} reason=${reason}`;
}

function authRoutes({ loginLock, config, db, tokens, now, limit, authenticate, mailer, logger, mailConfigured = true, flushLog = async () => {} }) {
  const { limits } = config;
  const router = express.Router();
  let mailDownUntil = 0;
  // Compared against when the email is unknown, so timing does not reveal which emails exist.
  const dummyHash = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), config.bcryptRounds);
  const failedLogins = limit.counter({ name: 'login-failed', max: limits.loginFailedPerIpMax, windowMinutes: limits.loginFailedPerIpWindowMinutes });
  const invalid = () => unauthorized('invalid_credentials', 'Wrong email or password');

  // A wrong password is counted for the pair account and address (login-lock.js); the account row only shows the lock to the administrator.
  async function registerFailure(userId, ip, t) {
    if (loginLock.fail(userId, ip)) await db.User.update({ lockedUntil: new Date(t + loginLock.retryAfter(userId, ip) * 1000) }, { where: { id: userId } });
  }

  // The refresh token goes into the cookie; only a client without the cookie header (an older one) still gets it in the body.
  function sessionBody(req, res, user, refreshToken) {
    const access = tokens.signAccess(user.id);
    setRefreshCookie(res, config, refreshToken);
    const body = { user: ownUser(user), accessToken: access.token, expiresIn: access.expiresIn };
    return isCookieClient(req) ? body : { ...body, refreshToken };
  }
  async function session(req, res, user) {
    return sessionBody(req, res, user, await tokens.issueRefresh(user.id));
  }

  // A token in the body works as before; one from the cookie needs the custom header, which a page of another site cannot add.
  function refreshTokenOf(req, res) {
    const input = validateBody(req.body, 'token');
    if (input.refreshToken !== undefined) return input.refreshToken;
    const cookie = readRefreshCookie(req);
    if (cookie !== null && !isCookieClient(req)) throw forbidden('Missing X-Requested-With header');
    if (cookie === null) {
      clearRefreshCookie(res, config);
      throw unauthorized('invalid_refresh', 'Invalid refresh token');
    }
    return cookie;
  }

  const mailGate = () => {
    // Answered the same for every address, so it reveals nothing; without mail the letter would never come.
    if (config.production && !mailConfigured) throw new HttpError(503, 'mail_unavailable', 'E-mail is not available on this server');
    if (now() < mailDownUntil) throw new HttpError(503, 'mail_unavailable', 'The letter could not be sent just now, try again in a few minutes');
  };
  const linkBase = (language) => `${config.siteUrl}${language === 'en' ? '/en' : ''}/app`;
  // The letter goes out after the answer; a failure marks the provider down and the link that never left is revoked.
  function sendLater(send, label, onFail) {
    Promise.resolve()
      .then(send)
      .then(() => {
        mailDownUntil = 0;
      })
      .catch(async (error) => {
        if (isProviderFailure(error)) mailDownUntil = now() + MAIL_DOWN_MS;
        logger.error(`${label} mail failed: ${describeMailError(error)}`);
        await onFail?.().catch(() => logger.error(`${label} link could not be revoked`));
      });
  }
  // One letter per account in the pause, whatever address asks: a victim cannot be flooded and their link stays valid.
  async function hasLiveConfirmation(userId) {
    const fresh = new Date(now() + (limits.emailConfirmTokenMinutes - limits.emailConfirmPauseMinutes) * 60_000);
    return Boolean(await db.EmailConfirmation.findOne({ where: { userId, usedAt: null, expiresAt: { [Op.gt]: fresh } } }));
  }
  async function sendConfirmation(user, language) {
    const token = crypto.randomBytes(32).toString('base64url');
    const expiresAt = new Date(now() + limits.emailConfirmTokenMinutes * 60_000);
    const row = await db.transaction(async (transaction) => {
      await db.EmailConfirmation.update({ usedAt: new Date(now()) }, { where: { userId: user.id, usedAt: null }, transaction });
      return db.EmailConfirmation.create({ userId: user.id, tokenHash: sha256(token), expiresAt }, { transaction });
    });
    sendLater(
      () => mailer.sendEmailConfirmation({ to: user.email, link: `${linkBase(language)}/confirm.html#token=${token}`, expiresAt, language }),
      'Email confirmation',
      () => db.EmailConfirmation.update({ usedAt: new Date(now()) }, { where: { id: row.id, usedAt: null } }),
    );
  }
  // The address of a taken account hears about the attempt, at most once in the pause.
  const noticed = new Map();
  function sendNotice(user, language) {
    const t = now();
    const pause = limits.emailConfirmPauseMinutes * 60_000;
    for (const [id, at] of noticed) if (t - at >= pause) noticed.delete(id);
    if (noticed.has(user.id)) return;
    noticed.set(user.id, t);
    sendLater(() => mailer.sendRegistrationNotice({ to: user.email, link: `${linkBase(language)}/login.html`, language }), 'Registration notice');
  }

  router.post('/auth/register', limit({ name: 'register', max: limits.registerRateMax, windowMinutes: limits.registerRateWindowMinutes }), async (req, res) => {
    const input = validateBody(req.body, 'register');
    mailGate();
    const existing = await db.User.findOne({ where: { email: input.email } });
    // The answer is the same whether the address is new, waiting for its link or taken: nothing here tells which.
    if (existing?.emailVerifiedAt) sendNotice(existing, input.language);
    else if (existing) {
      // Nothing of the new try is kept: the first one is only reminded by a fresh letter, so a stranger cannot change the account.
      if (!(await hasLiveConfirmation(existing.id))) await sendConfirmation(existing, input.language);
    } else {
      let user = null;
      try {
        // No password yet: it is chosen with the link, so only the owner of the mailbox can set it. The stored hash is of a secret nobody knows.
        // The role is never taken from input: every self-registered account is a plain user, inactive until the link is used.
        user = await db.User.create({ email: input.email, passwordHash: dummyHash, displayName: input.displayName, role: 'user' });
      } catch (err) {
        if (!(err instanceof UniqueConstraintError)) throw err;
      }
      if (user) await sendConfirmation(user, input.language);
    }
    res.status(202).json({ status: 'confirmation_sent' });
  });

  router.post(
    '/auth/confirm-email',
    limit({ name: 'email-confirm', max: limits.emailConfirmRateMax, windowMinutes: limits.emailConfirmRateWindowMinutes }),
    async (req, res) => {
      const input = validateBody(req.body, 'confirmEmail');
      const bad = () => badRequest('invalid_confirm_token', 'The confirmation link is invalid or expired');
      const row = await db.EmailConfirmation.findOne({ where: { tokenHash: sha256(input.token) } });
      if (!row || row.usedAt || row.expiresAt.getTime() <= now()) throw bad();
      const passwordHash = await bcrypt.hash(input.password, config.bcryptRounds);
      const done = await db.transaction(async (transaction) => {
        const [won] = await db.EmailConfirmation.update({ usedAt: new Date(now()) }, { where: { id: row.id, usedAt: null }, transaction });
        if (won !== 1) return false;
        await db.EmailConfirmation.update({ usedAt: new Date(now()) }, { where: { userId: row.userId, usedAt: null }, transaction });
        await db.User.update(
          { passwordHash, passwordChangedAt: new Date(now()), emailVerifiedAt: new Date(now()) },
          { where: { id: row.userId, emailVerifiedAt: null }, transaction, hooks: false },
        );
        return true;
      });
      const user = done && (await db.User.findByPk(row.userId));
      if (!user) throw bad();
      res.json(await session(req, res, user));
    },
  );

  router.post(
    '/auth/confirm-email/resend',
    limit({ name: 'email-resend', max: limits.emailConfirmResendRateMax, windowMinutes: limits.emailConfirmResendRateWindowMinutes }),
    async (req, res) => {
      const input = validateBody(req.body, 'confirmResend');
      mailGate();
      const user = await db.User.findOne({ where: { email: input.email } });
      if (user && !user.emailVerifiedAt && !(await hasLiveConfirmation(user.id))) await sendConfirmation(user, input.language);
      res.status(202).json({ status: 'confirmation_sent' });
    },
  );

  router.post('/auth/login', limit({ name: 'login', max: limits.loginRateMax, windowMinutes: limits.loginRateWindowMinutes }), async (req, res) => {
    const input = validateBody(req.body, 'login');
    if (await failedLogins.blocked(req.ip)) throw tooMany('rate_limited', 'Too many failed sign-in attempts', await failedLogins.retryAfter(req.ip));
    const user = await db.User.findOne({ where: { email: input.email.trim().toLowerCase() } });
    if (!user) {
      await bcrypt.compare(input.password, dummyHash);
      await failedLogins.add(req.ip);
      throw invalid();
    }
    const t = now();
    // A locked account answers like a wrong password: the lock must not reveal that the account exists.
    if (loginLock.retryAfter(user.id, req.ip) > 0) {
      await bcrypt.compare(input.password, dummyHash);
      await failedLogins.add(req.ip);
      throw invalid();
    }
    if (!(await bcrypt.compare(input.password, user.passwordHash))) {
      await failedLogins.add(req.ip);
      await registerFailure(user.id, req.ip, t);
      throw invalid();
    }
    loginLock.succeed(user.id, req.ip);
    if (user.failedAttempts || user.lockedUntil) await user.update({ failedAttempts: 0, lockedUntil: null });
    res.json(await session(req, res, user));
  });

  router.post('/auth/refresh', limit({ name: 'refresh', max: limits.refreshRateMax, windowMinutes: limits.refreshRateWindowMinutes }), async (req, res) => {
    const presented = refreshTokenOf(req, res);
    let rotated;
    try {
      rotated = await tokens.rotateRefresh(presented);
    } catch (err) {
      clearRefreshCookie(res, config);
      throw err;
    }
    const user = await db.User.findByPk(rotated.userId);
    if (!user) throw unauthorized('invalid_refresh', 'Invalid refresh token');
    res.json(sessionBody(req, res, user, rotated.refreshToken));
  });

  router.post('/auth/logout', async (req, res) => {
    const input = validateBody(req.body, 'token');
    const cookie = readRefreshCookie(req);
    if (input.refreshToken === undefined && cookie !== null && !isCookieClient(req)) throw forbidden('Missing X-Requested-With header');
    const token = input.refreshToken ?? cookie;
    if (token !== null) await tokens.revokeRefresh(token);
    clearRefreshCookie(res, config);
    res.status(204).end();
  });

  router.post(
    '/auth/password-reset/request',
    limit({ name: 'reset-request', max: limits.passwordResetRequestRateMax, windowMinutes: limits.passwordResetRequestRateWindowMinutes }),
    async (req, res) => {
      const input = validateBody(req.body, 'resetRequest');
      // Answered the same for every address, so it reveals nothing; without mail the letter would never come.
      if (config.production && !mailConfigured) throw new HttpError(503, 'mail_unavailable', 'Password reset by e-mail is not available on this server');
      // Decided before the account is looked up and the same for every address, so it cannot tell whether one exists.
      if (now() < mailDownUntil) throw new HttpError(503, 'mail_unavailable', 'The letter could not be sent just now, try again in a few minutes');
      const user = await db.User.findOne({ where: { email: input.email } });
      // One letter per account in the pause, whatever address asks: a victim cannot be flooded and their link stays valid.
      const fresh = new Date(now() + (limits.passwordResetTokenMinutes - limits.passwordResetPauseMinutes) * 60_000);
      const recent = user && (await db.PasswordReset.findOne({ where: { userId: user.id, usedAt: null, expiresAt: { [Op.gt]: fresh } } }));
      if (user && !recent) {
        const token = crypto.randomBytes(32).toString('base64url');
        const expiresAt = new Date(now() + limits.passwordResetTokenMinutes * 60_000);
        const row = await db.transaction(async (transaction) => {
          await db.PasswordReset.update({ usedAt: new Date(now()) }, { where: { userId: user.id, usedAt: null }, transaction });
          return db.PasswordReset.create({ userId: user.id, tokenHash: sha256(token), expiresAt }, { transaction });
        });
        Promise.resolve()
          .then(() =>
            mailer.sendPasswordReset({
              to: user.email,
              link: `${config.siteUrl}${input.language === 'en' ? '/en' : ''}/app/reset.html#token=${token}`,
              expiresAt,
              language: input.language,
            }),
          )
          .then(() => {
            mailDownUntil = 0;
          })
          .catch(async (error) => {
            // The link that never left must not stay usable; the provider is marked down for every address alike.
            if (isProviderFailure(error)) mailDownUntil = now() + MAIL_DOWN_MS;
            logger.error(`Password reset mail failed: ${describeMailError(error)}`);
            await db.PasswordReset.update({ usedAt: new Date(now()) }, { where: { id: row.id, usedAt: null } }).catch(() =>
              logger.error('Password reset link could not be revoked'),
            );
          });
      }
      res.status(202).json({ status: 'accepted' });
    },
  );

  router.post(
    '/auth/password-reset/confirm',
    limit({ name: 'reset-confirm', max: limits.passwordResetConfirmRateMax, windowMinutes: limits.passwordResetConfirmRateWindowMinutes }),
    async (req, res) => {
      const input = validateBody(req.body, 'resetConfirm');
      const bad = () => badRequest('invalid_reset_token', 'The reset link is invalid or expired');
      const row = await db.PasswordReset.findOne({ where: { tokenHash: sha256(input.token) } });
      if (!row || row.usedAt || row.expiresAt.getTime() <= now()) throw bad();
      const passwordHash = await bcrypt.hash(input.password, config.bcryptRounds);
      const done = await db.transaction(async (transaction) => {
        const [won] = await db.PasswordReset.update({ usedAt: new Date(now()) }, { where: { id: row.id, usedAt: null }, transaction });
        if (won !== 1) return false;
        await db.PasswordReset.update({ usedAt: new Date(now()) }, { where: { userId: row.userId, usedAt: null }, transaction });
        await db.User.update(
          { passwordHash, passwordChangedAt: new Date(now()), failedAttempts: 0, lockedUntil: null },
          { where: { id: row.userId }, transaction, hooks: false },
        );
        // The letter reached the mailbox of the owner, so it also confirms the address.
        await db.User.update({ emailVerifiedAt: new Date(now()) }, { where: { id: row.userId, emailVerifiedAt: null }, transaction, hooks: false });
        await tokens.revokeAllRefresh(row.userId, transaction);
        loginLock.clear(row.userId);
        return true;
      });
      if (!done) throw bad();
      res.status(204).end();
    },
  );

  router.get('/me', authenticate, (req, res) => res.json({ user: ownUser(req.user) }));

  router.delete(
    '/me',
    limit({ name: 'delete-account', max: limits.loginRateMax, windowMinutes: limits.loginRateWindowMinutes }),
    authenticate,
    async (req, res) => {
      const input = validateBody(req.body, 'deleteAccount');
      // 403, not 401: the session is fine, so the client must not try to renew it.
      if (!(await bcrypt.compare(input.password, req.user.passwordHash))) throw forbidden('Wrong password');
      await flushLog();
      await db.transaction(async (transaction) => {
        // Locking the administrators makes two of them deleting themselves at once take turns: the second sees one admin left.
        if (req.user.role === 'admin') {
          const admins = await db.User.findAll({ where: { role: 'admin' }, attributes: ['id'], transaction, lock: transaction.LOCK.UPDATE });
          if (admins.length === 1) throw conflict('last_admin', 'The last administrator cannot be deleted');
        }
        await db.RequestLog.destroy({ where: { userId: req.user.id }, transaction });
        await db.WaitlistRequest.destroy({ where: { email: req.user.email }, transaction });
        await db.FeedbackReport.destroy({ where: { userId: req.user.id }, transaction });
        // Projects, their versions and members, sessions and reset links go with the account.
        await req.user.destroy({ transaction });
      });
      req.user = undefined;
      res.status(204).end();
    },
  );

  return router;
}

module.exports = { authRoutes, ownUser };
