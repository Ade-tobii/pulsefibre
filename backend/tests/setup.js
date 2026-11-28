import { afterAll, beforeAll, beforeEach } from 'vitest';
import { migrator } from '../src/db/migrator.js';
import { sequelize } from '../src/db/sequelize.js';
import { seed } from '../src/db/seed.js';
import { setNetworkController } from '../src/network/index.js';
import { createSimulatedController } from '../src/network/simulated.controller.js';

const BUSINESS_TABLES = [
  'audit_logs',
  'notifications',
  'router_tasks',
  'counter_snapshots',
  'usage_samples',
  'network_sessions',
  'payments',
  'subscriptions',
  'devices',
  'tenants',
  'expenses',
  'settings',
  'plans',
];

beforeAll(async () => {
  await sequelize.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrator.up();
  await seed();
});

beforeEach(async () => {
  await sequelize.query(`TRUNCATE ${BUSINESS_TABLES.join(', ')} RESTART IDENTITY CASCADE`);
  await seed(); // fresh default plans + settings for every test
  setNetworkController(createSimulatedController({ random: () => 99 })); // deterministic: nobody goes online
});

afterAll(async () => {
  await sequelize.close();
});
