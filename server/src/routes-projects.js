'use strict';
const express = require('express');
const { Op, UniqueConstraintError } = require('sequelize');
const { validateBody, parseListQuery, isUuid } = require('./schema');
const { badRequest, conflict, forbidden, notFound, tooMany, tooLarge } = require('./errors');
const { projectAccess } = require('./permissions');
const { containsText, normalize } = require('./search');
const limits = require('../limits.json');
const { effectivePlan, limitsFor } = require('./plans');

// A board keeps its scene in the source and may be larger than the text of a diagram.
const needSourceFits = (kind, source) => {
  if (kind !== 'board' && source !== undefined && source.length > limits.sourceMax)
    throw badRequest('validation_failed', 'Body must be valid', [{ field: 'source', message: `at most ${limits.sourceMax} characters` }]);
};

const bytesOf = (text) => Buffer.byteLength(text, 'utf8');

const serialize = (p, access, { source = true } = {}) => ({
  id: p.id,
  title: p.title,
  description: p.description,
  notation: p.notation,
  mode: p.mode ?? 'strict',
  kind: p.kind ?? 'diagram',
  ...(source ? { source: p.source } : {}),
  visibility: p.visibility,
  owner: { id: p.owner.id, displayName: p.owner.displayName },
  access,
  rev: p.rev,
  clientId: p.clientId,
  trashedAt: p.deletedAt,
  createdAt: p.createdAt,
  updatedAt: p.updatedAt,
});

// The daily quota counts a calendar day in UTC: it renews at 00:00 UTC, the same rule as the client store (site/js/storage/projects.js).
const startOfUtcDay = (at) => {
  const d = new Date(at);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
};

