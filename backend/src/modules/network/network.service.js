import { Op } from 'sequelize';
import {
  CounterSnapshot,
  Device,
  NetworkSession,
  RouterTask,
  Subscription,
  Tenant,
  sequelize,
} from '../../db/models.js';
import { getNetworkController } from '../../network/index.js';
import { AppError } from '../../utils/AppError.js';
import { decrypt } from '../../utils/crypto.js';
import { logger } from '../../utils/logger.js';
import { pageMeta, toOffset } from '../../utils/pagination.js';
import { config } from '../../config/index.js';
import { messages, notify } from '../notifications/notifications.service.js';
import { getSetting, updateSetting } from '../settings/settings.service.js';
import { recordUsage } from '../subscriptions/subscriptions.service.js';

/**
 * Desired-state reconciliation.
 * The database is the source of truth for who SHOULD have access; this module makes the network
 * match it. Every operation is idempotent, so it is safe to call after any change and on a timer.
 * If the router is unreachable the error is stored on the tenant and the next run retries.
 */

async function revokeReason(tenant) {
  if (tenant.status !== 'active') return tenant.status;
  const last = await Subscription.findOne({
    where: { tenantId: tenant.id, status: { [Op.in]: ['expired', 'exhausted', 'cancelled'] } },
    order: [['updatedAt', 'DESC']],
  });
  return { expired: 'plan expired', exhausted: 'data used up', cancelled: 'plan cancelled' }[last?.status] ?? 'no active plan';
}

/** Store manual-mode checklist items, skipping duplicates and superseding stale ones. */
export async function saveTasks(tenant, tasks = [], { subscriptionId } = {}) {
  for (const task of tasks) {
    const fingerprint = `${task.action}:${task.macAddresses.length ? task.macAddresses.join(',') : `none:${subscriptionId ?? ''}`}`;
    // Skip if the most recent instruction about these same devices already says this.
    const recent = await RouterTask.findAll({
      where: { tenantId: tenant.id, status: { [Op.ne]: 'dismissed' } },
      order: [['createdAt', 'DESC']],
      limit: 20,
    });
    const latest = recent.find(
      (t) => t.fingerprint === fingerprint || t.macAddresses.some((m) => task.macAddresses.includes(m)),
    );
    if (latest?.fingerprint === fingerprint) continue;
    // A newer instruction replaces pending ones it fully covers
    // (e.g. "allow A,B" then the plan expires → only "block A,B" matters).
    const pending = await RouterTask.findAll({ where: { tenantId: tenant.id, status: 'pending' } });
    for (const old of pending) {
      if (old.macAddresses.every((m) => task.macAddresses.includes(m))) await old.update({ status: 'dismissed' });
    }
    await RouterTask.create({ tenantId: tenant.id, fingerprint, ...task });
  }
}

/**
 * Make the network match the database for one tenant.
 * @returns {Promise<{ ok: boolean, state: 'granted'|'revoked', error?: string }>}
 */
export async function syncTenantAccess(tenantId) {
  const ctrl = getNetworkController();
  const tenant = await Tenant.findByPk(tenantId, { include: [{ model: Device, as: 'devices' }] });
  if (!tenant) throw AppError.notFound('Tenant');
  const active = await Subscription.findOne({ where: { tenantId, status: 'active' } });
  const desired = tenant.status === 'active' && active ? 'granted' : 'revoked';

  try {
    if (desired === 'granted') {
      const result = await ctrl.grantAccess({
        tenant,
        password: decrypt(tenant.networkPasswordEnc),
        subscription: active,
        devices: tenant.devices,
      });
      // A new data plan starts counting from zero on the router.
      if (ctrl.capabilities.metering && active.dataCapBytes != null && !active.counterResetAt) {
        await ctrl.resetCounters(tenant.networkUsername);
        await CounterSnapshot.upsert({ username: tenant.networkUsername, bytesDown: 0, bytesUp: 0 });
        await active.update({ counterResetAt: new Date() });
      }
      await saveTasks(tenant, result.tasks, { subscriptionId: active.id });
    } else if (ctrl.capabilities.autoEnforce || tenant.accessState === 'granted') {
      // In manual mode, only create a "block" task if we previously told the admin to allow them.
      const result = await ctrl.revokeAccess({ tenant, devices: tenant.devices, reason: await revokeReason(tenant) });
      await saveTasks(tenant, result.tasks);
    }
    await tenant.update({ accessState: desired, networkSyncedAt: new Date(), networkSyncError: null });
    return { ok: true, state: desired };
  } catch (err) {
    logger.warn({ err, tenantId }, 'network sync failed; will retry');
    await tenant.update({ networkSyncError: err.message.slice(0, 500) });
    return { ok: false, state: desired, error: err.message, code: err.code };
  }
}

