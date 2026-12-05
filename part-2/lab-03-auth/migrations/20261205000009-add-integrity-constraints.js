// More integrity rules in the database itself, so any writer is held to the same limits as the API.
// PostgreSQL gets CHECK constraints. SQLite cannot add a CHECK to an existing table without rebuilding it
// (and the rebuild made by Sequelize loses the older CHECKs), so there the same rules are triggers.
// A migration is a snapshot, so the limits are copied here instead of imported.
const RULES = [
  { table: 'Diagrams', name: 'diagrams_sourceCode_length', ok: (p) => `length(${p}"sourceCode") <= 10000` },
  { table: 'Diagrams', name: 'diagrams_dates_order', ok: (p) => `${p}"updatedAt" >= ${p}"createdAt"` },
  { table: 'Roles', name: 'roles_name_not_blank', ok: (p) => `length(trim(${p}"name")) > 0` },
  { table: 'Roles', name: 'roles_name_length', ok: (p) => `length(${p}"name") <= 30` },
  { table: 'RolePermissions', name: 'role_permissions_permission_not_blank', ok: (p) => `length(trim(${p}"permission")) > 0` },
  { table: 'RefreshTokens', name: 'refresh_tokens_family_not_blank', ok: (p) => `length(trim(${p}"familyId")) > 0` },
  { table: 'RefreshTokens', name: 'refresh_tokens_hash_not_blank', ok: (p) => `length(trim(${p}"tokenHash")) > 0` },
  { table: 'RecoveryCodes', name: 'recovery_codes_hash_not_blank', ok: (p) => `length(trim(${p}"codeHash")) > 0` },
  { table: 'PasswordResets', name: 'password_resets_hash_not_blank', ok: (p) => `length(trim(${p}"tokenHash")) > 0` },
  { table: 'AuditEvents', name: 'audit_events_type_not_blank', ok: (p) => `length(trim(${p}"type")) > 0` },
  { table: 'RequestLogs', name: 'request_logs_method_not_blank', ok: (p) => `length(trim(${p}"method")) > 0` },
  { table: 'RequestLogs', name: 'request_logs_path_not_blank', ok: (p) => `length(trim(${p}"path")) > 0` },
  { table: 'RequestLogs', name: 'request_logs_ip_not_blank', ok: (p) => `length(trim(${p}"ip")) > 0` },
  { table: 'RequestLogs', name: 'request_logs_status_range', ok: (p) => `${p}"status" IS NULL OR (${p}"status" >= 100 AND ${p}"status" <= 599)` },
];

const count = async (sequelize, sql) => Number((await sequelize.query(sql, { type: 'SELECT' }))[0].n);

// Existing rows are checked first: the migration names every broken rule and changes nothing.
const checkData = async (sequelize) => {
  const broken = [];
  for (const { table, name, ok } of RULES) {
    if (await count(sequelize, `SELECT count(*) AS n FROM "${table}" WHERE NOT (${ok('')})`)) broken.push(name);
  }
  if (broken.length) throw new Error(`Existing rows break these rules, fix the data first: ${broken.join(', ')}`);
};

module.exports = {
  async up({ sequelize }) {
    await checkData(sequelize);
    const sqlite = sequelize.getDialect() === 'sqlite';
    for (const { table, name, ok } of RULES) {
      if (!sqlite) {
        await sequelize.query(`ALTER TABLE "${table}" ADD CONSTRAINT "${name}" CHECK (${ok('')})`);
        continue;
      }
      for (const event of ['INSERT', 'UPDATE']) {
        await sequelize.query(
          `CREATE TRIGGER "${name}_${event}" BEFORE ${event} ON "${table}" WHEN NOT (${ok('NEW.')}) BEGIN SELECT RAISE(ABORT, 'CHECK constraint failed: ${name}'); END`,
        );
      }
    }
  },

  async down({ sequelize }) {
    const sqlite = sequelize.getDialect() === 'sqlite';
    for (const { table, name } of RULES) {
      if (!sqlite) await sequelize.query(`ALTER TABLE "${table}" DROP CONSTRAINT "${name}"`);
      else for (const event of ['INSERT', 'UPDATE']) await sequelize.query(`DROP TRIGGER IF EXISTS "${name}_${event}"`);
    }
  },
};
