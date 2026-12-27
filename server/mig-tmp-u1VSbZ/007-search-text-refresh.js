'use strict';

// Migrations 005-006 repair empty titles and names but leave the old searchText behind: rebuild it for every row.
const normalize = (s) =>
  String(s ?? '')
    .normalize('NFC')
    .toLowerCase();

async function rebuild(q, transaction, table, columns, build) {
  const rows = await q.sequelize.query(`SELECT id, ${columns.map((c) => `"${c}"`).join(', ')}, "searchText" FROM ${table}`, { type: 'SELECT', transaction });
  for (const row of rows) {
    const next = normalize(build(row));
    if (next !== row.searchText)
      await q.sequelize.query(`UPDATE ${table} SET "searchText" = :next WHERE id = :id`, { replacements: { next, id: row.id }, transaction });
  }
}

async function up(q, transaction) {
  await rebuild(q, transaction, 'users', ['displayName', 'email'], (r) => `${r.displayName} ${r.email}`);
  await rebuild(q, transaction, 'projects', ['title', 'description'], (r) => `${r.title} ${r.description ?? ''}`);
}

module.exports = { name: '007-search-text-refresh', up };
