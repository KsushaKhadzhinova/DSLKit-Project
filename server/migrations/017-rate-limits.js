'use strict';
const { DataTypes: T } = require('sequelize');

// Request counters shared by all server instances: one row per limit and client, with the end of its window.
async function up(q, transaction) {
  await q.createTable(
    'rate_limits',
    {
      key: { type: T.STRING(200), primaryKey: true, allowNull: false },
      count: { type: T.INTEGER, allowNull: false },
      resetAt: { type: T.DATE, allowNull: false },
    },
    { transaction },
  );
  await q.addIndex('rate_limits', ['resetAt'], { name: 'rate_limits_reset_at', transaction });
}

module.exports = { name: '017-rate-limits', up };
