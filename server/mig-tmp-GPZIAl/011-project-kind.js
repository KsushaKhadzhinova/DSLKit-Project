'use strict';
const { DataTypes: T } = require('sequelize');

// The kind of a project: 'diagram' is a text diagram (the default), 'board' is an infinite board whose scene is kept in the source.
async function up(q, transaction) {
  await q.addColumn('projects', 'kind', { type: T.STRING(10), allowNull: false, defaultValue: 'diagram' }, { transaction });
}

module.exports = { name: '011-project-kind', up };
