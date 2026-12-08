'use strict';
const { DataTypes: T } = require('sequelize');

async function up(q, transaction) {
  await q.addColumn('users', 'passwordChangedAt', { type: T.DATE, allowNull: true }, { transaction });
  await q.createTable(
    'password_resets',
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

module.exports = { name: '003-password-reset', up };
