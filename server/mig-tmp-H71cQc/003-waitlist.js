'use strict';
const { columns } = require('../src/waitlist-model');

async function up(q, transaction) {
  await q.createTable('waitlist_requests', columns, { transaction });
}

module.exports = { name: '003-waitlist', up };
