import { Router } from 'express';
import rateLimitLib from 'express-rate-limit';
import Joi from 'joi';
import { config } from '../../config/index.js';
import { readTenantToken, validate } from '../../middlewares/index.js';
import { AppError } from '../../utils/AppError.js';
import { ok } from '../../utils/response.js';
import * as service from './portal.service.js';

const loginLimit = rateLimitLib({
  windowMs: 15 * 60_000,
  limit: config.isTest ? 10_000 : 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, _res, next) => next(new AppError('Too many attempts. Try again in 15 minutes.', 'RATE_LIMITED', 429)),
});

async function tenantAuth(req, _res, next) {
  const payload = readTenantToken(req);
  if (!payload) return next(new AppError('Please sign in', 'UNAUTHENTICATED', 401));
  try {
    req.tenant = await service.resolveTenant(payload);
    return next();
  } catch (err) {
    return next(err);
  }
}

const v = {
  login: {
    body: Joi.object({
      username: Joi.string().trim().max(40).required(),
      password: Joi.string().trim().max(100).required(),
    }),
  },
  acceptTerms: { body: Joi.object({ version: Joi.string().max(20).required() }) },
};

const router = Router();
router.post('/login', loginLimit, validate(v.login), async (req, res) => ok(res, await service.login(req.body)));
// Public: plan list for the "New to PulseFibre?" page. No login, no personal data.
router.get('/plans', async (_req, res) => ok(res, await service.publicPlans()));
router.get('/me', tenantAuth, async (req, res) => ok(res, await service.dashboard(req.tenant)));
router.post('/terms/accept', tenantAuth, validate(v.acceptTerms), async (req, res) =>
  ok(res, await service.acceptTerms(req.tenant, req.body)),
);
export default router;
