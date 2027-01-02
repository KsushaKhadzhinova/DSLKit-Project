'use strict';
const { DataTypes: T } = require('sequelize');

// Who did what in a project and when. No email addresses, letters or diagram text: only the action, the roles and the ids of the people.
async function up(q, transaction) {
  await q.createTable(
    'project_audit_log',
    {
      id: { type: T.UUID, primaryKey: true, allowNull: false },
      projectId: { type: T.UUID, allowNull: false, references: { model: 'projects', key: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' },
      actorId: { type: T.UUID, allowNull: true, references: { model: 'users', key: 'id' }, onDelete: 'SET NULL', onUpdate: 'CASCADE' },
      action: { type: T.STRING(40), allowNull: false },
      targetUserId: { type: T.UUID, allowNull: true },
      role: { type: T.STRING(10), allowNull: true },
      createdAt: { type: T.DATE, allowNull: false },
    },
    { transaction },
  );
  await q.addIndex('project_audit_log', ['projectId', 'createdAt'], { name: 'project_audit_log_project_created', transaction });
}

module.exports = { name: '019-project-audit-log', up };
