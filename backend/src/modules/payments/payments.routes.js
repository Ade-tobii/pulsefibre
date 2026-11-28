import { Router } from 'express';
import Joi from 'joi';
import { PAYMENT_METHODS } from '../../db/models.js';
import { auth, validate } from '../../middlewares/index.js';
import { paginationQuery } from '../../utils/pagination.js';
import { created, ok } from '../../utils/response.js';
import * as service from './payments.service.js';

const v = {
  create: {
    body: Joi.object({
      tenantId: Joi.string().uuid().required(),
      planId: Joi.string().uuid().required(),
      // Defaults to the plan price; override for discounts or partial agreements.
      amountNaira: Joi.number().integer().min(0).max(10_000_000),
      method: Joi.string().valid(...PAYMENT_METHODS).default('bank_transfer'),
      reference: Joi.string().trim().max(80).allow('', null),
      paidAt: Joi.date().max('now').iso(),
      note: Joi.string().trim().max(300).allow('', null),
      // "now" replaces the current plan immediately; "after_current" queues it as a renewal.
      startMode: Joi.string().valid('now', 'after_current').default('after_current'),
    }),
  },
  list: {
    query: Joi.object({
      ...paginationQuery,
      tenantId: Joi.string().uuid(),
      from: Joi.date().iso(),
      to: Joi.date().iso(),
    }),
  },
};

const router = Router();
router.use(auth);
router.post('/', validate(v.create), async (req, res) => created(res, await service.recordPayment(req.body, { actorId: req.user.id })));
router.get('/', validate(v.list), async (req, res) => {
  const { rows, meta } = await service.list(req.query);
  ok(res, rows, meta);
});
export default router;
