'use strict';
const { DataTypes: T } = require('sequelize');

const columns = {
  id: { type: T.UUID, primaryKey: true },
  email: { type: T.STRING(120), allowNull: false, unique: true },
  name: { type: T.STRING(60), allowNull: false },
  notation: { type: T.STRING(40), allowNull: false },
  team: { type: T.INTEGER, allowNull: false },
  comment: { type: T.STRING(500), allowNull: false },
  language: { type: T.STRING(2), allowNull: false },
  applicantSentAt: { type: T.DATE, allowNull: true },
  ownerSentAt: { type: T.DATE, allowNull: true },
  nextAttemptAt: { type: T.DATE, allowNull: false },
  attempts: { type: T.INTEGER, allowNull: false, defaultValue: 0 },
  createdAt: { type: T.DATE, allowNull: false },
};

module.exports = { columns };