/** Sync many tenants without letting one failure stop the rest, unless the router is unreachable. */
export async function syncTenants(ids) {
  const results = [];
  for (const id of ids) {
    const res = await syncTenantAccess(id);
    results.push(res);
    if (res.code === 'NETWORK_UNREACHABLE') {
      logger.warn({ remaining: ids.length - results.length }, 'router unreachable; aborting remaining sync batch');
      break;
    }
  }
  return results;
}

/** Periodic safety net: re-push everyone (cheap at building scale, catches manual edits on the router). */
export async function reconcileAll() {
  const ctrl = getNetworkController();
  const where = ctrl.capabilities.autoEnforce ? { status: { [Op.ne]: 'archived' } } : { networkSyncError: { [Op.ne]: null } };
  const tenants = await Tenant.findAll({ where, attributes: ['id'] });
  return syncTenants(tenants.map((t) => t.id));
}

/** Poll the router's counters, turn them into deltas, and charge them to subscriptions. */
export async function pollUsage(now = new Date()) {
  const ctrl = getNetworkController();
  if (!ctrl.capabilities.metering) return { polled: 0 };

  const counters = await ctrl.readCounters();
  const tenants = await Tenant.findAll({ where: { networkUsername: counters.map((c) => c.username) } });
  const byUsername = new Map(tenants.map((t) => [t.networkUsername, t]));
  const snapshots = new Map(
    (await CounterSnapshot.findAll({ where: { username: counters.map((c) => c.username) } })).map((s) => [s.username, s]),
  );
  const toResync = [];

  for (const c of counters) {
    const snap = snapshots.get(c.username) ?? { bytesDown: 0, bytesUp: 0 };
    // Counter went backwards ⇒ router rebooted or counters were reset: everything is new usage.
    const down = c.bytesDown >= snap.bytesDown ? c.bytesDown - snap.bytesDown : c.bytesDown;
    const up = c.bytesUp >= snap.bytesUp ? c.bytesUp - snap.bytesUp : c.bytesUp;
    await CounterSnapshot.upsert({ username: c.username, bytesDown: c.bytesDown, bytesUp: c.bytesUp });

    const tenant = byUsername.get(c.username);
    if (!tenant || down + up === 0) continue;
    const { exhausted } = await recordUsage({ tenant, bytesDown: down, bytesUp: up, at: now });
    if (exhausted) toResync.push(tenant.id);
  }
  if (toResync.length) await syncTenants(toResync);
  return { polled: counters.length };
}

/** Mirror the router's active-session table into connection history. */
export async function syncSessions(now = new Date()) {
  const ctrl = getNetworkController();
  if (!ctrl.capabilities.liveSessions) return { open: 0 };

  const active = await ctrl.listActiveSessions();
  const tenants = await Tenant.findAll({ attributes: ['id', 'networkUsername'] });
  const tenantByUsername = new Map(tenants.map((t) => [t.networkUsername, t]));
  const open = await NetworkSession.findAll({ where: { endedAt: null } });
  const openByKey = new Map(open.map((s) => [`${s.username}|${s.macAddress}`, s]));
  const seen = new Set();

  await sequelize.transaction(async (transaction) => {
    for (const a of active) {
      const key = `${a.username}|${a.macAddress}`;
      seen.add(key);
      const tenant = tenantByUsername.get(a.username);

      let device = null;
      if (tenant && a.macAddress) {
        [device] = await Device.findOrCreate({
          where: { macAddress: a.macAddress },
          defaults: { tenantId: tenant.id, macAddress: a.macAddress, source: 'discovered', firstSeenAt: now },
          transaction,
        });
        if (device.tenantId === tenant.id) await device.update({ lastSeenAt: now }, { transaction });
        else device = null; // MAC registered to someone else; don't reassign silently
        await Tenant.update({ lastSeenAt: now }, { where: { id: tenant.id }, transaction });
      }

      const existing = openByKey.get(key);
      const fields = { lastSeenAt: now, ipAddress: a.ipAddress, bytesDown: a.bytesDown, bytesUp: a.bytesUp };
      if (existing) await existing.update(fields, { transaction });
      else {
        await NetworkSession.create(
          {
            tenantId: tenant?.id ?? null,
            deviceId: device?.id ?? null,
            username: a.username,
            macAddress: a.macAddress,
            startedAt: a.loginAt,
            ...fields,
          },
          { transaction },
        );
      }
    }
    for (const [key, s] of openByKey) {
      if (!seen.has(key)) await s.update({ endedAt: s.lastSeenAt }, { transaction });
    }
  });
  return { open: active.length };
}

