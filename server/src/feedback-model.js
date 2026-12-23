'use strict';
const { DataTypes: T } = require('sequelize');

const columns = {
  id: { type: T.UUID, primaryKey: true },
  kind: { type: T.STRING(12), allowNull: false },
  message: { type: T.STRING(2000), allowNull: false },
  email: { type: T.STRING(120), allowNull: true },
  userId: { type: T.UUID, allowNull: true },
  language: { type: T.STRING(2), allowNull: false },
  tech: { type: T.TEXT, allowNull: true },
  diagram: { type: T.TEXT, allowNull: true },
  ownerSentAt: { type: T.DATE, allowNull: true },
  nextAttemptAt: { type: T.DATE, allowNull: false },
  attempts: { type: T.INTEGER, allowNull: false, defaultValue: 0 },
  createdAt: { type: T.DATE, allowNull: false },
};

module.exports = { columns };
