const { Router } = require('express');
const { rateLimit } = require('express-rate-limit');
const { HttpError } = require('../errors');
const { validatePatch, validateListQuery, parseId, parseCommentId, validateDiagram, validateComment, validateCommentText } = require('../middleware/validate');

const methodNotAllowed = (allow) => (_req, res, next) => {
  res.set('Allow', allow);
  next(new HttpError(405, `Method not allowed, use ${allow}`));
};

const createDiagramsRouter = (controller, rateLimits) => {
  const router = Router();
  // One limit for every diagram route, so a flood from one address cannot keep the database busy.
  router.use(rateLimit({ windowMs: 60_000, limit: 600, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Too many requests, try again later' }, ...rateLimits }));
  router.route('/').get(validateListQuery, controller.list).post(validateDiagram, controller.create).all(methodNotAllowed('GET, POST'));
  router.route('/count').get(validateListQuery, controller.count).all(methodNotAllowed('GET'));
  router.route('/stats').get(controller.stats).all(methodNotAllowed('GET'));
  router
    .route('/:id')
    .get(parseId, controller.get)
    .put(parseId, validateDiagram, controller.replace)
    .patch(parseId, validatePatch, controller.patch)
    .delete(parseId, controller.remove)
    .all(methodNotAllowed('GET, PUT, PATCH, DELETE'));
  router.route('/:id/comments').post(parseId, validateComment, controller.addComment).all(methodNotAllowed('POST'));
  router
    .route('/:id/comments/:commentId')
    .put(parseId, parseCommentId, validateCommentText, controller.updateComment)
    .delete(parseId, parseCommentId, controller.removeComment)
    .all(methodNotAllowed('PUT, DELETE'));
  return router;
};

module.exports = { createDiagramsRouter };
