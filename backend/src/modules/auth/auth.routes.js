import { Router } from 'express';
import Joi from 'joi';
import { auth, loginRateLimit, validate } from '../../middlewares/index.js';
import { noContent, ok } from '../../utils/response.js';
import * as service from './auth.service.js';

const schemas = {
  login: { body: Joi.object({ email: Joi.string().email({ tlds: { allow: false } }).required(), password: Joi.string().max(200).required() }) },
  changePassword: {
    body: Joi.object({
      currentPassword: Joi.string().required(),
      newPassword: Joi.string().min(10).max(200).required(),
    }),
  },
};

const router = Router();
router.post('/login', loginRateLimit, validate(schemas.login), async (req, res) => ok(res, await service.login(req.body)));
router.get('/me', auth, async (req, res) => ok(res, await service.me(req.user.id)));
router.post('/change-password', auth, validate(schemas.changePassword), async (req, res) => {
  await service.changePassword(req.user.id, req.body);
  noContent(res);
});
export default router;
