'use strict';
const { DataTypes: T } = require('sequelize');

async function up(q, transaction) {
  await q.addColumn('refresh_tokens', 'rotatedAt', { type: T.DATE, allowNull: true }, { transaction });
  // Older databases may hold duplicates from before the constraint; keep the newest row of each pair.
  await q.sequelize.query(
    'DELETE FROM project_versions WHERE id NOT IN (SELECT MAX(id) FROM project_versions GROUP BY "projectId", rev)',
    { transaction },
  );
  await q.addIndex('project_versions', ['projectId', 'rev'], { unique: true, name: 'project_versions_project_rev', transaction });
  await q.addIndex('projects', ['ownerId', 'createdAt'], { name: 'projects_owner_created', transaction });
}

module.exports = { name: '005-grace-quota-constraints', up };
