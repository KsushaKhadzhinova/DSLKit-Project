'use strict';
const { DataTypes: T } = require('sequelize');

// A queue of background jobs kept in PostgreSQL itself (no extra service): AI requests and heavy exports.
async function up(q, transaction) {
  await q.createTable(
    'jobs',
    {
      id: { type: T.UUID, primaryKey: true, allowNull: false, defaultValue: T.UUIDV4 },
      userId: { type: T.UUID, allowNull: false, references: { model: 'users', key: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' },
      kind: { type: T.STRING(40), allowNull: false },
      payload: { type: T.JSONB, allowNull: false },
      idempotencyKey: { type: T.STRING(100), allowNull: true },
      status: { type: T.STRING(10), allowNull: false },
      attempts: { type: T.INTEGER, allowNull: false, defaultValue: 0 },
      maxAttempts: { type: T.INTEGER, allowNull: false },
      runAfter: { type: T.DATE, allowNull: false },
      lockedUntil: { type: T.DATE, allowNull: true },
      result: { type: T.JSONB, allowNull: true },
      error: { type: T.STRING(40), allowNull: true },
      finishedAt: { type: T.DATE, allowNull: true },
      createdAt: { type: T.DATE, allowNull: false },
      updatedAt: { type: T.DATE, allowNull: false },
    },
    { transaction },
  );
  await q.addIndex('jobs', ['status', 'runAfter'], { name: 'jobs_status_run_after', transaction });
  await q.addIndex('jobs', ['userId', 'idempotencyKey'], { name: 'jobs_user_idempotency', unique: true, transaction });
  await q.addConstraint('jobs', {
    fields: ['status'],
    type: 'check',
    name: 'jobs_status_check',
    where: { status: ['queued', 'running', 'done', 'failed'] },
    transaction,
  });
}

module.exports = { name: '019-jobs', up };
