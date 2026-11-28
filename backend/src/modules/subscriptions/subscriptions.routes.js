import { Router } from 'express';
import Joi from 'joi';
import { SUBSCRIPTION_STATUSES } from '../../db/models.js';
import { auth, validate } from '../../middlewares/index.js';
import { paginationQuery } from '../../utils/pagination.js';
import { ok } from '../../utils/response.js';
import { syncTenantAccess } from '../network/network.service.js';
import * as service from './subscriptions.service.js';

const v = {
  list: {
    query: Joi.object({
      ...paginationQuery,
      status: Joi.string().valid(...SUBSCRIPTION_STATUSES),
      tenantId: Joi.string().uuid(),
    }),
  },
  cancel: {
    params: Joi.object({ id: Joi.string().uuid().required() }),
    body: Joi.object({ reason: Joi.string().trim().max(40).allow('', null) }),
  },
};

const router = Router();
router.use(auth);
router.get('/', validate(v.list), async (req, res) => {
  const { rows, meta } = await service.list(req.query);
  ok(res, rows, meta);
});
router.post('/:id/cancel', validate(v.cancel), async (req, res) => {
  const sub = await service.cancel(req.params.id, { actorId: req.user.id, reason: req.body.reason });
  const sync = await syncTenantAccess(sub.tenantId);
  ok(res, { subscription: sub, sync });
});
export default router;
