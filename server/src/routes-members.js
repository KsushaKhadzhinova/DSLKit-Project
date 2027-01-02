'use strict';
const { Op } = require('sequelize');
const { validateBody, isUuid } = require('./schema');
const { HttpError, badRequest, conflict, notFound } = require('./errors');
const { legacyAccess } = require('./permissions');
const { effectivePlan, limitsFor } = require('./plans');

// Participants of a project: members with a role, and invitations by email that become members once accepted.
// `load` and `need` are the project lookup and the right check of the project routes, shared so both answer alike.
// The log keeps the first letter and the domain only: enough to trace a failure, not enough to collect addresses.
function maskEmail(email) {
  return `${email[0]}***${email.slice(email.lastIndexOf('@'))}`;
}

function memberRoutes({ router, db, authenticate, load, need, mailer, logger, siteUrl, limit, limits, now }) {
  const { ProjectMember, ProjectInvitation, Project, User } = db;
  const unconfirmed = () => new HttpError(403, 'email_unconfirmed', 'Confirm your email address first');
  const needConfirmed = (user) => {
    if (!user.emailVerifiedAt) throw unconfirmed();
  };
  const invitationRate = limit({ name: 'invite', max: limits.invitationRateMax, windowMinutes: limits.invitationRateWindowMinutes });
  const expiry = () => new Date(now() + limits.invitationDays * 86400_000);

  router.get('/projects/:id/members', async (req, res) => {
    const { project, access } = await load(req);
    need(access, 'manage');
    const rows = await ProjectMember.findAll({
      where: { projectId: project.id },
      include: { model: User, as: 'user', attributes: ['displayName'] },
      order: [['userId', 'ASC']],
      limit: limits.membersMax,
    });
    res.json({ items: rows.map((m) => ({ userId: m.userId, displayName: m.user.displayName, role: m.role })) });
  });

  // Changes the role of someone who is already a member; people join only through an invitation.
  router.put('/projects/:id/members/:userId', async (req, res) => {
    const { project, access } = await load(req);
    need(access, 'manage');
    const input = validateBody(req.body, 'member');
    if (req.params.userId === project.ownerId)
      throw badRequest('validation_failed', 'The owner is already a member', [{ field: 'userId', message: 'is the owner' }]);
    const [changed] = isUuid(req.params.userId)
      ? await ProjectMember.update({ role: input.role, access: legacyAccess(input.role) }, { where: { projectId: project.id, userId: req.params.userId } })
      : [0];
    if (!changed) throw notFound();
    res.json({ member: { userId: req.params.userId, role: input.role } });
  });

  // The owner or an admin removes anyone; a member may remove themself (leave the project).
  router.delete('/projects/:id/members/:userId', async (req, res) => {
    const { project, access } = await load(req);
    if (req.params.userId !== req.user.id) need(access, 'manage');
    const removed = isUuid(req.params.userId) ? await ProjectMember.destroy({ where: { projectId: project.id, userId: req.params.userId } }) : 0;
    if (!removed) throw notFound();
    res.status(204).end();
  });

  router.get('/projects/:id/invitations', async (req, res) => {
    const { project, access } = await load(req);
    need(access, 'manage');
    const rows = await ProjectInvitation.findAll({
      where: { projectId: project.id },
      order: [
        ['createdAt', 'ASC'],
        ['id', 'ASC'],
      ],
      limit: limits.membersMax,
    });
    res.json({ items: rows.map((i) => ({ id: i.id, email: i.email, role: i.role, expiresAt: i.expiresAt })) });
  });

  router.post('/projects/:id/invitations', invitationRate, async (req, res) => {
    const { project, access } = await load(req);
    need(access, 'manage');
    // Only a signed-in account with a confirmed email may invite.
    needConfirmed(req.user);
    const input = validateBody(req.body, 'invitation');
    if (project.deletedAt) throw conflict('project_trashed', 'The project is in the trash, restore it first');
    const owner = await User.findByPk(project.ownerId);
    if (owner.email === input.email) throw badRequest('validation_failed', 'The owner is already a member', [{ field: 'email', message: 'is the owner' }]);
    // Free plan: the limit counts members and invitations that wait, and is the plan of the owner.
    const cap = limitsFor(limits, effectivePlan(owner, now())).membersPerProject;
    // The project row is locked for the check and the insert, so parallel invitations queue up and cannot pass the limit together.
    const invitation = await db.transaction(async (transaction) => {
      await Project.findByPk(project.id, { transaction, lock: transaction.LOCK.UPDATE });
      const known = await User.findOne({ where: { email: input.email }, transaction });
      if (known && (await ProjectMember.findOne({ where: { projectId: project.id, userId: known.id }, transaction })))
        throw conflict('already_member', 'This person is already a member');
      await ProjectInvitation.destroy({ where: { projectId: project.id, email: input.email, expiresAt: { [Op.lt]: new Date(now()) } }, transaction });
      const taken =
        (await ProjectMember.count({ where: { projectId: project.id }, transaction })) +
        (await ProjectInvitation.count({ where: { projectId: project.id }, transaction }));
      if (taken >= cap) throw conflict('members_limit', 'The limit of participants of this project is reached');
      // The project row is locked, so no parallel request can add the same address between this check and the insert.
      if (await ProjectInvitation.findOne({ where: { projectId: project.id, email: input.email }, transaction }))
        throw conflict('already_invited', 'This address is already invited');
      return ProjectInvitation.create(
        { projectId: project.id, invitedById: req.user.id, email: input.email, role: input.role, expiresAt: expiry() },
        { transaction },
      );
    });
    const base = `${siteUrl}${input.language === 'en' ? '/en' : ''}/app`;
    // The letter goes after the answer; if it fails the invitation stays and shows in the list, where it can be revoked.
    Promise.resolve()
      .then(() =>
        mailer.sendProjectInvitation({
          to: input.email,
          link: `${base}/dashboard.html#invitations`,
          expiresAt: invitation.expiresAt,
          language: input.language,
          projectTitle: project.title,
          inviterName: req.user.displayName,
          role: input.role,
        }),
      )
      .catch((err) =>
        logger.error(`Invitation letter failed for ${maskEmail(input.email)}: ${String(err.message).split(input.email).join(maskEmail(input.email))}`),
      );
    res.status(201).json({ invitation: { id: invitation.id, email: invitation.email, role: invitation.role, expiresAt: invitation.expiresAt } });
  });

  router.delete('/projects/:id/invitations/:invitationId', async (req, res) => {
    const { project, access } = await load(req);
    need(access, 'manage');
    const removed = isUuid(req.params.invitationId) ? await ProjectInvitation.destroy({ where: { id: req.params.invitationId, projectId: project.id } }) : 0;
    if (!removed) throw notFound();
    res.status(204).end();
  });

  // The invitations addressed to the signed-in account; an unconfirmed address sees none, so nothing is leaked to a guess of it.
  router.get('/invitations', authenticate, async (req, res) => {
    if (!req.user.emailVerifiedAt) return res.json({ items: [] });
    const rows = await ProjectInvitation.findAll({
      where: { email: req.user.email, expiresAt: { [Op.gt]: new Date(now()) } },
      include: [
        { model: Project, as: 'project', attributes: ['id', 'title', 'deletedAt'] },
        { model: User, as: 'invitedBy', attributes: ['displayName'] },
      ],
      order: [
        ['createdAt', 'ASC'],
        ['id', 'ASC'],
      ],
      limit: limits.membersMax,
    });
    return res.json({
      items: rows
        .filter((i) => !i.project.deletedAt)
        .map((i) => ({
          id: i.id,
          role: i.role,
          expiresAt: i.expiresAt,
          project: { id: i.project.id, title: i.project.title },
          invitedBy: i.invitedBy.displayName,
        })),
    });
  });

  // An invitation belongs to the address it was sent to; anyone else gets the same 404 as for a missing one.
  const mine = async (req) => {
    const row = isUuid(req.params.id) ? await ProjectInvitation.findByPk(req.params.id) : null;
    if (!row || row.email !== req.user.email) throw notFound();
    return row;
  };

  router.post('/invitations/:id/accept', authenticate, async (req, res) => {
    const row = await mine(req);
    needConfirmed(req.user);
    const project = await Project.findByPk(row.projectId);
    if (row.expiresAt.getTime() <= now() || project.deletedAt) {
      await row.destroy();
      throw notFound();
    }
    if (project.ownerId === req.user.id) {
      await row.destroy();
      throw conflict('already_member', 'This person is already a member');
    }
    await db.transaction(async (transaction) => {
      await ProjectMember.upsert({ projectId: row.projectId, userId: req.user.id, role: row.role, access: legacyAccess(row.role) }, { transaction });
      await row.destroy({ transaction });
    });
    res.json({ member: { projectId: row.projectId, role: row.role } });
  });

  router.post('/invitations/:id/decline', authenticate, async (req, res) => {
    const row = await mine(req);
    await row.destroy();
    res.status(204).end();
  });
}

module.exports = { memberRoutes };
