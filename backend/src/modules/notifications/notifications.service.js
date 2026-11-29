import { Op } from 'sequelize';
import { config } from '../../config/index.js';
import { QueryTypes } from 'sequelize';
import { Notification, Plan, Subscription, Tenant, sequelize } from '../../db/models.js';
import { AppError } from '../../utils/AppError.js';
import { formatBytes, formatDateTime, formatNaira, whatsappLink } from '../../utils/format.js';
import { pageMeta, toOffset } from '../../utils/pagination.js';
import { getSetting } from '../settings/settings.service.js';

/**
 * Notifications are admin-facing to-dos ("Ada's plan expires tomorrow") with a ready-made
 * WhatsApp message to the tenant. dedupeKey makes every notification fire exactly once.
 */
export async function notify({ tenant = null, type, message, tenantMessage = null, dedupeKey }, { transaction } = {}) {
  const [row] = await Notification.findOrCreate({
    where: { dedupeKey },
    defaults: {
      tenantId: tenant?.id ?? null,
      type,
      message,
      whatsappLink: tenant && tenantMessage ? whatsappLink(tenant.phone, tenantMessage) : null,
      dedupeKey,
    },
    transaction,
  });
  return row;
}

const when = (d) => formatDateTime(d, config.timezone);

/** "Top up 5GB for ₦1,500 or switch to Unlimited for ₦10,000." built from the live plan list. */
async function upgradeHint() {
  const plans = await Plan.findAll({ where: { isActive: true, kind: ['topup', 'unlimited'] }, order: [['sortOrder', 'ASC']] });
  const topup = plans.find((p) => p.kind === 'topup');
  const unlimited = plans.find((p) => p.kind === 'unlimited');
  const parts = [];
  if (topup) parts.push(`top up ${formatBytes(topup.dataCapMb * 1024 * 1024)} for ${formatNaira(topup.priceNaira)}`);
  if (unlimited) parts.push(`switch to ${unlimited.name} for ${formatNaira(unlimited.priceNaira)}`);
  if (!parts.length) return '';
  const text = parts.join(' or ');
  return ` You can ${text}.`;
}

async function payHint() {
  const { bankName, accountNumber, accountName, paymentInstructions } = await getSetting('business');
  const bankLine =
    bankName || accountNumber || accountName
      ? `Transfer to ${[bankName, accountNumber].filter(Boolean).join(' ')}${accountName ? ` (${accountName})` : ''}.`
      : '';
  const hint = [bankLine, paymentInstructions].filter(Boolean).join(' ');
  return hint ? `\n\nTo renew: ${hint}` : '';
}

export const messages = {
  async paymentRecorded({ tenant, payment, subscription, plan }) {
    const scheduled = subscription?.status === 'scheduled';
    return {
      message: `${tenant.fullName} paid ${formatNaira(payment.amountNaira)} for ${plan.name}.`,
      tenantMessage:
        `Hi ${tenant.fullName.split(' ')[0]}, we've received your payment of ${formatNaira(payment.amountNaira)} ` +
        `for ${config.businessName} ${plan.name}. ` +
        (plan.kind === 'topup'
          ? `Your data balance has been topped up.`
          : scheduled
            ? `It starts when your current plan ends (${when(subscription.startsAt)}) and runs until ${when(subscription.endsAt)}.`
            : `You're connected until ${when(subscription.endsAt)}.`) +
        ` Thank you!`,
    };
  },
  async expiringSoon({ tenant, subscription, payHintText }) {
    return {
      message: `${tenant.fullName}'s ${subscription.planName} expires ${when(subscription.endsAt)}.`,
      tenantMessage:
        `Hi ${tenant.fullName.split(' ')[0]}, your ${config.businessName} ${subscription.planName} plan ` +
        `expires on ${when(subscription.endsAt)}. Renew for ${formatNaira(subscription.priceNaira)} to stay connected.` +
        (payHintText ?? (await payHint())),
    };
  },
  async expired({ tenant, subscription }) {
    return {
      message: `${tenant.fullName}'s ${subscription.planName} has expired. Access was removed.`,
      tenantMessage:
        `Hi ${tenant.fullName.split(' ')[0]}, your ${config.businessName} ${subscription.planName} plan has expired. ` +
        `Renew for ${formatNaira(subscription.priceNaira)} to reconnect.` +
        (await payHint()),
    };
  },
  async dataLow({ tenant, subscription, percent, upgradeHintText, payHintText }) {
    const left = Math.max(0, subscription.dataCapBytes - subscription.bytesUsed);
    return {
      message: `${tenant.fullName} has used ${percent}% of their ${subscription.planName} data (${formatBytes(left)} left).`,
      tenantMessage:
        `Hi ${tenant.fullName.split(' ')[0]}, you've used ${percent}% of your ${config.businessName} data. ` +
        `${formatBytes(left)} left.` +
        (upgradeHintText ?? (await upgradeHint())) +
        (payHintText ?? (await payHint())),
    };
  },
  async sharingDetected({ tenant, blocked }) {
    const first = tenant.fullName.split(' ')[0];
    return {
      message: blocked
        ? `${tenant.fullName}'s connection was used to run a phone/laptop hotspot. The shared traffic was blocked.`
        : `${tenant.fullName} appears to be sharing their ${config.businessName} time pass through a phone/laptop hotspot.`,
      tenantMessage:
        `Hi ${first}, our system noticed your ${config.businessName} connection being shared through a phone or laptop hotspot. ` +
        `Unlimited and Day Pass plans are for your own devices only (see the terms you agreed to). ` +
        `Please switch off hotspot sharing. If you'd like to share with others, our Flexi bundles allow up to 5 devices.`,
    };
  },
  async highUsage({ tenant, bytes, avgBytes }) {
    return {
      message:
        `${tenant.fullName} used ${formatBytes(bytes)} in the last 7 days, about ${Math.round(bytes / avgBytes)}× ` +
        `the building average (${formatBytes(avgBytes)}). Worth a friendly check.`,
      tenantMessage: null,
    };
  },
  async dataExhausted({ tenant, subscription }) {
    return {
      message: `${tenant.fullName} has used all their ${subscription.planName} data. Access paused.`,
      tenantMessage:
        `Hi ${tenant.fullName.split(' ')[0]}, your ${config.businessName} data is finished. ` +
        `Access is paused until you renew.` +
        (await upgradeHint()) +
        (await payHint()),
    };
  },
};

