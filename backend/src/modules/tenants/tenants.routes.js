import { Router } from 'express';
import Joi from 'joi';
import { TENANT_STATUSES } from '../../db/models.js';
import { auth, validate } from '../../middlewares/index.js';
import { paginationQuery } from '../../utils/pagination.js';
import { created, noContent, ok } from '../../utils/response.js';
import * as network from '../network/network.service.js';
import * as service from './tenants.service.js';

const phone = Joi.string()
  .trim()
  .pattern(/^\+?[0-9 ()-]{7,20}$/)
  .messages({ 'string.pattern.base': 'phone must be a valid phone number' });

const tenantFields = {
  fullName: Joi.string().trim().min(2).max(120),
  flatLabel: Joi.string().trim().min(1).max(40),
  phone,
  email: Joi.string().trim().email({ tlds: { allow: false } }).allow(null, ''),
  notes: Joi.string().trim().max(2000).allow(null, ''),
};

const idParam = { params: Joi.object({ id: Joi.string().uuid().required() }) };

const v = {
  list: {
    query: Joi.object({
      ...paginationQuery,
      limit: Joi.number().integer().min(1).max(100).default(100),
      status: Joi.string().valid(...TENANT_STATUSES),
      search: Joi.string().trim().max(80).allow(''),
    }),
  },
  create: {
    body: Joi.object({
      ...tenantFields,
      fullName: tenantFields.fullName.required(),
      flatLabel: tenantFields.flatLabel.required(),
      phone: tenantFields.phone.required(),
    }),
  },
  update: { ...idParam, body: Joi.object(tenantFields).min(1) },
  addDevice: {
    ...idParam,
    body: Joi.object({ macAddress: Joi.string().trim().required(), label: Joi.string().trim().max(60).allow('', null) }),
  },
  removeDevice: { params: Joi.object({ id: Joi.string().uuid().required(), deviceId: Joi.string().uuid().required() }) },
  usage: { ...idParam, query: Joi.object({ days: Joi.number().integer().min(1).max(180).default(30) }) },
  sessions: { ...idParam, query: Joi.object(paginationQuery) },
};

const actor = (req) => ({ actorId: req.user.id });

const router = Router();
router.use(auth);

router.get('/', validate(v.list), async (req, res) => {
  const { rows, meta } = await service.list(req.query);
  ok(res, rows, meta);
});
router.post('/', validate(v.create), async (req, res) => created(res, await service.create(req.body, actor(req))));
router.get('/:id', validate(idParam), async (req, res) => ok(res, await service.getDetail(req.params.id)));
router.patch('/:id', validate(v.update), async (req, res) => ok(res, await service.update(req.params.id, req.body, actor(req))));

router.post('/:id/suspend', validate(idParam), async (req, res) =>
  ok(res, await service.setStatus(req.params.id, 'suspended', actor(req))),
);
router.post('/:id/reactivate', validate(idParam), async (req, res) =>
  ok(res, await service.setStatus(req.params.id, 'active', actor(req))),
);
router.post('/:id/archive', validate(idParam), async (req, res) =>
  ok(res, await service.setStatus(req.params.id, 'archived', actor(req))),
);
router.post('/:id/sync', validate(idParam), async (req, res) => ok(res, await network.syncTenantAccess(req.params.id)));

router.get('/:id/credentials', validate(idParam), async (req, res) =>
  ok(res, await service.credentials(req.params.id, actor(req))),
);
router.post('/:id/credentials/reset', validate(idParam), async (req, res) =>
  ok(res, await service.resetPassword(req.params.id, actor(req))),
);

router.post('/:id/devices', validate(v.addDevice), async (req, res) =>
  created(res, await service.addDevice(req.params.id, req.body, actor(req))),
);
router.delete('/:id/devices/:deviceId', validate(v.removeDevice), async (req, res) => {
  await service.removeDevice(req.params.id, req.params.deviceId, actor(req));
  noContent(res);
});

router.get('/:id/usage', validate(v.usage), async (req, res) => ok(res, await service.dailyUsage(req.params.id, req.query)));
router.get('/:id/sessions', validate(v.sessions), async (req, res) => {
  const { rows, meta } = await network.sessionHistory({ tenantId: req.params.id, ...req.query });
  ok(res, rows, meta);
});

export default router;
