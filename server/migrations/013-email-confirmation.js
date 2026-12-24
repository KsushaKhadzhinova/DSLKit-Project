'use strict';
const { DataTypes: T } = require('sequelize');

async function up(q, transaction) {
  await q.addColumn('users', 'emailVerifiedAt', { type: T.DATE, allowNull: true }, { transaction });
  // Accounts that exist before the change were open already: they count as confirmed from the day they were made.
  await q.sequelize.query('UPDATE users SET "emailVerifiedAt" = "createdAt"', { transaction });
  await q.createTable(
    'email_confirmations',
    {
      id: { type: T.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
      userId: { type: T.UUID, allowNull: false, references: { model: 'users', key: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' },
      tokenHash: { type: T.STRING(64), allowNull: false, unique: true },
      expiresAt: { type: T.DATE, allowNull: false },
      usedAt: { type: T.DATE, allowNull: true },
      createdAt: { type: T.DATE, allowNull: false },
    },
    { transaction },
  );
}

module.exports = { name: '013-email-confirmation', up };
