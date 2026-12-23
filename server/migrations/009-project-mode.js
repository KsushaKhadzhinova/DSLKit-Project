'use strict';
const { DataTypes: T } = require('sequelize');

// The mode of a diagram: 'strict' checks the rules of its notation (the default), 'free' draws without them.
async function up(q, transaction) {
  await q.addColumn('projects', 'mode', { type: T.STRING(10), allowNull: false, defaultValue: 'strict' }, { transaction });
}

module.exports = { name: '009-project-mode', up };
