'use strict';
const { DataTypes: T } = require('sequelize');

async function up(q, transaction) {
  await q.createTable(
    'ai_usage',
    {
      userId: { type: T.UUID, allowNull: false, primaryKey: true, references: { model: 'users', key: 'id' }, onDelete: 'CASCADE' },
      day: { type: T.STRING(10), allowNull: false, primaryKey: true },
      count: { type: T.INTEGER, allowNull: false, defaultValue: 0 },
    },
    { transaction },
  );
}

module.exports = { name: '008-ai-usage', up };
