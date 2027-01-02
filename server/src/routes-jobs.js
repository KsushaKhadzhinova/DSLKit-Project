'use strict';
const { Router } = require('express');
const { notFound, badRequest } = require('./errors');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function jobRoutes({ jobs, authenticate }) {
  const router = Router();
  // 202: queued now; 200: the same idempotency key was already used and its job is returned.
  router.post('/jobs', authenticate, async (req, res) => {
    const { kind, payload, idempotencyKey } = req.body ?? {};
    const { job, created } = await jobs.enqueue({ userId: req.user.id, kind, payload: payload ?? {}, idempotencyKey });
    res.status(created ? 202 : 200).json({ job });
  });
  router.get('/jobs/:id', authenticate, async (req, res) => {
    if (!UUID.test(req.params.id)) throw badRequest('validation_failed', 'Invalid id');
    const job = await jobs.find(req.user.id, req.params.id);
    if (!job) throw notFound();
    res.json({ job });
  });
  return router;
}

module.exports = { jobRoutes };
