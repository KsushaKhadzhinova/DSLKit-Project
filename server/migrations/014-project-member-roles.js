'use strict';
const { DataTypes: T } = require('sequelize');

const ROLE_RULE = `"role" IN ('editor', 'commenter', 'viewer')`;

// Adds a database rule: a CHECK on PostgreSQL, a pair of triggers on SQLite (it cannot add a CHECK to an existing table).
async function addRule(q, transaction, table, name, expr) {
  if (q.sequelize.getDialect() === 'postgres') {
    await q.sequelize.query(`ALTER TABLE ${table} ADD CONSTRAINT ${name} CHECK (${expr})`, { transaction });
    return;
  }
  for (const event of ['INSERT', 'UPDATE']) {
    await q.sequelize.query(
      `CREATE TRIGGER ${name}_${event.toLowerCase()} BEFORE ${event} ON ${table} FOR EACH ROW WHEN NOT (${expr.replace(/"(\w+)"/g, 'NEW."$1"')}) BEGIN SELECT RAISE(ABORT, '${name}'); END`,
      { transaction },
    );
  }
}

// Roles of project members: editor, commenter, viewer (the owner is the project's ownerId). The old read/write access stays in
// its column, kept in step with the role (editor = write, the others = read), so older code that still reads it keeps working.
async function up(q, transaction) {
  await q.addColumn('project_members', 'role', { type: T.STRING(10), allowNull: false, defaultValue: 'viewer' }, { transaction });
  await q.sequelize.query(`UPDATE project_members SET "role" = CASE WHEN "access" = 'write' THEN 'editor' ELSE 'viewer' END`, { transaction });
  await addRule(q, transaction, 'project_members', 'members_role_valid', ROLE_RULE);
}

module.exports = { name: '014-project-member-roles', up, addRule, ROLE_RULE };
