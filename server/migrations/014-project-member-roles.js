'use strict';
const { DataTypes: T } = require('sequelize');

const ROLE_RULE = `"role" IN ('editor', 'commenter', 'viewer')`;

// Adds a database rule: a CHECK constraint.
async function addRule(q, transaction, table, name, expr) {
  await q.sequelize.query(`ALTER TABLE ${table} ADD CONSTRAINT ${name} CHECK (${expr})`, { transaction });
}

// Roles of project members: editor, commenter, viewer (the owner is the project's ownerId). The old read/write access stays in
// its column, kept in step with the role (editor = write, the others = read), so older code that still reads it keeps working.
async function up(q, transaction) {
  await q.addColumn('project_members', 'role', { type: T.STRING(10), allowNull: false, defaultValue: 'viewer' }, { transaction });
  await q.sequelize.query(`UPDATE project_members SET "role" = CASE WHEN "access" = 'write' THEN 'editor' ELSE 'viewer' END`, { transaction });
  await addRule(q, transaction, 'project_members', 'members_role_valid', ROLE_RULE);
}

module.exports = { name: '014-project-member-roles', up, addRule, ROLE_RULE };
