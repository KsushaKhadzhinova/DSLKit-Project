'use strict';
const { DataTypes: T } = require('sequelize');
const { addRule } = require('./014-project-member-roles');

const ref = (table, allowNull = false) => ({ type: T.UUID, allowNull, references: { model: table, key: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' });

// Comments on the canvas: a comment is tied to an element of the diagram (elementId) or to the whole diagram (null),
// a reply points to the first comment of its thread (parentId), and a thread is marked as resolved on its first comment.
async function up(q, transaction) {
  await q.createTable(
    'project_comments',
    {
      id: { type: T.UUID, primaryKey: true, allowNull: false },
      projectId: ref('projects'),
      authorId: ref('users'),
      parentId: ref('project_comments', true),
      elementId: { type: T.STRING(120), allowNull: true },
      body: { type: T.STRING(2000), allowNull: false },
      resolvedAt: { type: T.DATE, allowNull: true },
      resolvedById: { type: T.UUID, allowNull: true, references: { model: 'users', key: 'id' }, onDelete: 'SET NULL', onUpdate: 'CASCADE' },
      createdAt: { type: T.DATE, allowNull: false },
      updatedAt: { type: T.DATE, allowNull: false },
    },
    { transaction },
  );
  await q.addIndex('project_comments', ['projectId', 'createdAt'], { name: 'project_comments_project_created', transaction });
  await q.addIndex('project_comments', ['parentId'], { name: 'project_comments_parent', transaction });
  await addRule(q, transaction, 'project_comments', 'comments_body_not_blank', `length(btrim("body")) > 0`);
  // A reply belongs to a thread, not to an element: the element is kept on the first comment only.
  await addRule(q, transaction, 'project_comments', 'comments_reply_plain', `"parentId" IS NULL OR ("elementId" IS NULL AND "resolvedAt" IS NULL)`);
}

module.exports = { name: '016-project-comments', up };
