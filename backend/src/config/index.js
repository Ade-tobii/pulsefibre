import { config as loadEnv } from 'dotenv';
import Joi from 'joi';

loadEnv({ quiet: true });

const bool = Joi.boolean().truthy('true', '1', 'yes').falsy('false', '0', 'no');

const schema = Joi.object({
  NODE_ENV: Joi.string().valid('development', 'test', 'production').default('development'),
  PORT: Joi.number().port().default(4000),
  LOG_LEVEL: Joi.string().valid('fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent').default('info'),

  DATABASE_URL: Joi.string().uri({ scheme: ['postgres', 'postgresql'] }).required(),
  DATABASE_SSL: bool.default(false),
  DATABASE_SSL_REJECT_UNAUTHORIZED: bool.default(true),

  JWT_SECRET: Joi.string().min(32).required(),
  JWT_EXPIRES_IN: Joi.string().default('12h'),
  // 32-byte key, hex encoded. Encrypts tenant Wi-Fi passwords at rest.
  ENCRYPTION_KEY: Joi.string().hex().length(64).required(),
  CORS_ORIGINS: Joi.string().default('http://localhost:5173'),

  ADMIN_EMAIL: Joi.string().email({ tlds: { allow: false } }).required(),
  ADMIN_PASSWORD: Joi.string().min(10).required(),
  ADMIN_NAME: Joi.string().default('Admin'),

  BUSINESS_NAME: Joi.string().default('PulseFibre'),
  TIMEZONE: Joi.string().default('Africa/Lagos'),

  // manual    = MTN router only; the app produces a checklist of allow/block actions for you.
  // mikrotik  = the app controls a MikroTik hotspot through the RouterOS v7 REST API.
  // simulated = in-memory fake router with generated traffic, for development and demos.
  NETWORK_MODE: Joi.string().valid('manual', 'mikrotik', 'simulated').default('manual'),
  MIKROTIK_URL: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .when('NETWORK_MODE', { is: 'mikrotik', then: Joi.required() }),
  MIKROTIK_USERNAME: Joi.string().when('NETWORK_MODE', { is: 'mikrotik', then: Joi.required() }),
  MIKROTIK_PASSWORD: Joi.string().when('NETWORK_MODE', { is: 'mikrotik', then: Joi.required() }),
  // RouterOS ships a self-signed certificate. Only allow this over the WireGuard tunnel.
  MIKROTIK_TLS_INSECURE: bool.default(false),
  MIKROTIK_TIMEOUT_MS: Joi.number().integer().min(1000).default(8000),

  JOBS_ENABLED: bool.default(true),
}).unknown(true);

const { value: env, error } = schema.validate(process.env, { abortEarly: false, convert: true });
if (error) {
  console.error('Invalid environment configuration:\n' + error.details.map((d) => `  - ${d.message}`).join('\n'));
  process.exit(1);
}

export const config = Object.freeze({
  env: env.NODE_ENV,
  isTest: env.NODE_ENV === 'test',
  isProd: env.NODE_ENV === 'production',
  port: env.PORT,
  logLevel: env.NODE_ENV === 'test' ? 'silent' : env.LOG_LEVEL,
  databaseUrl: env.DATABASE_URL,
  databaseSsl: env.DATABASE_SSL,
  databaseSslRejectUnauthorized: env.DATABASE_SSL_REJECT_UNAUTHORIZED,
  jwtSecret: env.JWT_SECRET,
  jwtExpiresIn: env.JWT_EXPIRES_IN,
  encryptionKey: Buffer.from(env.ENCRYPTION_KEY, 'hex'),
  corsOrigins: env.CORS_ORIGINS.split(',').map((s) => s.trim()),
  admin: { email: env.ADMIN_EMAIL.toLowerCase(), password: env.ADMIN_PASSWORD, name: env.ADMIN_NAME },
  businessName: env.BUSINESS_NAME,
  timezone: env.TIMEZONE,
  network: {
    mode: env.NETWORK_MODE,
    mikrotik: {
      url: env.MIKROTIK_URL,
      username: env.MIKROTIK_USERNAME,
      password: env.MIKROTIK_PASSWORD,
      tlsInsecure: env.MIKROTIK_TLS_INSECURE,
      timeoutMs: env.MIKROTIK_TIMEOUT_MS,
    },
  },
  jobsEnabled: env.JOBS_ENABLED,
});
