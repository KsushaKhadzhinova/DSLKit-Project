'use strict';

// Value rules the application already enforces, repeated in the database so a direct write cannot break them.
const RULES = [
  {
    table: 'users',
    name: 'users_role_valid',
    expr: `"role" IN ('user', 'editor', 'admin')`,
    fix: `UPDATE users SET "role" = 'user' WHERE "role" NOT IN ('user', 'editor', 'admin')`,
  },
  { table: 'users', name: 'users_attempts_valid', expr: '"failedAttempts" >= 0', fix: 'UPDATE users SET "failedAttempts" = 0 WHERE "failedAttempts" < 0' },
  {
    table: 'users',
    name: 'users_name_valid',
    expr: `length(trim("displayName")) > 0`,
    fix: `UPDATE users SET "displayName" = 'user' WHERE length(trim("displayName")) = 0`,
  },
  {
    table: 'projects',
    name: 'projects_visibility_valid',
    expr: `"visibility" IN ('private', 'shared')`,
    fix: `UPDATE projects SET "visibility" = 'private' WHERE "visibility" NOT IN ('private', 'shared')`,
  },
  { table: 'projects', name: 'projects_rev_valid', expr: '"rev" >= 1', fix: 'UPDATE projects SET "rev" = 1 WHERE "rev" < 1' },
  {
    table: 'projects',
    name: 'projects_title_valid',
    expr: `length(trim("title")) > 0`,
    fix: `UPDATE projects SET "title" = 'Untitled' WHERE length(trim("title")) = 0`,
  },
  {
    table: 'project_members',
    name: 'members_access_valid',
    expr: `"access" IN ('read', 'write')`,
    fix: `DELETE FROM project_members WHERE "access" NOT IN ('read', 'write')`,
  },
];

async function up(q, transaction) {
  const dialect = q.sequelize.getDialect();
  for (const rule of RULES) {
    // Older rows that break a rule are repaired first, so adding the rule cannot fail on them.
    await q.sequelize.query(rule.fix, { transaction });
    if (dialect === 'postgres') {
      await q.sequelize.query(`ALTER TABLE ${rule.table} ADD CONSTRAINT ${rule.name} CHECK (${rule.expr})`, { transaction });
      continue;
    }
    // SQLite cannot add a CHECK to an existing table; triggers give the same result.
    const message = rule.name.replace(/'/g, '');
    for (const event of ['INSERT', 'UPDATE']) {
      await q.sequelize.query(
        `CREATE TRIGGER ${rule.name}_${event.toLowerCase()} BEFORE ${event} ON ${rule.table} FOR EACH ROW WHEN NOT (${rule.expr.replace(/"(\w+)"/g, 'NEW."$1"')}) BEGIN SELECT RAISE(ABORT, '${message}'); END`,
        { transaction },
      );
    }
  }
}

module.exports = { name: '006-check-constraints', up };
