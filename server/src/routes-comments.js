'use strict';
const { validateBody, isUuid } = require('./schema');
const { badRequest, conflict, forbidden, notFound } = require('./errors');

const publicComment = (c, author) => ({
  id: c.id,
  parentId: c.parentId,
  elementId: c.elementId,
  body: c.body,
  author: { id: c.authorId, displayName: author },
  resolved: c.resolvedAt !== null,
  resolvedAt: c.resolvedAt,
  createdAt: c.createdAt,
  updatedAt: c.updatedAt,
});

// Comments on the canvas of a project. A comment is tied to an element of the diagram or to the whole diagram, replies form
// a thread under the first comment, a thread is marked as resolved. Who may write is the `comment` right of the role.
// `load` and `need` are the project lookup and the right check of the project routes.
function commentRoutes({ router, db, load, need, mailer, logger, siteUrl, limit, limits, now }) {
  const { ProjectComment, ProjectMember, User } = db;
  const rate = limit({ name: 'comment', max: limits.commentRateMax, windowMinutes: limits.commentRateWindowMinutes });
  const authorInclude = { model: User, as: 'author', attributes: ['displayName'] };

  const find = async (req, project) => {
    const row = isUuid(req.params.commentId)
      ? await ProjectComment.findOne({ where: { id: req.params.commentId, projectId: project.id }, include: authorInclude })
      : null;
    if (!row) throw notFound();
    return row;
  };

  router.get('/projects/:id/comments', async (req, res) => {
    const { project, access } = await load(req);
    const rows = await ProjectComment.findAll({
      where: { projectId: project.id },
      include: authorInclude,
      order: [
        ['createdAt', 'ASC'],
        ['id', 'ASC'],
      ],
      limit: limits.commentsPerProject,
    });
    // `canComment` and `canManage` tell the client what to offer; the checks are made again on every write.
    res.json({ items: rows.map((c) => publicComment(c, c.author.displayName)), canComment: access.comment, canManage: access.manage });
  });

  // At most one letter per person and project within `commentNoticeWindowMinutes`, so a burst of comments is one letter, not many.
  const notices = limit.counter({ name: 'comment-notice', max: 1, windowMinutes: limits.commentNoticeWindowMinutes });

  // The people who learn of a comment: the owner and the members with a confirmed address, but not its author; each address once.
  const recipients = async (project, authorId) => {
    const attributes = ['id', 'email', 'emailVerifiedAt'];
    const members = await ProjectMember.findAll({
      where: { projectId: project.id },
      include: { model: User, as: 'user', attributes },
      limit: limits.membersMax,
    });
    const owner = await User.findByPk(project.ownerId, { attributes });
    const seen = new Set();
    const list = [];
    for (const u of [owner, ...members.map((m) => m.user)]) {
      if (!u || u.id === authorId || !u.emailVerifiedAt || seen.has(u.id)) continue;
      seen.add(u.id);
      if (await notices.blocked(`${project.id}.${u.id}`)) continue;
      await notices.add(`${project.id}.${u.id}`);
      list.push(u.email);
      if (list.length >= limits.commentNoticeMax) break;
    }
    return list;
  };

  router.post('/projects/:id/comments', rate, async (req, res) => {
    const { project, access } = await load(req);
    need(access, 'comment');
    const input = validateBody(req.body, 'commentCreate');
    if (project.deletedAt) throw conflict('project_trashed', 'The project is in the trash, restore it first');
    if (input.parentId !== undefined) {
      if (input.elementId !== undefined)
        throw badRequest('validation_failed', 'A reply has no element of its own', [{ field: 'elementId', message: 'not allowed in a reply' }]);
      const parent = isUuid(input.parentId) ? await ProjectComment.findOne({ where: { id: input.parentId, projectId: project.id } }) : null;
      if (!parent) throw badRequest('validation_failed', 'The comment to reply to does not exist', [{ field: 'parentId', message: 'unknown comment' }]);
      if (parent.parentId !== null)
        throw badRequest('validation_failed', 'Reply to the first comment of the thread', [{ field: 'parentId', message: 'is a reply itself' }]);
    }
    if ((await ProjectComment.count({ where: { projectId: project.id } })) >= limits.commentsPerProject)
      throw conflict('comments_limit', 'The limit of comments of this project is reached');
    const row = await ProjectComment.create({
      projectId: project.id,
      authorId: req.user.id,
      parentId: input.parentId ?? null,
      elementId: input.elementId ?? null,
      body: input.body,
    });
    // The letters go after the answer; a failed one is only logged.
    const base = `${siteUrl}${input.language === 'en' ? '/en' : ''}/app`;
    const excerpt = input.body.length > 200 ? `${input.body.slice(0, 200)}…` : input.body;
    Promise.resolve()
      .then(() => recipients(project, req.user.id))
      .then((list) =>
        Promise.all(
          list.map((to) =>
            mailer.sendCommentNotice({
              to,
              link: `${base}/dashboard.html`,
              language: input.language,
              projectTitle: project.title,
              authorName: req.user.displayName,
              excerpt,
            }),
          ),
        ),
      )
      .catch((err) => logger.error(`Comment letter failed: ${err.message}`));
    res.status(201).json({ comment: publicComment(row, req.user.displayName) });
  });

  // `resolved` closes or reopens a thread (anyone who may comment); `body` edits a comment (its author only).
  router.patch('/projects/:id/comments/:commentId', async (req, res) => {
    const { project, access } = await load(req);
    need(access, 'comment');
    const input = validateBody(req.body, 'commentUpdate', { requireAny: true });
    const row = await find(req, project);
    if (input.body !== undefined && row.authorId !== req.user.id) throw forbidden();
    if (input.resolved !== undefined && row.parentId !== null)
      throw badRequest('validation_failed', 'Only the first comment of a thread can be resolved', [{ field: 'resolved', message: 'is a reply' }]);
    if (project.deletedAt) throw conflict('project_trashed', 'The project is in the trash, restore it first');
    if (input.body !== undefined) row.body = input.body;
    if (input.resolved !== undefined) {
      row.resolvedAt = input.resolved ? new Date(now()) : null;
      row.resolvedById = input.resolved ? req.user.id : null;
    }
    await row.save();
    res.json({ comment: publicComment(row, row.author.displayName) });
  });

  // The author removes their comment, the owner or an admin removes any; deleting the first comment deletes its replies.
  router.delete('/projects/:id/comments/:commentId', async (req, res) => {
    const { project, access } = await load(req);
    const row = await find(req, project);
    // The author must still hold the right to comment; otherwise (and for other people's comments) the owner or an admin is needed.
    if (row.authorId !== req.user.id || !access.comment) need(access, 'manage');
    await row.destroy();
    res.status(204).end();
  });
}

module.exports = { commentRoutes };
