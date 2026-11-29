import pg from 'pg';
import { Sequelize } from 'sequelize';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';

// Postgres BIGINT (int8) comes back as a string by default. Byte counters stay far below
// Number.MAX_SAFE_INTEGER (9 PB), so parse them as numbers.
pg.types.setTypeParser(20, (v) => (v === null ? null : Number.parseInt(v, 10)));

export const sequelize = new Sequelize(config.databaseUrl, {
  dialect: 'postgres',
  logging: config.env === 'development' && config.logLevel === 'debug' ? (sql) => logger.debug(sql) : false,
  define: { underscored: true },
  pool: { max: 10, min: 0, idle: 10_000 },
  dialectOptions: config.databaseSsl ? { ssl: { require: true, rejectUnauthorized: config.databaseSslRejectUnauthorized } } : {},
});
