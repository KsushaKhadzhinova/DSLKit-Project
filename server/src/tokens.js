'use strict';
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const { Op } = require('sequelize');
const { unauthorized } = require('./errors');

const ISSUER = 'dslkit-editor-server';
const AUDIENCE = 'dslkit-editor';
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

// Time always comes from the injected clock so tests need no real waiting.
function createTokens({ config, db, now }) {
  const { limits } = config;
  const nowSec = () => Math.floor(now() / 1000);

  function signAccess(userId) {
    const iat = nowSec();
    const exp = iat + limits.accessTokenMinutes * 60;
    return { token: jwt.sign({ sub: userId, iat, exp, iss: ISSUER, aud: AUDIENCE }, config.jwtSecret, { algorithm: 'HS256' }), expiresIn: exp - iat };
  }

  function verifyAccess(token) {
    try {
      return jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'], issuer: ISSUER, audience: AUDIENCE, clockTimestamp: nowSec() });
    } catch (err) {
      throw err instanceof jwt.TokenExpiredError ? unauthorized('token_expired', 'Access token expired') : unauthorized();
    }
  }

  async function issueRefresh(userId) {
    const token = crypto.randomBytes(48).toString('base64url');
    await db.RefreshToken.create({ userId, tokenHash: sha256(token), expiresAt: new Date(now() + limits.refreshTokenDays * 86400_000) });
    // Keep only the newest N sessions per user. Only usable tokens count: rotated and revoked rows stay until they expire
    // (retention.js), because presenting one of them is how theft is noticed.
    const live = await db.RefreshToken.findAll({
      where: { userId, revokedAt: null, expiresAt: { [Op.gt]: new Date(now()) } },
      attributes: ['id'],
      order: [['id', 'DESC']],
    });
    const excess = live.slice(limits.maxRefreshTokensPerUser).map((r) => r.id);
    if (excess.length) await db.RefreshToken.destroy({ where: { id: excess } });
    return token;
  }

  // Rotation: a used token is revoked; presenting a revoked one means theft, so every session of the user ends.
  async function rotateRefresh(token) {
    const row = await db.RefreshToken.findOne({ where: { tokenHash: sha256(token) } });
    if (!row) throw unauthorized('invalid_refresh', 'Invalid refresh token');
    const reject = () => unauthorized('invalid_refresh', 'Invalid refresh token');
    const revokeAll = () => db.RefreshToken.update({ revokedAt: new Date(now()) }, { where: { userId: row.userId, revokedAt: null } });
    if (row.revokedAt) {
      // A retry shortly after a rotation is a lost response, not theft: it gets a fresh token and the session lives on.
      const graceMs = limits.refreshGraceSeconds * 1000;
      if (row.rotatedAt && now() - row.rotatedAt.getTime() <= graceMs && now() - row.rotatedAt.getTime() >= 0 && row.expiresAt.getTime() > now())
        return { userId: row.userId, refreshToken: await issueRefresh(row.userId) };
      await revokeAll();
      throw reject();
    }
    if (row.expiresAt.getTime() <= now()) throw reject();
    // Conditional update: of several parallel uses of one token only one can win; the rest are replays.
    const [won] = await db.RefreshToken.update({ revokedAt: new Date(now()), rotatedAt: new Date(now()) }, { where: { id: row.id, revokedAt: null } });
    if (won !== 1) {
      // Lost the race against a parallel use of the same token: treated as a retry inside the grace window.
      const fresh = await db.RefreshToken.findByPk(row.id);
      if (fresh?.rotatedAt && now() - fresh.rotatedAt.getTime() <= limits.refreshGraceSeconds * 1000)
        return { userId: row.userId, refreshToken: await issueRefresh(row.userId) };
      await revokeAll();
      throw reject();
    }
    return { userId: row.userId, refreshToken: await issueRefresh(row.userId) };
  }

  async function revokeAllRefresh(userId, transaction) {
    // Also the rotated ones lose their grace: a token used just before a password reset must not bring the session back.
    await db.RefreshToken.update({ revokedAt: new Date(now()) }, { where: { userId, revokedAt: null }, transaction });
    await db.RefreshToken.update({ rotatedAt: null }, { where: { userId }, transaction });
  }

  async function revokeRefresh(token) {
    await db.RefreshToken.update({ revokedAt: new Date(now()) }, { where: { tokenHash: sha256(token), revokedAt: null } });
  }

  return { signAccess, verifyAccess, issueRefresh, rotateRefresh, revokeRefresh, revokeAllRefresh };
}

module.exports = { createTokens, sha256 };
