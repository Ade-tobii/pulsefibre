import { Router } from 'express';
import Joi from 'joi';
import { PLAN_CATEGORIES, Plan } from '../../db/models.js';
import { auth, validate } from '../../middlewares/index.js';
import { getNetworkController } from '../../network/index.js';
import { AppError } from '../../utils/AppError.js';
import { created, ok } from '../../utils/response.js';
import { audit } from '../audit/audit.service.js';

const fields = {
  name: Joi.string().trim().min(2).max(80),
  description: Joi.string().trim().max(300).allow('', null),
  priceNaira: Joi.number().integer().min(0).max(10_000_000),
  durationHours: Joi.number().integer().min(1).max(24 * 366),
  dataCapMb: Joi.number().integer().min(1).max(100 * 1024 * 1024).allow(null),
  downMbps: Joi.number().integer().min(1).max(1000),
  upMbps: Joi.number().integer().min(1).max(1000),
  maxDevices: Joi.number().integer().min(1).max(20),
  isActive: Joi.boolean(),
  sortOrder: Joi.number().integer(),
};

const v = {
  list: { query: Joi.object({ includeInactive: Joi.boolean().default(true) }) },
  create: {
    body: Joi.object({
      ...fields,
      category: Joi.string().valid(...PLAN_CATEGORIES).required(),
      name: fields.name.required(),
      priceNaira: fields.priceNaira.required(),
      // Time plans have no cap; data plans and top-ups need one.
      dataCapMb: Joi.when('category', {
        is: 'time',
        then: Joi.valid(null).default(null),
        otherwise: fields.dataCapMb.invalid(null).required(),
      }),
      durationHours: Joi.when('category', {
        is: 'topup',
        then: Joi.valid(null).default(null),
        otherwise: fields.durationHours.required(),
      }),
    }),
  },
  update: {
    params: Joi.object({ id: Joi.string().uuid().required() }),
    body: Joi.object(fields).min(1),
  },
};

/** The plan "kind" drives purchase rules; it follows from the category (and length for time passes). */
function kindFor(category, durationHours) {
  if (category === 'topup') return 'topup';
  if (category === 'time') return durationHours <= 24 ? 'day_pass' : 'unlimited';
  return 'data';
}

function slug(s) {
  return String(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30);
}

const router = Router();
router.use(auth);

router.get('/', validate(v.list), async (req, res) => {
  const plans = await Plan.findAll({
    where: req.query.includeInactive ? {} : { isActive: true },
    order: [['sortOrder', 'ASC'], ['priceNaira', 'ASC']],
  });
  const { metering } = getNetworkController().capabilities;
  // Tell the UI which plans can actually be sold in the current network mode.
  ok(res, plans.map((p) => ({ ...p.toJSON(), sellable: p.isActive && (!p.requiresMetering || metering) })));
});

router.post('/', validate(v.create), async (req, res) => {
  const body = req.body;
  const kind = kindFor(body.category, body.durationHours);
  let code = slug(body.name) || 'plan';
  for (let i = 2; await Plan.count({ where: { code } }); i += 1) code = `${slug(body.name)}-${i}`;
  const maxSort = (await Plan.max('sortOrder')) ?? 0;
  const plan = await Plan.create({
    downMbps: kind === 'topup' ? null : 10,
    upMbps: kind === 'topup' ? null : 3,
    maxDevices: kind === 'topup' ? null : 2,
    sortOrder: maxSort + 10,
    ...body,
    code,
    kind,
    requiresMetering: kind === 'data' || kind === 'topup',
  });
  await audit({ actorId: req.user.id, action: 'plan.create', entityType: 'plan', entityId: plan.id, data: body });
  created(res, plan);
});

/** Editing a plan affects future purchases only; existing subscriptions keep their snapshot. */
router.patch('/:id', validate(v.update), async (req, res) => {
  const plan = await Plan.findByPk(req.params.id);
  if (!plan) throw AppError.notFound('Plan');
  const body = { ...req.body };
  if (plan.kind === 'topup') delete body.durationHours;
  if ((plan.kind === 'data' || plan.kind === 'topup') && body.dataCapMb === null) {
    throw AppError.badRequest('Data plans need a data cap. Use a time pass for no cap.', 'INVALID_PLAN');
  }
  if ((plan.kind === 'unlimited' || plan.kind === 'day_pass') && body.dataCapMb) {
    throw AppError.badRequest(`${plan.name} is a time pass and cannot have a data cap`, 'INVALID_PLAN');
  }
  await plan.update(body);
  await audit({ actorId: req.user.id, action: 'plan.update', entityType: 'plan', entityId: plan.id, data: body });
  ok(res, plan);
});

export default router;
