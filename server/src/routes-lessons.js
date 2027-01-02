'use strict';
const { Router } = require('express');
const { badRequest, tooLarge } = require('./errors');
const limits = require('../limits.json');

const ID = /^[a-z0-9-]{1,40}$/;
const MAX_LESSONS = 50;
const MAX_STEPS = 100;

// { lessonId: [stepId, ...] }; anything else is refused, so a client cannot fill the table with junk.
function parse(body) {
  const progress = body?.progress;
  if (typeof progress !== 'object' || progress === null || Array.isArray(progress)) throw badRequest('validation_failed', 'Invalid progress');
  const lessons = Object.entries(progress);
  if (lessons.length > MAX_LESSONS) throw badRequest('validation_failed', 'Invalid progress');
  const rows = [];
  for (const [lessonId, steps] of lessons) {
    if (!ID.test(lessonId) || !Array.isArray(steps) || steps.length > MAX_STEPS) throw badRequest('validation_failed', 'Invalid progress');
    for (const stepId of new Set(steps)) {
      if (typeof stepId !== 'string' || !ID.test(stepId)) throw badRequest('validation_failed', 'Invalid progress');
      rows.push({ lessonId, stepId });
    }
  }
  return rows;
}

async function read(LessonProgress, userId) {
  const rows = await LessonProgress.findAll({ where: { userId }, order: [['lessonId'], ['stepId']], attributes: ['lessonId', 'stepId'] });
  const progress = {};
  for (const { lessonId, stepId } of rows) (progress[lessonId] ??= []).push(stepId);
  return progress;
}

function lessonRoutes({ db, authenticate, now }) {
  const router = Router();
  const { LessonProgress } = db;
  router.get('/lessons/progress', authenticate, async (req, res) => {
    res.json({ progress: await read(LessonProgress, req.user.id) });
  });
  // The steps sent are added to the saved ones (a step done once stays done); the answer is the whole progress.
  router.put('/lessons/progress', authenticate, async (req, res) => {
    const rows = parse(req.body);
    const doneAt = new Date(now());
    // Ceiling per account: the number of saved steps and the size of their ids (lesson id + step id), new steps included.
    const saved = await LessonProgress.findAll({ where: { userId: req.user.id }, attributes: ['lessonId', 'stepId'] });
    const known = new Set(saved.map((r) => `${r.lessonId}/${r.stepId}`));
    const fresh = rows.filter((r) => !known.has(`${r.lessonId}/${r.stepId}`));
    const size = (list) => list.reduce((sum, r) => sum + r.lessonId.length + r.stepId.length, 0);
    if (saved.length + fresh.length > limits.lessonProgressRowsPerUser || size(saved) + size(fresh) > limits.lessonProgressBytesPerUser)
      throw tooLarge('lesson_progress_quota', 'The lesson progress of the account is over its limit');
    await LessonProgress.bulkCreate(
      rows.map((row) => ({ ...row, userId: req.user.id, doneAt })),
      { ignoreDuplicates: true },
    );
    res.json({ progress: await read(LessonProgress, req.user.id) });
  });
  return router;
}

module.exports = { lessonRoutes };
