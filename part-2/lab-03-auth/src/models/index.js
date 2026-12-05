const { Sequelize } = require('sequelize');
const { defineDiagram } = require('./diagram');
const { defineUser } = require('./user');
const { defineRequestLog } = require('./request-log');
const { defineSecurityModels } = require('./security');
const { defineRoleModels } = require('./roles');
const allConfigs = require('../../config/config');

// Builds the connection from config/config.js; NODE_ENV picks the block.
const createModels = (config = allConfigs[process.env.NODE_ENV || 'development']) => {
  const { use_env_variable: urlVariable, ...options } = config;
  // SQLite has one writer: a statement that meets the lock of a running transaction is repeated for longer than by default.
  if (options.dialect === 'sqlite') options.retry = { max: 40, match: [/SQLITE_BUSY/], backoffBase: 20, backoffExponent: 1.1 };
  const sequelize = urlVariable ? new Sequelize(process.env[urlVariable], options) : new Sequelize(options);
  const Diagram = defineDiagram(sequelize);
  const User = defineUser(sequelize);
  // RESTRICT matches the foreign key in the migration: a user with diagrams cannot be deleted.
  User.hasMany(Diagram, { foreignKey: 'ownerId', onDelete: 'RESTRICT' });
  Diagram.belongsTo(User, { foreignKey: 'ownerId', onDelete: 'RESTRICT' });
  const roles = defineRoleModels(sequelize, User);
  return { sequelize, Diagram, User, RequestLog: defineRequestLog(sequelize), ...roles, ...defineSecurityModels(sequelize, User) };
};

module.exports = { createModels };
