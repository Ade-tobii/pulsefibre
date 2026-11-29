import { createApp } from './app.js';
import { config } from './config/index.js';
import { migrator } from './db/migrator.js';
import { seed } from './db/seed.js';
import { sequelize } from './db/sequelize.js';
import { startScheduler } from './jobs/scheduler.js';
import { logger } from './utils/logger.js';

async function main() {
  await sequelize.authenticate();
  // Apply pending migrations and idempotent seed on boot: one command deploys.
  await migrator.up();
  await seed();

  const server = createApp().listen(config.port, () =>
    logger.info({ port: config.port, mode: config.network.mode }, `${config.businessName} API listening`),
  );
  const stopJobs = config.jobsEnabled ? startScheduler() : async () => {};

  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'shutting down');
    setTimeout(() => process.exit(1), 10_000).unref();
    server.close(async () => {
      await stopJobs();
      await sequelize.close();
      process.exit(0);
    });
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

process.on('unhandledRejection', (err) => logger.error({ err }, 'unhandled rejection'));

main().catch((err) => {
  logger.fatal({ err }, 'failed to start');
  process.exit(1);
});
