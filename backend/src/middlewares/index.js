import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import rateLimitLib from 'express-rate-limit';
import { pinoHttp } from 'pino-http';
import { UniqueConstraintError, ValidationError as SequelizeValidationError, ForeignKeyConstraintError } from 'sequelize';
import { config } from '../config/index.js';
import { Admin } from '../db/models.js';
import { adminPasswordVersion } from '../modules/auth/auth.service.js';
import { AppError } from '../utils/AppError.js';
import { logger } from '../utils/logger.js';

export function requestId(req, res, next) {
  const incoming = req.get('x-request-id');
  req.id = incoming && incoming.length <= 64 ? incoming : randomUUID();
  res.set('x-request-id', req.id);
  next();
}

export const requestLogger = pinoHttp({
  logger,
  genReqId: (req) => req.id,
  autoLogging: { ignore: (req) => req.url === '/api/v1/health' },
  customLogLevel: (_req, res, err) => (err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info'),
});

export const rateLimit = rateLimitLib({
  windowMs: 60_000,
  limit: config.isTest ? 10_000 : 300,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, _res, next) => next(new AppError('Too many requests, slow down', 'RATE_LIMITED', 429)),
});

/** Brute-force protection for the login endpoint. */
export const loginRateLimit = rateLimitLib({
  windowMs: 15 * 60_000,
  limit: config.isTest ? 10_000 : 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, _res, next) =>
    next(new AppError('Too many login attempts. Try again in 15 minutes.', 'RATE_LIMITED', 429)),
});

export async function auth(req, _res, next) {
  const header = req.get('authorization') ?? '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return next(new AppError('Authentication required', 'UNAUTHENTICATED', 401));
  try {
    const payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
    // Tenant portal tokens are signed with the same key; they must never open admin routes.
    if (payload.role !== 'admin') throw new Error('not an admin token');
    const admin = await Admin.findByPk(payload.sub, { attributes: ['id', 'email', 'passwordHash'] });
    if (!admin || (payload.pv && payload.pv !== adminPasswordVersion(admin))) {
      throw new Error('admin session invalidated');
    }
    req.user = { id: admin.id, email: admin.email };
    return next();
  } catch {
    return next(new AppError('Session expired, please log in again', 'UNAUTHENTICATED', 401));
  }
}

/** Verify a tenant-portal token. The DB check (status, password version) lives in the portal module. */
export function readTenantToken(req) {
  const [scheme, token] = (req.get('authorization') ?? '').split(' ');
  if (scheme !== 'Bearer' || !token) return null;
  try {
    const payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
    return payload.role === 'tenant' ? payload : null;
  } catch {
    return null;
  }
}

/**
 * validate({ body, query, params }) with Joi. Coerces types and applies defaults.
 * Express 5 makes req.query a getter, so validated values are redefined as own properties.
 */
export const validate = (schema) => (req, _res, next) => {
  for (const key of ['params', 'query', 'body']) {
    if (!schema[key]) continue;
    const { value, error } = schema[key].validate(req[key] ?? {}, { abortEarly: false, stripUnknown: true });
    if (error) {
      return next(
        new AppError('Validation failed', 'VALIDATION_ERROR', 422, {
          details: error.details.map((d) => ({ path: d.path.join('.'), message: d.message.replace(/"/g, '') })),
        }),
      );
    }
    Object.defineProperty(req, key, { value, writable: true, enumerable: true, configurable: true });
  }
  return next();
};

export function notFound(req, _res, next) {
  next(new AppError(`Route ${req.method} ${req.path} not found`, 'NOT_FOUND', 404));
}

 
export function errorHandler(err, req, res, _next) {
  let status = err.status ?? err.statusCode ?? 500;
  let code = err.code && typeof err.code === 'string' && err instanceof AppError ? err.code : 'INTERNAL';
  let message = err.message;
  let details = err.details;

  if (err instanceof UniqueConstraintError) {
    status = 409;
    code = 'CONFLICT';
    const field = err.errors?.[0]?.path;
    message = field ? `That ${field.replace(/_/g, ' ')} is already in use` : 'Resource already exists';
    details = err.errors?.map((e) => ({ path: e.path, message: e.message }));
  } else if (err instanceof ForeignKeyConstraintError) {
    status = 409;
    code = 'CONFLICT';
    message = 'This record is referenced by other records and cannot be changed that way';
  } else if (err instanceof SequelizeValidationError) {
    status = 422;
    code = 'VALIDATION_ERROR';
    details = err.errors.map((e) => ({ path: e.path, message: e.message }));
  } else if (err.type === 'entity.parse.failed') {
    status = 400;
    code = 'INVALID_JSON';
    message = 'Request body is not valid JSON';
  } else if (!(err instanceof AppError) && status < 500) {
    code = 'BAD_REQUEST';
  }

  if (status >= 500) {
    logger.error({ err, requestId: req.id }, 'request failed');
    if (!(err instanceof AppError)) message = 'Internal server error';
  }
  res.status(status).json({ error: { code, message, ...(details && { details }), requestId: req.id } });
}
