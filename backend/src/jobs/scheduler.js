import { Op } from 'sequelize';
import { NetworkSession, UsageSample, sequelize } from '../db/models.js';
import { getNetworkController } from '../network/index.js';
import { checkSharing, pollUsage, reconcileAll, syncSessions, syncTenants } from '../modules/network/network.service.js';
import { runReminders } from '../modules/notifications/notifications.service.js';
import { runLifecycle } from '../modules/subscriptions/subscriptions.service.js';
import { logger } from '../utils/logger.js';
import { DAY } from '../utils/time.js';

/**
 * In-process job runner. Each job:
 *  - never overlaps itself (in-flight guard),
 *  - takes a Postgres advisory lock, so a second app instance can't run it at the same time,
 *  - logs and swallows its own errors so one failure never stops the others.
 */
export const jobs = [
  {
    name: 'lifecycle',
    everyMs: 60_000,
    run: async () => {
      const tenantIds = await runLifecycle();
      if (tenantIds.length) await syncTenants(tenantIds);
      return { synced: tenantIds.length };
    },
  },
  { name: 'sessions', everyMs: 60_000, when: (c) => c.capabilities.liveSessions, run: () => syncSessions() },
  { name: 'usage', everyMs: 120_000, when: (c) => c.capabilities.metering, run: () => pollUsage() },
  { name: 'reconcile', everyMs: 5 * 60_000, run: () => reconcileAll().then((r) => ({ tenants: r.length })) },
  { name: 'reminders', everyMs: 15 * 60_000, run: () => runReminders() },
  // Matches the router's sharing IPs to open sessions, so it relies on the 'sessions' job above.
  { name: 'sharing', everyMs: 120_000, when: (c) => c.capabilities.liveSessions, run: () => checkSharing() },
  {
    name: 'retention',
    everyMs: DAY,
    run: async () => {
      const cutoff = new Date(Date.now() - 400 * DAY);
      const samples = await UsageSample.destroy({ where: { sampledAt: { [Op.lt]: cutoff } } });
      const sessions = await NetworkSession.destroy({ where: { endedAt: { [Op.lt]: cutoff } } });
      return { samples, sessions };
    },
  },
];

const LOCK_BASE = 734_100; // arbitrary namespace for this app's advisory locks

/**
 * Session-level advisory lock on a single checked-out connection so long router HTTP calls
 * never hold an open Postgres transaction idle-in-transaction.
 */
async function withAdvisoryLock(key, fn) {
  const conn = await sequelize.connectionManager.getConnection({ type: 'write' });
  try {
    const { rows } = await conn.query('SELECT pg_try_advisory_lock($1) AS locked', [key]);
    if (!rows[0]?.locked) return { skipped: 'locked' };
    try {
      return await fn();
    } finally {
      await conn.query('SELECT pg_advisory_unlock($1)', [key]).catch(() => {});
    }
  } finally {
    await sequelize.connectionManager.releaseConnection(conn);
  }
}

export function startScheduler() {
  const controller = getNetworkController();
  const timeouts = [];
  const intervals = [];
  const inFlight = new Set();

  jobs.forEach((job, i) => {
    if (job.when && !job.when(controller)) return;
    let running = false;
    const tick = () => {
      if (running) return;
      running = true;
      const started = Date.now();
      const promise = (async () => {
        try {
          const result = await withAdvisoryLock(LOCK_BASE + i, job.run);
          logger.debug({ job: job.name, ms: Date.now() - started, result }, 'job done');
        } catch (err) {
          logger.error({ err, job: job.name }, 'job failed');
        } finally {
          running = false;
          inFlight.delete(promise);
        }
      })();
      inFlight.add(promise);
    };
    timeouts.push(setTimeout(tick, 2_000 + i * 1_000)); // run soon after boot, staggered
    intervals.push(setInterval(tick, job.everyMs));
  });
  logger.info({ mode: controller.mode }, 'scheduler started');
  return async () => {
    timeouts.forEach(clearTimeout);
    intervals.forEach(clearInterval);
    await Promise.allSettled([...inFlight]);
  };
}
