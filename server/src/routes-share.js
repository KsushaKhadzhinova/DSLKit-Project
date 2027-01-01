'use strict';
const crypto = require('node:crypto');
const express = require('express');
const { Op } = require('sequelize');
const { validateBody, isUuid } = require('./schema');
const { HttpError, badRequest, conflict, notFound } = require('./errors');
const { sha256 } = require('./tokens');

const RESPONSE_HEADERS = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };

// Read-only public links. The owner (or an admin) creates and revokes them; anyone holding the token reads the diagram, nothing else.
// The token is 256 random bits, stored as a hash, sent in a POST body (never in a URL that logs would keep),
// and every miss (unknown, revoked, expired, project trashed) is the same 404, so a guess tells nothing.
function shareManageRoutes({ router, db, load, need, limits, now }) {
  const { ShareLink } = db;
  const unconfirmed = () => new HttpError(403, 'email_unconfirmed', 'Confirm your email address first');
  const view = (l) => ({ id: l.id, expiresAt: l.expiresAt, createdAt: l.createdAt });

  router.get('/projects/:id/share-links', async (req, res) => {
    const { project, access } = await load(req);
    need(access, 'manage');
    const rows = await ShareLink.findAll({
      where: { projectId: project.id, expiresAt: { [Op.gt]: new Date(now()) } },
      order: [
        ['createdAt', 'ASC'],
        ['id', 'ASC'],
      ],
      limit: limits.shareLinksPerProject,
    });
    res.json({ items: rows.map(view) });
  });

  // The token is in this answer and nowhere else: it cannot be shown again.
  router.post('/projects/:id/share-links', async (req, res) => {
    const { project, access } = await load(req);
    need(access, 'manage');
    if (!req.user.emailVerifiedAt) throw unconfirmed();
    const input = validateBody(req.body, 'shareLink');
    const days = input.days ?? limits.shareDaysDefault;
    if (days < 1 || days > limits.shareDaysMax)
      throw badRequest('validation_failed', 'Body must be valid', [{ field: 'days', message: `from 1 to ${limits.shareDaysMax}` }]);
    if (project.deletedAt) throw conflict('project_trashed', 'The project is in the trash, restore it first');
    await ShareLink.destroy({ where: { projectId: project.id, expiresAt: { [Op.lte]: new Date(now()) } } });
    if ((await ShareLink.count({ where: { projectId: project.id } })) >= limits.shareLinksPerProject)
      throw conflict('share_limit', 'The limit of public links of this project is reached, revoke one first');
    const token = crypto.randomBytes(32).toString('base64url');
    const link = await ShareLink.create({
      projectId: project.id,
      createdById: req.user.id,
      tokenHash: sha256(token),
      expiresAt: new Date(now() + days * 86400_000),
    });
    res.status(201).json({ link: { ...view(link), token } });
  });

  router.delete('/projects/:id/share-links/:linkId', async (req, res) => {
    const { project, access } = await load(req);
    need(access, 'manage');
    const removed = isUuid(req.params.linkId) ? await ShareLink.destroy({ where: { id: req.params.linkId, projectId: project.id } }) : 0;
    if (!removed) throw notFound();
    res.status(204).end();
  });
}

// The public reader: no account, no cookies, rate limited per client address.
function shareViewRoutes({ db, limit, limits, now }) {
  const router = express.Router();
  const { ShareLink, Project, User } = db;
  const rate = limit({ name: 'share-view', max: limits.shareViewRateMax, windowMinutes: limits.shareViewRateWindowMinutes });

  router.post('/shared/view', rate, async (req, res) => {
    const { token } = validateBody(req.body, 'shareView');
    const link = await ShareLink.findOne({
      where: { tokenHash: sha256(token), expiresAt: { [Op.gt]: new Date(now()) } },
      include: { model: Project, as: 'project', include: { model: User, as: 'owner', attributes: ['displayName'] } },
    });
    if (!link || link.project.deletedAt) throw notFound();
    const p = link.project;
    res.set(RESPONSE_HEADERS).json({
      project: {
        title: p.title,
        description: p.description,
        notation: p.notation,
        mode: p.mode ?? 'strict',
        kind: p.kind ?? 'diagram',
        source: p.source,
        owner: { displayName: p.owner.displayName },
        updatedAt: p.updatedAt,
      },
      expiresAt: link.expiresAt,
      readOnly: true,
    });
  });
  return router;
}

module.exports = { shareManageRoutes, shareViewRoutes };
