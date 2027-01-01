'use strict';
const { DataTypes: T } = require('sequelize');

const ref = (table) => ({ type: T.UUID, allowNull: false, references: { model: table, key: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' });

// Read-only public links to a project. The token itself is never stored, only its SHA-256 hash.
// A link is removed when revoked or expired (retention), or together with its project.
async function up(q, transaction) {
  await q.createTable(
    'share_links',
    {
      id: { type: T.UUID, primaryKey: true, allowNull: false },
      projectId: ref('projects'),
      createdById: ref('users'),
      tokenHash: { type: T.STRING(64), allowNull: false, unique: true },
      expiresAt: { type: T.DATE, allowNull: false },
      createdAt: { type: T.DATE, allowNull: false },
      updatedAt: { type: T.DATE, allowNull: false },
    },
    { transaction },
  );
  await q.addIndex('share_links', ['projectId'], { name: 'share_links_project', transaction });
}

module.exports = { name: '019-share-links', up };