function projectRoutes({ db, authenticate, now = Date.now, limits: configLimits = limits }) {
  const router = express.Router();
  const { sequelize, Project, ProjectMember, ProjectVersion, User } = db;
  async function snapshot(project, transaction) {
    await ProjectVersion.create(
      { projectId: project.id, rev: project.rev, title: project.title, notation: project.notation, source: project.source },
      { transaction },
    );
    const old = await ProjectVersion.findAll({
      where: { projectId: project.id },
      order: [['rev', 'DESC']],
      offset: limits.versionsKept,
      attributes: ['id'],
      transaction,
    });
    if (old.length) await ProjectVersion.destroy({ where: { id: { [Op.in]: old.map((v) => v.id) } }, transaction });
  }
  // Bytes (UTF-8), not characters: a text of two-byte letters takes twice the room.
  const size = (column) => (sequelize.getDialect() === 'postgres' ? `OCTET_LENGTH(${column})` : `LENGTH(CAST(${column} AS BLOB))`);
  // Bytes of source text held for an owner: projects (also trashed) plus their kept versions.
  async function usedBytes(ownerId, transaction) {
    const [rows] = await sequelize.query(
      `SELECT (SELECT COALESCE(SUM(${size('source')}), 0) FROM projects WHERE "ownerId" = :ownerId)
            + (SELECT COALESCE(SUM(${size('v.source')}), 0) FROM project_versions v JOIN projects p ON p.id = v."projectId" WHERE p."ownerId" = :ownerId) AS used`,
      { replacements: { ownerId }, transaction },
    );
    return Number(rows[0].used);
  }
  // Limits of the plan of an account (Free or Pro), read on each call so a plan change applies at once.
  const planLimits = (user) => limitsFor(configLimits, effectivePlan(user, now()));
  async function needRoom(ownerId, extra, transaction) {
    if (extra <= 0) return;
    const owner = await User.findByPk(ownerId, { transaction });
    if ((await usedBytes(ownerId, transaction)) + extra > planLimits(owner).storageBytesPerUser)
      throw tooLarge('storage_quota', 'The storage quota of the account is used up, delete some diagrams first');
  }
  // Row lock on the account whose limits are checked (PostgreSQL); SQLite runs one writer at a time anyway.
  const lockOwner = (ownerId, transaction) =>
    User.findByPk(ownerId, { attributes: ['id', 'createdDay', 'createdCount'], transaction, lock: transaction.LOCK.UPDATE });
  const ownerInclude = { model: User, as: 'owner', attributes: ['id', 'displayName'] };
  router.use('/projects', authenticate);

  // A bad id, a missing project and a project the caller may not see all end in the same 404.
  async function load(req) {
    if (!isUuid(req.params.id)) throw notFound();
    const project = await Project.findByPk(req.params.id, { include: ownerInclude });
    if (!project) throw notFound();
    const member = await ProjectMember.findOne({ where: { projectId: project.id, userId: req.user.id } });
    const access = projectAccess(req.user, project, member);
    // The trash is private: who may only read or edit a project does not see it there.
    if (!access.read || (project.deletedAt && !access.delete)) throw notFound();
    return { project, access };
  }
  const need = (access, right) => {
    if (!access[right]) throw forbidden();
  };

  router.get('/projects', async (req, res) => {
    const { page, pageSize, q, sort, order, offset } = parseListQuery(req.query, {
      sorts: ['updatedAt', 'createdAt', 'title'],
      extra: ['mine', 'visibility', 'trashed', 'full', 'updatedSince'],
    });
    const { mine, visibility, trashed, full, updatedSince } = req.query;
    const since = updatedSince === undefined ? null : new Date(updatedSince);
    if (updatedSince !== undefined && (typeof updatedSince !== 'string' || Number.isNaN(since.getTime())))
      throw badRequest('validation_failed', 'Invalid query', [{ field: 'updatedSince', message: 'ISO date' }]);
    if (full !== undefined && full !== 'true') throw badRequest('validation_failed', 'Invalid query', [{ field: 'full', message: 'true' }]);
    if (trashed !== undefined && !['true', 'false'].includes(trashed))
      throw badRequest('validation_failed', 'Invalid query', [{ field: 'trashed', message: 'true or false' }]);
    if (mine !== undefined && !['true', 'false'].includes(mine))
      throw badRequest('validation_failed', 'Invalid query', [{ field: 'mine', message: 'true or false' }]);
    if (visibility !== undefined && !['private', 'shared'].includes(visibility))
      throw badRequest('validation_failed', 'Invalid query', [{ field: 'visibility', message: 'private or shared' }]);

    const and = [{ deletedAt: trashed === 'true' ? { [Op.ne]: null } : null }];
    if (req.user.role !== 'admin') {
      const memberIds = (await ProjectMember.findAll({ where: { userId: req.user.id }, attributes: ['projectId'] })).map((m) => m.projectId);
      and.push({ [Op.or]: [{ ownerId: req.user.id }, { visibility: 'shared' }, { id: { [Op.in]: memberIds } }] });
    }
    // The trash is private, also of shared projects.
    if (mine === 'true' || (trashed === 'true' && req.user.role !== 'admin')) and.push({ ownerId: req.user.id });
    if (visibility) and.push({ visibility });
    if (since) and.push({ updatedAt: { [Op.gt]: since } });
    if (q) and.push(containsText(sequelize, '"Project"."searchText"', q));

    const { rows, count } = await Project.findAndCountAll({
      where: { [Op.and]: and },
      include: ownerInclude,
      order: [
        [sort, order.toUpperCase()],
        ['id', 'ASC'],
      ],
      limit: pageSize,
      offset,
    });
    const members = await ProjectMember.findAll({ where: { userId: req.user.id, projectId: { [Op.in]: rows.map((p) => p.id) } } });
    const items = rows.map((p) =>
      serialize(
        p,
        projectAccess(
          req.user,
          p,
          members.find((m) => m.projectId === p.id),
        ).level,
        { source: full === 'true' },
      ),
    );
    res.json({ items, page, pageSize, total: count });
  });

  router.post('/projects', async (req, res) => {
    const input = validateBody(req.body, 'projectCreate');
    needSourceFits(input.kind, input.source);
    const known = () => Project.findOne({ where: { ownerId: req.user.id, clientId: input.clientId }, include: ownerInclude });
    const existing = async () => {
      const found = await known();
      return found ? res.json({ project: serialize(found, 'owner'), existing: true }) : null;
    };
    if (input.clientId !== undefined && (await existing())) return undefined;
    const mine = planLimits(req.user);
    let project;
    try {
      project = await db.transaction(async (transaction) => {
        // The checks and the insert are one step under a lock on the owner: parallel requests take turns, so none passes a limit that another has just used up.
        const owner = await lockOwner(req.user.id, transaction);
        if ((await Project.count({ where: { ownerId: req.user.id }, transaction })) >= mine.projectsPerUser)
          throw conflict('project_limit', 'The limit of projects is reached, delete some first');
        // Free plan: new diagrams per calendar day (UTC), counted on the account so neither clearing browser storage nor deleting a diagram resets it.
        const today = startOfUtcDay(now()).toISOString().slice(0, 10);
        const made = owner.createdDay === today ? owner.createdCount : 0;
        if (req.user.role !== 'admin' && made >= mine.projectsPerDay) throw tooMany('daily_limit', 'The limit of new diagrams per day is reached', 3600);
        await owner.update({ createdDay: today, createdCount: made + 1 }, { transaction, hooks: false });
        await needRoom(req.user.id, bytesOf(input.source ?? '') * 2, transaction);
        const created = await Project.create({ ...input, ownerId: req.user.id }, { transaction });
        await snapshot(created, transaction);
        return created;
      });
    } catch (err) {
      if (err instanceof UniqueConstraintError && input.clientId !== undefined && (await existing())) return undefined;
      throw err;
    }
    project.owner = req.user;
    return res.status(201).json({ project: serialize(project, 'owner') });
  });

  router.get('/projects/:id', async (req, res) => {
    const { project, access } = await load(req);
    res.json({ project: serialize(project, access.level) });
  });

  router.patch('/projects/:id', async (req, res) => {
    const { project, access } = await load(req);
    need(access, 'write');
    const input = validateBody(req.body, 'projectUpdate', { requireAny: true });
    // Writers of a shared project may edit content, but only the owner or an admin decides who can see it.
    if (input.visibility !== undefined) need(access, 'manage');
    if (project.deletedAt) throw conflict('project_trashed', 'The project is in the trash, restore it first');
    const { baseRev, ...fields } = input;
    needSourceFits(project.kind, fields.source);
    if (baseRev !== undefined && baseRev !== project.rev) {
      const current = serialize(project, access.level);
      return res.status(409).json({ error: { code: 'rev_conflict', message: 'The project was changed by someone else', current } });
    }
    // A save that changes nothing (Ctrl+S again) keeps the revision: versions that repeat the same content would push the older ones out.
    if (Object.entries(fields).every(([key, value]) => project[key] === value)) return res.json({ project: serialize(project, access.level) });
    const next = { ...fields, rev: project.rev + 1 };
    next.searchText = normalize(`${next.title ?? project.title} ${next.description ?? project.description}`);
    const saved = await db.transaction(async (transaction) => {
      // Every change adds a version that copies the text, so the quota is read under the lock of the owner for any change, not only a change of the text.
      await lockOwner(project.ownerId, transaction);
      const length = bytesOf(fields.source ?? project.source);
      await needRoom(project.ownerId, length + Math.max(0, length - bytesOf(project.source)), transaction);
      const [changed] = await Project.update(next, { where: { id: project.id, rev: project.rev }, hooks: false, transaction });
      await project.reload({ transaction });
      if (changed) await snapshot(project, transaction);
      return changed;
    });
    if (!saved) {
      const current = serialize(project, access.level);
      return res.status(409).json({ error: { code: 'rev_conflict', message: 'The project was changed by someone else', current } });
    }
    return res.json({ project: serialize(project, access.level) });
  });

  async function setTrashed(project, deletedAt) {
    const [changed] = await Project.update({ deletedAt }, { where: { id: project.id }, hooks: false });
    if (!changed) throw notFound();
    project.deletedAt = deletedAt;
  }

  router.post('/projects/:id/trash', async (req, res) => {
    const { project, access } = await load(req);
    need(access, 'delete');
    // One conditional write: a parallel DELETE that has removed the row meanwhile turns this into a 404, not a 200 for a project that is gone.
    if (!project.deletedAt) await setTrashed(project, new Date());
    res.json({ project: serialize(project, access.level) });
  });

  router.post('/projects/:id/restore', async (req, res) => {
    const { project, access } = await load(req);
    need(access, 'delete');
    if (project.deletedAt) await setTrashed(project, null);
    res.json({ project: serialize(project, access.level) });
  });

  router.get('/projects/:id/versions', async (req, res) => {
    const { project } = await load(req);
    const rows = await ProjectVersion.findAll({
      where: { projectId: project.id },
      order: [['rev', 'DESC']],
      attributes: ['rev', 'title', 'notation', 'createdAt'],
      limit: limits.versionsKept,
    });
    res.json({ items: rows.map((v) => ({ rev: v.rev, title: v.title, notation: v.notation, createdAt: v.createdAt })) });
  });

  router.get('/projects/:id/versions/:rev', async (req, res) => {
    const { project } = await load(req);
    const version = /^\d{1,9}$/.test(req.params.rev) ? await ProjectVersion.findOne({ where: { projectId: project.id, rev: Number(req.params.rev) } }) : null;
    if (!version) throw notFound();
    res.json({ version: { rev: version.rev, title: version.title, notation: version.notation, source: version.source, createdAt: version.createdAt } });
  });

  router.delete('/projects/:id', async (req, res) => {
    const { project, access } = await load(req);
    need(access, 'delete');
    // The first of parallel deletes removes the row, the others find nothing and answer 404 like any request for a missing project.
    if (!(await Project.destroy({ where: { id: project.id } }))) throw notFound();
    res.status(204).end();
  });

  router.get('/projects/:id/members', async (req, res) => {
    const { project, access } = await load(req);
    need(access, 'manage');
    const rows = await ProjectMember.findAll({
      where: { projectId: project.id },
      include: { model: User, as: 'user', attributes: ['displayName'] },
      order: [['userId', 'ASC']],
      limit: configLimits.membersMax,
    });
    res.json({ items: rows.map((m) => ({ userId: m.userId, displayName: m.user.displayName, access: m.access })) });
  });

  router.put('/projects/:id/members/:userId', async (req, res) => {
    const { project, access } = await load(req);
    need(access, 'manage');
    const input = validateBody(req.body, 'member');
    if (!isUuid(req.params.userId) || !(await User.findByPk(req.params.userId))) throw notFound();
    if (req.params.userId === project.ownerId)
      throw badRequest('validation_failed', 'The owner is already a member', [{ field: 'userId', message: 'is the owner' }]);
    await ProjectMember.upsert({ projectId: project.id, userId: req.params.userId, access: input.access });
    res.json({ member: { userId: req.params.userId, access: input.access } });
  });

  router.delete('/projects/:id/members/:userId', async (req, res) => {
    const { project, access } = await load(req);
    need(access, 'manage');
    const removed = isUuid(req.params.userId) ? await ProjectMember.destroy({ where: { projectId: project.id, userId: req.params.userId } }) : 0;
    if (!removed) throw notFound();
    res.status(204).end();
  });

  return router;
}

module.exports = { projectRoutes, startOfUtcDay };
