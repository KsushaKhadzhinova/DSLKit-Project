'use strict';
const { DataTypes: T } = require('sequelize');
const { addRule, ROLE_RULE } = require('./014-project-member-roles');

const ref = (table) => ({ type: T.UUID, allowNull: false, references: { model: table, key: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' });

// A pending invitation to a project, addressed to an email. It is deleted when accepted, declined, revoked or expired.
async function up(q, transaction) {
  await q.createTable(
    'project_invitations',
    {
      id: { type: T.UUID, primaryKey: true, allowNull: false },
      projectId: ref('projects'),
      invitedById: ref('users'),
      email: { type: T.STRING(254), allowNull: false },
      role: { type: T.STRING(10), allowNull: false },
      expiresAt: { type: T.DATE, allowNull: false },
      createdAt: { type: T.DATE, allowNull: false },
      updatedAt: { type: T.DATE, allowNull: false },
    },
    { transaction },
  );
  await q.addIndex('project_invitations', ['projectId', 'email'], { unique: true, name: 'project_invitations_project_email', transaction });
  await q.addIndex('project_invitations', ['email'], { name: 'project_invitations_email', transaction });
  await addRule(q, transaction, 'project_invitations', 'invitations_role_valid', ROLE_RULE);
}

module.exports = { name: '015-project-invitations', up };
