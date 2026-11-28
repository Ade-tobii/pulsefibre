import { Router } from 'express';
import Joi from 'joi';
import { TASK_STATUSES } from '../../db/models.js';
import { auth, validate } from '../../middlewares/index.js';
import { paginationQuery } from '../../utils/pagination.js';
import { ok } from '../../utils/response.js';
import * as service from './network.service.js';

const v = {
  tasks: { query: Joi.object({ ...paginationQuery, status: Joi.string().valid(...TASK_STATUSES) }) },
  completeTask: {
    params: Joi.object({ id: Joi.string().uuid().required() }),
    body: Joi.object({ status: Joi.string().valid('done', 'dismissed').default('done') }),
  },
  sessions: { query: Joi.object(paginationQuery) },
  settings: { body: Joi.object({ sharingMode: Joi.string().valid('watch', 'block').required() }) },
};

const router = Router();
router.use(auth);

router.get('/status', async (_req, res) => ok(res, await service.status()));
router.get('/live', async (_req, res) => ok(res, await service.liveSessions()));
router.get('/sessions', validate(v.sessions), async (req, res) => {
  const { rows, meta } = await service.sessionHistory(req.query);
  ok(res, rows, meta);
});
/** Pull fresh data from the router now instead of waiting for the next job tick. */
router.post('/refresh', async (_req, res) => {
  const sessions = await service.syncSessions();
  const usage = await service.pollUsage();
  ok(res, { sessions, usage });
});
/** Hotspot sharing on Unlimited / Day Pass: 'watch' (flag only) or 'block' (drop shared traffic). */
router.patch('/settings', validate(v.settings), async (req, res) => ok(res, await service.setSharingMode(req.body.sharingMode)));
router.post('/reconcile', async (_req, res) => ok(res, await service.reconcileAll()));

router.get('/tasks', validate(v.tasks), async (req, res) => {
  const { rows, meta } = await service.listTasks(req.query);
  ok(res, rows, meta);
});
router.post('/tasks/:id/complete', validate(v.completeTask), async (req, res) =>
  ok(res, await service.completeTask(req.params.id, req.body)),
);

export default router;
