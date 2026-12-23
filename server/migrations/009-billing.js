'use strict';
const { DataTypes: T } = require('sequelize');

// Plan of an account (free or pro) and the processed payment events (their ids make the webhook idempotent).
async function up(q, transaction) {
  await q.addColumn('users', 'plan', { type: T.STRING(10), allowNull: false, defaultValue: 'free' }, { transaction });
  await q.addColumn('users', 'planStatus', { type: T.STRING(12), allowNull: false, defaultValue: 'none' }, { transaction });
  await q.addColumn('users', 'planUntil', { type: T.DATE, allowNull: true }, { transaction });
  await q.addColumn('users', 'billingCustomerId', { type: T.STRING(64), allowNull: true }, { transaction });
  await q.addColumn('users', 'billingSubscriptionId', { type: T.STRING(64), allowNull: true }, { transaction });
  await q.createTable(
    'billing_events',
    {
      id: { type: T.STRING(64), primaryKey: true, allowNull: false },
      type: { type: T.STRING(40), allowNull: false },
      userId: { type: T.UUID, allowNull: true },
      createdAt: { type: T.DATE, allowNull: false },
    },
    { transaction },
  );
}

module.exports = { name: '009-billing', up };
