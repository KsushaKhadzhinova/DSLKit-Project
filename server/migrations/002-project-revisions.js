'use strict';
const { DataTypes: T } = require('sequelize');

async function up(q, transaction) {
  await q.addColumn('projects', 'rev', { type: T.INTEGER, allowNull: false, defaultValue: 1 }, { transaction });
  await q.addColumn('projects', 'deletedAt', { type: T.DATE, allowNull: true }, { transaction });
  await q.addColumn('projects', 'clientId', { type: T.STRING(64), allowNull: true }, { transaction });
  await q.addIndex('projects', ['ownerId', 'clientId'], { unique: true, name: 'projects_owner_client', transaction });
  await q.createTable(
    'project_versions',
    {
      id: { type: T.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
      projectId: { type: T.UUID, allowNull: false, references: { model: 'projects', key: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' },
      rev: { type: T.INTEGER, allowNull: false },
      title: { type: T.STRING(80), allowNull: false },
      notation: { type: T.STRING(40), allowNull: false },
      source: { type: T.TEXT, allowNull: false },
      createdAt: { type: T.DATE, allowNull: false },
    },
    { transaction },
  );
}

module.exports = { name: '002-project-revisions', up };
