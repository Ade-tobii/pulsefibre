import { Router } from 'express';
import { Op, QueryTypes } from 'sequelize';
import { config } from '../../config/index.js';
import { NetworkSession, Notification, RouterTask, Subscription, Tenant, sequelize } from '../../db/models.js';
import { auth } from '../../middlewares/index.js';
import { ok } from '../../utils/response.js';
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

  // Without a queued renewal, an expiring plan needs chasing.
  const renewed = new Set(
    (
      await Subscription.findAll({
        where: { status: 'scheduled', tenantId: expiringSoon.map((s) => s.tenantId) },
        attributes: ['tenantId'],
      })
    ).map((s) => s.tenantId),
  );

  return {
    tenants: { active: tenantsActive, withActivePlan: activeSubs.length },
    online: network.capabilities.liveSessions
      ? { tenants: new Set(onlineRows.map((r) => r.tenantId).filter(Boolean)).size, devices: onlineRows.length }
      : null,
    usageTodayBytes: Number(today?.bytes ?? 0),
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
