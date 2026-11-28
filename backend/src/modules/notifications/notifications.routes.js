import { Router } from 'express';
import Joi from 'joi';
import { auth, validate } from '../../middlewares/index.js';
import { paginationQuery } from '../../utils/pagination.js';
import { ok } from '../../utils/response.js';
import * as service from './notifications.service.js';

const v = {
  list: { query: Joi.object({ ...paginationQuery, status: Joi.string().valid('open', 'dismissed') }) },
  dismiss: { params: Joi.object({ id: Joi.string().uuid().required() }) },
};

const router = Router();
router.use(auth);
router.get('/', validate(v.list), async (req, res) => {
  const { rows, meta } = await service.list(req.query);
  ok(res, rows, meta);
});
router.post('/:id/dismiss', validate(v.dismiss), async (req, res) => ok(res, await service.dismiss(req.params.id)));
export default router;
