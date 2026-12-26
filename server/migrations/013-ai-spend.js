'use strict';
const { DataTypes: T } = require('sequelize');

// The money spent on the AI per calendar month (UTC), in millionths of a US dollar (see tools/ai-budget.js).
async function up(q, transaction) {
  await q.createTable(
    'ai_spend',
    {
      month: { type: T.STRING(7), allowNull: false, primaryKey: true },
      micro: { type: T.INTEGER, allowNull: false, defaultValue: 0 },
    },
    { transaction },
  );
}

module.exports = { name: '013-ai-spend', up };
