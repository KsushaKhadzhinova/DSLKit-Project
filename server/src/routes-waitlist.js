'use strict';
const { randomUUID } = require('node:crypto');
const { Router } = require('express');
const { badRequest } = require('./errors');
const { requireAction } = require('./middleware');
const { parseListQuery, hasControl } = require('./schema');

const NOTATIONS = new Set(['idef0', 'dfd', 'erd', 'bpmn', 'uml', 'petri']);
const LANGUAGES = new Set(['ru', 'en']);
const ADDRESS = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~.-]{1,64}@[A-Za-z0-9.-]+\.[A-Za-z]{2,63}$/;
const NAME = /^\p{L}[\p{L}' ’-]{1,59}$/u;

function input(body) {
  const { name, email, notation, team, comment, consent, language } = body ?? {};
  if (
    typeof name !== 'string' ||
    !NAME.test(name.trim()) ||
    typeof email !== 'string' ||
    email.length > 120 ||
    !ADDRESS.test(email.trim()) ||
    !NOTATIONS.has(notation) ||
    !Number.isInteger(team) ||
    team < 0 ||
    team > 500 ||
    typeof comment !== 'string' ||
    comment.length > 500 ||
    hasControl(comment, 'text') ||
    hasControl(email) ||
    consent !== true ||
    !LANGUAGES.has(language)
  ) {
    throw badRequest('validation_failed', 'Invalid application');
  }
  return { name: name.trim(), email: email.trim().toLowerCase(), notation, team, comment: comment.trim(), language };
}

function waitlistRoutes({ db, authenticate, limit, now }) {
  const router = Router();
  const { WaitlistRequest } = db;
  router.post('/waitlist', limit({ name: 'waitlist', max: 5, windowMinutes: 30 }), async (req, res) => {
    if (typeof req.body?.website === 'string' && req.body.website !== '') return res.status(202).json({ status: 'received' });
    const values = input(req.body);
    const at = new Date(now());
    await WaitlistRequest.bulkCreate([{ ...values, id: randomUUID(), createdAt: at, nextAttemptAt: at }], { ignoreDuplicates: true });
    res.status(202).json({ status: 'received' });
  });
  router.get('/waitlist', authenticate, requireAction('waitlist.read'), async (req, res) => {
    const { page, pageSize, offset } = parseListQuery(req.query, { sorts: ['createdAt'] });
    const { rows, count } = await WaitlistRequest.findAndCountAll({
      attributes: { exclude: ['nextAttemptAt'] },
      order: [
        ['createdAt', 'DESC'],
        ['id', 'ASC'],
      ],
      limit: pageSize,
      offset,
    });
    res.json({ items: rows, total: count, page, pageSize });
  });
  return router;
}

module.exports = { waitlistRoutes };
