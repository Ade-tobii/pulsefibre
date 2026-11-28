import { Op } from 'sequelize';
import { Subscription, Tenant, UsageSample, sequelize } from '../../db/models.js';
import { AppError } from '../../utils/AppError.js';
import { mbToBytes } from '../../utils/format.js';
import { pageMeta, toOffset } from '../../utils/pagination.js';
import { addHours } from '../../utils/time.js';
import { audit } from '../audit/audit.service.js';
import { messages, notify } from '../notifications/notifications.service.js';

/**
 * Subscription lifecycle
 *
 *   scheduled ──(startsAt reached)──▶ active ──(endsAt reached)──▶ expired
 *                                       │  ▲
 *                     (data cap reached)│  │(top-up)
 *                                       ▼  │
 *                                    exhausted
 *   any non-final state ──(admin / replaced by "start now" purchase)──▶ cancelled
 *
 * Invariant (enforced by a partial unique index): at most one ACTIVE subscription per tenant.
 * Network access is derived from that: active subscription + active tenant ⇒ access granted.
 */

export const getActive = (tenantId, opts = {}) => Subscription.findOne({ where: { tenantId, status: 'active' }, ...opts });

function snapshot(plan) {
  return {
    planId: plan.id,
    planName: plan.name,
    planKind: plan.kind,
    priceNaira: plan.priceNaira,
    dataCapBytes: mbToBytes(plan.dataCapMb),
    downMbps: plan.downMbps,
    upMbps: plan.upMbps,
    maxDevices: plan.maxDevices,
  };
}

/**
 * Apply a purchase of `plan` for `tenant`. Must run inside the caller's transaction.
 * @param {{ tenant: object, plan: object, startMode: 'now'|'after_current', capabilities: object, now?: Date, transaction: any }} input
 * @returns {Promise<{ subscription: object, outcome: 'activated'|'scheduled'|'topped_up' }>}
 */
export async function applyPurchase({ tenant, plan, startMode, capabilities, now = new Date(), transaction }) {
  if (!plan.isActive) throw AppError.conflict(`${plan.name} is not on sale right now`, 'PLAN_INACTIVE');
  if (tenant.status !== 'active') {
    throw AppError.conflict(`${tenant.fullName} is ${tenant.status}. Reactivate them first.`, 'TENANT_NOT_ACTIVE');
  }
  if (plan.requiresMetering && !capabilities.metering) {
    throw AppError.conflict(
      `${plan.name} needs data metering, which arrives with the MikroTik. In manual mode sell Unlimited or Day Pass.`,
      'PLAN_REQUIRES_METERING',
    );
  }

  // Serialise purchases per tenant so two quick clicks can't create two active plans.
  await Tenant.findByPk(tenant.id, { lock: transaction.LOCK.UPDATE, transaction });

  if (plan.kind === 'topup') {
    const target = await Subscription.findOne({
      where: {
        tenantId: tenant.id,
        status: { [Op.in]: ['active', 'exhausted'] },
        dataCapBytes: { [Op.ne]: null },
        endsAt: { [Op.gt]: now },
      },
      order: [['startsAt', 'DESC']],
      lock: transaction.LOCK.UPDATE,
      transaction,
    });
    if (!target) {
      throw AppError.conflict('Top-ups need an active data plan or Flexi bundle that has not expired', 'NO_DATA_PLAN');
    }
    const changes = { dataCapBytes: target.dataCapBytes + mbToBytes(plan.dataCapMb) };
    if (target.status === 'exhausted' && changes.dataCapBytes > target.bytesUsed) {
      const otherActive = await getActive(tenant.id, { transaction });
      if (!otherActive) Object.assign(changes, { status: 'active', endedAt: null, endedReason: null });
    }
    await target.update(changes, { transaction });
    return { subscription: target, outcome: 'topped_up' };
  }

  const current = await getActive(tenant.id, { transaction, lock: transaction.LOCK.UPDATE });

  if (current && startMode === 'after_current') {
    const lastEnd = await Subscription.max('endsAt', {
      where: { tenantId: tenant.id, status: { [Op.in]: ['active', 'scheduled'] } },
      transaction,
    });
    const startsAt = new Date(lastEnd);
    const subscription = await Subscription.create(
      { tenantId: tenant.id, status: 'scheduled', startsAt, endsAt: addHours(startsAt, plan.durationHours), ...snapshot(plan) },
      { transaction },
    );
    return { subscription, outcome: 'scheduled' };
  }

  if (current) {
    await current.update({ status: 'cancelled', endedAt: now, endedReason: 'replaced' }, { transaction });
  }
  const subscription = await Subscription.create(
    { tenantId: tenant.id, status: 'active', startsAt: now, endsAt: addHours(now, plan.durationHours), ...snapshot(plan) },
    { transaction },
  );
  return { subscription, outcome: 'activated' };
}

