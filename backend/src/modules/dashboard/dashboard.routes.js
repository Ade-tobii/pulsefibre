import { Router } from 'express';
import { Op, QueryTypes } from 'sequelize';
import { config } from '../../config/index.js';
import { NetworkSession, Notification, RouterTask, Subscription, Tenant, sequelize } from '../../db/models.js';
import { auth } from '../../middlewares/index.js';
import { ok } from '../../utils/response.js';
import { billingCycleWindow } from '../../utils/time.js';
import { summary as financeSummary } from '../finance/finance.service.js';
import { status as networkStatus } from '../network/network.service.js';

async function overview(now = new Date()) {
  const in72h = new Date(now.getTime() + 72 * 3600_000);
  const [tenantsActive, activeSubs, expiringSoon, onlineRows, pendingTasks, notifications, finance, network, today] =
    await Promise.all([
      Tenant.count({ where: { status: 'active' } }),
      Subscription.findAll({ where: { status: 'active' }, attributes: ['planName'] }),
      Subscription.findAll({
        where: { status: 'active', endsAt: { [Op.lte]: in72h } },
        include: [{ model: Tenant, as: 'tenant', attributes: ['id', 'fullName', 'flatLabel', 'phone'] }],
        order: [['endsAt', 'ASC']],
      }),
      NetworkSession.findAll({ where: { endedAt: null }, attributes: ['tenantId'] }),
      RouterTask.count({ where: { status: 'pending' } }),
      Notification.findAll({
        where: { status: 'open' },
        include: [{ model: Tenant, as: 'tenant', attributes: ['id', 'fullName', 'flatLabel'] }],
        order: [['createdAt', 'DESC']],
        limit: 8,
      }),
      financeSummary(now),
      networkStatus(),
      sequelize.query(
        `SELECT COALESCE(SUM(bytes_down + bytes_up), 0)::bigint AS bytes
           FROM usage_samples
          WHERE (sampled_at AT TIME ZONE :tz)::date = (now() AT TIME ZONE :tz)::date`,
        { replacements: { tz: config.timezone }, type: QueryTypes.SELECT, plain: true },
      ),
    ]);

  const planMix = {};
  for (const s of activeSubs) planMix[s.planName] = (planMix[s.planName] ?? 0) + 1;

  const resetDay = finance.settings.lineResetDay ?? 1;
  const cycle = billingCycleWindow(now, resetDay);

  // Without a queued renewal, an expiring plan needs chasing.
  const [scheduledRows, cycleUsageRow] = await Promise.all([
    expiringSoon.length
      ? Subscription.findAll({
          where: { status: 'scheduled', tenantId: expiringSoon.map((s) => s.tenantId) },
          attributes: ['tenantId'],
        })
      : Promise.resolve([]),
    sequelize.query(
      `SELECT COALESCE(SUM(bytes_down + bytes_up), 0)::bigint AS bytes
         FROM usage_samples
        WHERE (sampled_at AT TIME ZONE :tz)::date >= :startDate::date
          AND (sampled_at AT TIME ZONE :tz)::date < :endDate::date`,
      {
        replacements: { tz: config.timezone, startDate: cycle.startDate, endDate: cycle.endDate },
        type: QueryTypes.SELECT,
        plain: true,
      },
    ),
  ]);
  const renewed = new Set(scheduledRows.map((s) => s.tenantId));

  const cycleUsedBytes = Number(cycleUsageRow?.bytes ?? 0);
  const capGb = finance.settings.lineMonthlyCapGb ?? null;
  const capBytes = capGb ? capGb * 1024 ** 3 : null;

  return {
    tenants: { active: tenantsActive, withActivePlan: activeSubs.length },
    online: network.capabilities.liveSessions
      ? { tenants: new Set(onlineRows.map((r) => r.tenantId).filter(Boolean)).size, devices: onlineRows.length }
      : null,
    usageTodayBytes: Number(today?.bytes ?? 0),
    buildingUsage: {
      usedBytes: cycleUsedBytes,
      capGb,
      capBytes,
      percent: capBytes ? Math.round((cycleUsedBytes / capBytes) * 100) : null,
      projectedBytes: cycleUsedBytes > 0 ? Math.round((cycleUsedBytes / cycle.daysElapsed) * cycle.daysTotal) : 0,
      resetDay,
      cycleStart: cycle.startDate,
      cycleEnd: cycle.endDate,
      daysElapsed: cycle.daysElapsed,
      daysTotal: cycle.daysTotal,
      daysRemaining: cycle.daysRemaining,
    },
    planMix: Object.entries(planMix).map(([plan, count]) => ({ plan, count })),
    expiringSoon: expiringSoon.map((s) => ({
      subscriptionId: s.id,
      tenant: s.tenant,
      planName: s.planName,
      endsAt: s.endsAt,
      renewed: renewed.has(s.tenantId),
    })),
    pendingTasks,
    notifications,
    finance: { thisMonth: finance.thisMonth, breakEven: finance.breakEven, history: finance.history },
    network,
  };
}

const router = Router();
router.use(auth);
router.get('/overview', async (_req, res) => ok(res, await overview()));
export default router;