/** Scheduled job: expiring-soon and data-low reminders. */
export async function runReminders(now = new Date()) {
  const { expiringSoonHours, dataLowPercent } = await getSetting('reminders');
  const soon = new Date(now.getTime() + expiringSoonHours * 3600_000);

  const expiring = await Subscription.findAll({
    where: { status: 'active', endsAt: { [Op.gt]: now, [Op.lte]: soon } },
    include: [{ model: Tenant, as: 'tenant' }],
  });
  const metered = await Subscription.findAll({
    where: { status: 'active', dataCapBytes: { [Op.gt]: 0 } },
    include: [{ model: Tenant, as: 'tenant' }],
  });

  const payHintText = expiring.length || metered.length ? await payHint() : '';
  const upgradeHintText = metered.length ? await upgradeHint() : '';

  // Batch-check queued renewals in one query instead of once per expiring tenant.
  const renewedIds = expiring.length
    ? new Set(
        (
          await Subscription.findAll({
            where: { tenantId: expiring.map((s) => s.tenantId), status: 'scheduled' },
            attributes: ['tenantId'],
          })
        ).map((s) => s.tenantId),
      )
    : new Set();

  for (const sub of expiring) {
    if (renewedIds.has(sub.tenantId)) continue;
    await notify({
      tenant: sub.tenant,
      type: 'expiring_soon',
      dedupeKey: `expiring:${sub.id}`,
      ...(await messages.expiringSoon({ tenant: sub.tenant, subscription: sub, payHintText })),
    });
  }

  for (const sub of metered) {
    const percent = Math.floor((sub.bytesUsed / sub.dataCapBytes) * 100);
    if (percent < dataLowPercent || percent >= 100) continue;
    await notify({
      tenant: sub.tenant,
      type: 'data_low',
      // Re-arms after a top-up because the cap (part of the key) changes.
      dedupeKey: `data-low:${sub.id}:${sub.dataCapBytes}`,
      ...(await messages.dataLow({ tenant: sub.tenant, subscription: sub, percent, upgradeHintText, payHintText })),
    });
  }

  await flagHighUsage(now);
}

/**
 * Unusually heavy users on time passes (where usage isn't self-limiting): over 2× the building's
 * 7-day average and over 15GB, once at least 3 tenants have usage to compare against.
 */
export async function flagHighUsage(now = new Date()) {
  const rows = await sequelize.query(
    `SELECT u.tenant_id AS "tenantId", SUM(u.bytes_down + u.bytes_up)::bigint AS bytes
       FROM usage_samples u
      WHERE u.sampled_at > :since
      GROUP BY u.tenant_id`,
    { replacements: { since: new Date(now.getTime() - 7 * 86_400_000) }, type: QueryTypes.SELECT },
  );
  if (rows.length < 3) return 0;
  const avg = rows.reduce((s, r) => s + Number(r.bytes), 0) / rows.length;
  const week = `${now.getUTCFullYear()}-w${Math.ceil(((now - new Date(Date.UTC(now.getUTCFullYear(), 0, 1))) / 86_400_000 + 1) / 7)}`;
  let flagged = 0;
  for (const r of rows) {
    const bytes = Number(r.bytes);
    if (bytes < 2 * avg || bytes < 15 * 1024 ** 3) continue;
    const onTimePass = await Subscription.count({ where: { tenantId: r.tenantId, status: 'active', dataCapBytes: null } });
    if (!onTimePass) continue;
    const tenant = await Tenant.findByPk(r.tenantId);
    await notify({
      tenant,
      type: 'high_usage',
      dedupeKey: `high-usage:${r.tenantId}:${week}`,
      ...(await messages.highUsage({ tenant, bytes, avgBytes: avg })),
    });
    flagged += 1;
  }
  return flagged;
}

export async function list({ status, page, limit }) {
  const { rows, count } = await Notification.findAndCountAll({
    where: status ? { status } : {},
    include: [{ model: Tenant, as: 'tenant', attributes: ['id', 'fullName', 'flatLabel'] }],
    order: [['createdAt', 'DESC']],
    ...toOffset({ page, limit }),
  });
  return { rows, meta: pageMeta({ page, limit }, count) };
}

export async function dismiss(id) {
  const row = await Notification.findByPk(id);
  if (!row) throw AppError.notFound('Notification');
  await row.update({ status: 'dismissed' });
  return row;
}
