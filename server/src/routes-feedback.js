'use strict';
const { randomUUID } = require('node:crypto');
const { Router } = require('express');
const { badRequest, tooMany } = require('./errors');
const { hasControl } = require('./schema');

const KINDS = new Set(['bug', 'idea', 'question']);
const LANGUAGES = new Set(['ru', 'en']);
const ADDRESS = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~.-]{1,64}@[A-Za-z0-9.-]+\.[A-Za-z]{2,63}$/;
const MESSAGE_MAX = 2000;
const DIAGRAM_MAX = 20000;
const TECH_KEYS = ['version', 'notation', 'language', 'screen', 'browser'];

// Only a fixed set of short strings is kept from the technical block; anything else is dropped.
function cleanTech(tech) {
  if (tech === undefined || tech === null) return null;
  if (typeof tech !== 'object' || Array.isArray(tech)) throw badRequest('validation_failed', 'Invalid report');
  const kept = {};
  for (const key of TECH_KEYS) {
    const value = tech[key];
    if (value === undefined) continue;
    if (typeof value !== 'string' || value.length > 200 || hasControl(value)) throw badRequest('validation_failed', 'Invalid report');
    kept[key] = value;
  }
  return JSON.stringify(kept);
}

function input(body) {
  const { kind, message, email, consent, language, tech, diagram } = body ?? {};
  const mail = typeof email === 'string' ? email.trim() : '';
  if (
    !KINDS.has(kind) ||
    typeof message !== 'string' ||
    message.trim().length < 1 ||
    message.length > MESSAGE_MAX ||
    hasControl(message, 'text') ||
    hasControl(mail) ||
    (email !== undefined && email !== null && typeof email !== 'string') ||
    (mail && (mail.length > 120 || !ADDRESS.test(mail))) ||
    consent !== true ||
    !LANGUAGES.has(language) ||
    (diagram !== undefined && diagram !== null && (typeof diagram !== 'string' || diagram.length > DIAGRAM_MAX || hasControl(diagram, 'text')))
  ) {
    throw badRequest('validation_failed', 'Invalid report');
  }
  return { kind, message: message.trim(), email: mail ? mail.toLowerCase() : null, language, tech: cleanTech(tech), diagram: diagram || null };
}

function feedbackRoutes({ db, tokens, limit, now, perIp = 5, perUser = 10, windowMinutes = 30 }) {
  const router = Router();
  const { FeedbackReport } = db;
  const byUser = limit.counter({ name: 'feedback-user', max: perUser, windowMinutes });
  // Signed-in people are recognised when a valid token comes along, guests still may write.
  async function who(req) {
    const [scheme, token] = (req.headers.authorization || '').split(' ');
    if (scheme !== 'Bearer' || !token) return null;
    try {
      const user = await db.User.findByPk(tokens.verifyAccess(token).sub);
      return user ? user.id : null;
    } catch {
      return null;
    }
  }
  router.post('/feedback', limit({ name: 'feedback', max: perIp, windowMinutes }), async (req, res) => {
    // A filled hidden field means a bot: answered like a success, nothing is stored.
    if (typeof req.body?.website === 'string' && req.body.website !== '') return res.status(202).json({ status: 'received' });
    const userId = await who(req);
    if (userId) {
      if (await byUser.blocked(userId)) throw tooMany('rate_limited', 'Too many requests', await byUser.retryAfter(userId));
      await byUser.add(userId);
    }
    const values = input(req.body);
    const at = new Date(now());
    await FeedbackReport.create({ ...values, id: randomUUID(), userId, createdAt: at, nextAttemptAt: at });
    res.status(202).json({ status: 'received' });
  });
  return router;
}

module.exports = { feedbackRoutes };
