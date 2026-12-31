'use strict';
const { DataTypes: T } = require('sequelize');

// The font, the size and the colour of the text of a diagram, 'font|size|colour'; empty when the project follows the settings of its owner.
async function up(q, transaction) {
  await q.addColumn('projects', 'textStyle', { type: T.STRING(90), allowNull: false, defaultValue: '' }, { transaction });
}

module.exports = { name: '016-project-text-style', up };
