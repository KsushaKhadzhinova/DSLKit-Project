'use strict';
const { columns } = require('../src/feedback-model');

async function up(q, transaction) {
  await q.createTable('feedback_reports', columns, { transaction });
}

module.exports = { name: '009-feedback', up };
