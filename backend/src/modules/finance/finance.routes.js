import { Router } from 'express';
import Joi from 'joi';
import { EXPENSE_CATEGORIES } from '../../db/models.js';
import { auth, validate } from '../../middlewares/index.js';
import { created, noContent, ok } from '../../utils/response.js';
import { getSetting } from '../settings/settings.service.js';
import * as service from './finance.service.js';

const v = {
  settings: {
    body: Joi.object({
      lineMonthlyCostNaira: Joi.number().integer().min(0).max(10_000_000),
      otherMonthlyCostNaira: Joi.number().integer().min(0).max(10_000_000),
      launchDate: Joi.string().isoDate().allow(null),
      lineMonthlyCapGb: Joi.number().integer().min(1).max(100_000).allow(null),
      lineResetDay: Joi.number().integer().min(1).max(28),
    }).min(1),
  },
  business: {
    body: Joi.object({
      bankName: Joi.string().trim().max(80).allow(''),
      accountNumber: Joi.string().trim().max(30).allow(''),
      accountName: Joi.string().trim().max(120).allow(''),
      paymentInstructions: Joi.string().trim().max(300).allow(''),
      // Your WhatsApp number: tenants' "Buy" and "Contact" buttons in the portal message it.
      ownerWhatsapp: Joi.string().trim().pattern(/^\+?[0-9 ()-]{7,20}$/).allow(''),
    }).min(1),
  },
  expense: {
    body: Joi.object({
      label: Joi.string().trim().min(2).max(120).required(),
      category: Joi.string().valid(...EXPENSE_CATEGORIES).required(),
      amountNaira: Joi.number().integer().min(1).max(100_000_000).required(),
      incurredAt: Joi.string().isoDate().required(),
      note: Joi.string().trim().max(300).allow('', null),
    }),
  },
  id: { params: Joi.object({ id: Joi.string().uuid().required() }) },
};

const actor = (req) => ({ actorId: req.user.id });

const router = Router();
router.use(auth);
router.get('/summary', async (_req, res) => ok(res, await service.summary()));
router.patch('/settings', validate(v.settings), async (req, res) => ok(res, await service.updateSettings(req.body, actor(req))));
router.get('/business', async (_req, res) => ok(res, await getSetting('business')));
router.patch('/business', validate(v.business), async (req, res) => ok(res, await service.updateBusiness(req.body, actor(req))));
router.get('/expenses', async (_req, res) => ok(res, await service.listExpenses()));
router.post('/expenses', validate(v.expense), async (req, res) => created(res, await service.createExpense(req.body, actor(req))));
router.delete('/expenses/:id', validate(v.id), async (req, res) => {
  await service.deleteExpense(req.params.id, actor(req));
  noContent(res);
});
export default router;