/**
 * Hotspot sharing on time passes. Push the current policy (watch/block) to the router, then turn
 * the router's "seen sharing" IP list into tenant flags + one alert per tenant per day.
 */
export async function checkSharing(now = new Date()) {
  const ctrl = getNetworkController();
  if (!ctrl.capabilities.liveSessions) return { flagged: 0 };
  const { sharingMode } = await getSetting('network');
  await ctrl.applySharingPolicy(sharingMode);

  const ips = await ctrl.listSharingSuspects();
  if (!ips.length) return { flagged: 0 };
  const sessions = await NetworkSession.findAll({
    where: { endedAt: null, ipAddress: ips, tenantId: { [Op.ne]: null } },
    include: [{ model: Tenant, as: 'tenant' }],
  });
  const day = now.toLocaleDateString('en-CA', { timeZone: config.timezone });
  const seen = new Set();
  for (const s of sessions) {
    if (seen.has(s.tenantId)) continue;
    seen.add(s.tenantId);
    await s.tenant.update({ sharingFlaggedAt: now });
    await notify({
      tenant: s.tenant,
      type: 'sharing_detected',
      dedupeKey: `sharing:${s.tenantId}:${day}`,
      ...(await messages.sharingDetected({ tenant: s.tenant, blocked: sharingMode === 'block' })),
    });
  }
  return { flagged: seen.size };
}

export async function setSharingMode(sharingMode) {
  const next = await updateSetting('network', { sharingMode });
  const ctrl = getNetworkController();
  if (ctrl.capabilities.liveSessions) {
    try {
      await ctrl.applySharingPolicy(sharingMode);
    } catch (err) {
      logger.warn({ err }, 'could not apply sharing policy now; the next check will retry');
    }
  }
  return next;
}

let healthCache = { at: 0, value: null };

export async function status() {
  const ctrl = getNetworkController();
  if (Date.now() - healthCache.at > 30_000) healthCache = { at: Date.now(), value: await ctrl.health() };
  const failing = await Tenant.count({ where: { networkSyncError: { [Op.ne]: null } } });
  const { sharingMode } = await getSetting('network');
  return {
    mode: ctrl.mode,
    capabilities: ctrl.capabilities,
    health: healthCache.value,
    tenantsWithSyncErrors: failing,
    sharingMode,
  };
}

export async function liveSessions() {
  const rows = await NetworkSession.findAll({
    where: { endedAt: null },
    include: [{ model: Tenant, as: 'tenant', attributes: ['id', 'fullName', 'flatLabel'] }],
    order: [['startedAt', 'DESC']],
  });
  return rows;
}

export async function sessionHistory({ tenantId, page, limit }) {
  const { rows, count } = await NetworkSession.findAndCountAll({
    where: tenantId ? { tenantId } : {},
    include: [
      { model: Tenant, as: 'tenant', attributes: ['id', 'fullName', 'flatLabel'] },
    ],
    order: [['startedAt', 'DESC']],
    ...toOffset({ page, limit }),
  });
  return { rows, meta: pageMeta({ page, limit }, count) };
}

export async function listTasks({ status, page, limit }) {
  const { rows, count } = await RouterTask.findAndCountAll({
    where: status ? { status } : {},
    include: [{ model: Tenant, as: 'tenant', attributes: ['id', 'fullName', 'flatLabel'] }],
    order: [['createdAt', 'DESC']],
    ...toOffset({ page, limit }),
  });
  return { rows, meta: pageMeta({ page, limit }, count) };
}

export async function completeTask(id, { status }) {
  const task = await RouterTask.findByPk(id);
  if (!task) throw AppError.notFound('Task');
  await task.update({ status, completedAt: status === 'done' ? new Date() : null });
  return task;
}
