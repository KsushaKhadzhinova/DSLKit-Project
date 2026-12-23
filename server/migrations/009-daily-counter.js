'use strict';
const { DataTypes: T } = require('sequelize');

async function up(q, transaction) {
  await q.addColumn('users', 'createdDay', { type: T.STRING(10), allowNull: true }, { transaction });
  await q.addColumn('users', 'createdCount', { type: T.INTEGER, allowNull: false, defaultValue: 0 }, { transaction });
}

module.exports = { name: '009-daily-counter', up };