/**
 * Scheduled job: expire finished plans and start queued renewals.
 * @returns {Promise<string[]>} tenant ids whose network access must be re-synced
 */
export async function runLifecycle(now = new Date()) {
  const affected = new Set();
  const expiredSubs = [];

  await sequelize.transaction(async (transaction) => {
    const due = await Subscription.findAll({
      where: { status: 'active', endsAt: { [Op.lte]: now } },
      lock: transaction.LOCK.UPDATE,
      skipLocked: true,
      transaction,
    });
    for (const sub of due) {
      await sub.update({ status: 'expired', endedAt: sub.endsAt, endedReason: 'expired' }, { transaction });
      affected.add(sub.tenantId);
      expiredSubs.push(sub);
    }

    // Exhausted plans that also run out of time are simply closed.
    await Subscription.update(
      { endedAt: sequelize.col('ends_at') },
      { where: { status: 'exhausted', endedAt: null, endsAt: { [Op.lte]: now } }, transaction },
    );

    const scheduled = await Subscription.findAll({
      where: { status: 'scheduled', startsAt: { [Op.lte]: now } },
      order: [['startsAt', 'ASC']],
      lock: transaction.LOCK.UPDATE,
      skipLocked: true,
      transaction,
    });
    for (const sub of scheduled) {
      if (sub.endsAt <= now) {
        // The server was down for the whole period; don't hand out a plan that already ended.
        await sub.update({ status: 'expired', endedAt: sub.endsAt, endedReason: 'expired_while_queued' }, { transaction });
        continue;
      }
      if (await getActive(sub.tenantId, { transaction })) continue; // still running; try next tick
      await sub.update({ status: 'active' }, { transaction });
      affected.add(sub.tenantId);
    }
  });

  for (const sub of expiredSubs) {
    const stillActive = await getActive(sub.tenantId);
    if (stillActive) continue; // a queued renewal took over seamlessly, no need to alarm anyone
    const tenant = await Tenant.findByPk(sub.tenantId);
    await notify({
      tenant,
      type: 'expired',
      dedupeKey: `expired:${sub.id}`,
      ...(await messages.expired({ tenant, subscription: sub })),
    });
  }
  return [...affected];
}

/**
 * Record measured usage for a tenant and enforce the data cap.
 * @returns {Promise<{ exhausted: boolean }>}
 */
export async function recordUsage({ tenant, bytesDown, bytesUp, at = new Date() }) {
  let exhaustedSub = null;
  await sequelize.transaction(async (transaction) => {
    const sub = await getActive(tenant.id, { transaction, lock: transaction.LOCK.UPDATE });
    await UsageSample.create(
      { tenantId: tenant.id, subscriptionId: sub?.id ?? null, sampledAt: at, bytesDown, bytesUp },
      { transaction },
    );
    if (!sub) return;
    const bytesUsed = sub.bytesUsed + bytesDown + bytesUp;
    const changes = { bytesUsed };
    if (sub.dataCapBytes != null && bytesUsed >= sub.dataCapBytes) {
      Object.assign(changes, { status: 'exhausted', endedAt: at, endedReason: 'data_exhausted' });
      exhaustedSub = sub;
    }
    await sub.update(changes, { transaction });
  });
  if (exhaustedSub) {
    await notify({
      tenant,
      type: 'data_exhausted',
      dedupeKey: `exhausted:${exhaustedSub.id}:${exhaustedSub.dataCapBytes}`,
      ...(await messages.dataExhausted({ tenant, subscription: exhaustedSub })),
    });
  }
  return { exhausted: Boolean(exhaustedSub) };
}

export async function list({ status, tenantId, page, limit }) {
  const where = {};
  if (status) where.status = status;
  if (tenantId) where.tenantId = tenantId;
  const { rows, count } = await Subscription.findAndCountAll({
    where,
    include: [{ model: Tenant, as: 'tenant', attributes: ['id', 'fullName', 'flatLabel'] }],
    order: [['startsAt', 'DESC']],
    ...toOffset({ page, limit }),
  });
  return { rows, meta: pageMeta({ page, limit }, count) };
}

/** Admin cancels a plan (refund, mistake). @returns tenant id to re-sync */
export async function cancel(id, { actorId, reason }) {
  return sequelize.transaction(async (transaction) => {
    const sub = await Subscription.findByPk(id, { lock: transaction.LOCK.UPDATE, transaction });
    if (!sub) throw AppError.notFound('Subscription');
    if (!['active', 'scheduled', 'exhausted'].includes(sub.status)) {
      throw AppError.conflict(`This plan is already ${sub.status}`, 'INVALID_STATE');
    }
    await sub.update({ status: 'cancelled', endedAt: new Date(), endedReason: reason ?? 'cancelled_by_admin' }, { transaction });
    await audit({ actorId, action: 'subscription.cancel', entityType: 'subscription', entityId: id, data: { reason } }, { transaction });
    return sub;
  });
}
