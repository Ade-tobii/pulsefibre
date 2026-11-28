import { Op, UniqueConstraintError } from 'sequelize';
import { Payment, Plan, Subscription, Tenant, sequelize } from '../../db/models.js';
import { getNetworkController } from '../../network/index.js';
import { AppError } from '../../utils/AppError.js';
import { pageMeta, toOffset } from '../../utils/pagination.js';
import { audit } from '../audit/audit.service.js';
import { syncTenantAccess } from '../network/network.service.js';
import { messages, notify } from '../notifications/notifications.service.js';
import { applyPurchase } from '../subscriptions/subscriptions.service.js';

/**
 * The main MVP flow: tenant pays you → you record it → their plan starts (or queues) → network updated.
 * Payment + subscription change commit atomically; the network update happens after commit and is
 * retried by the reconcile job if the router is unreachable, so money is never lost to a router error.
 */
export async function recordPayment(input, { actorId }) {
  const { tenantId, planId, method, reference, paidAt, note, startMode } = input;
  const ctrl = getNetworkController();

  let result;
  try {
    result = await sequelize.transaction(async (transaction) => {
      const tenant = await Tenant.findByPk(tenantId, { transaction });
      if (!tenant) throw AppError.notFound('Tenant');
      const plan = await Plan.findByPk(planId, { transaction });
      if (!plan) throw AppError.notFound('Plan');

      const amountNaira = input.amountNaira ?? plan.priceNaira;
      const { subscription, outcome } = await applyPurchase({
        tenant,
        plan,
        startMode,
        capabilities: ctrl.capabilities,
        transaction,
      });
      const payment = await Payment.create(
        {
          tenantId,
          planId,
          subscriptionId: subscription.id,
          amountNaira,
          method,
          reference: reference || null,
          paidAt: paidAt ?? new Date(),
          note,
          recordedById: actorId,
        },
        { transaction },
      );
      await audit(
        {
          actorId,
          action: 'payment.record',
          entityType: 'payment',
          entityId: payment.id,
          data: { tenantId, plan: plan.code, amountNaira, outcome, subscriptionId: subscription.id },
        },
        { transaction },
      );
      return { tenant, plan, payment, subscription, outcome };
    });
  } catch (err) {
    if (err instanceof UniqueConstraintError) {
      throw AppError.conflict('A payment with this reference was already recorded', 'DUPLICATE_PAYMENT');
    }
    throw err;
  }

  const { tenant, plan, payment, subscription, outcome } = result;
  const sync = outcome === 'scheduled' ? null : await syncTenantAccess(tenant.id);
  const notification = await notify({
    tenant,
    type: 'payment_recorded',
    dedupeKey: `payment:${payment.id}`,
    ...(await messages.paymentRecorded({ tenant, payment, subscription, plan })),
  });

  return { payment, subscription, outcome, sync, receiptWhatsappLink: notification.whatsappLink };
}

export async function list({ tenantId, from, to, page, limit }) {
  const where = {};
  if (tenantId) where.tenantId = tenantId;
  if (from || to) where.paidAt = { ...(from && { [Op.gte]: from }), ...(to && { [Op.lt]: to }) };
  const { rows, count } = await Payment.findAndCountAll({
    where,
    include: [
      { model: Tenant, as: 'tenant', attributes: ['id', 'fullName', 'flatLabel'] },
      { model: Plan, as: 'plan', attributes: ['id', 'name', 'kind'] },
      { model: Subscription, as: 'subscription', attributes: ['id', 'status', 'startsAt', 'endsAt'] },
    ],
    order: [['paidAt', 'DESC']],
    ...toOffset({ page, limit }),
  });
  const total = (await Payment.sum('amountNaira', { where })) ?? 0;
  return { rows, meta: { ...pageMeta({ page, limit }, count), totalNaira: total } };
}
