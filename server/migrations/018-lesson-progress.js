'use strict';
const { DataTypes: T } = require('sequelize');

// The steps of the lessons a person has done: one row per account, lesson and step. No marks, only the fact of being done.
async function up(q, transaction) {
  await q.createTable(
    'lesson_progress',
    {
      userId: { type: T.UUID, primaryKey: true, allowNull: false, references: { model: 'users', key: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' },
      lessonId: { type: T.STRING(40), primaryKey: true, allowNull: false },
      stepId: { type: T.STRING(40), primaryKey: true, allowNull: false },
      doneAt: { type: T.DATE, allowNull: false },
    },
    { transaction },
  );
}

module.exports = { name: '018-lesson-progress', up };
