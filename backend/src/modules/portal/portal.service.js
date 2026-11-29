import { createHash, timingSafeEqual } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { Op } from 'sequelize';
import { config } from '../../config/index.js';
import { NetworkSession, Payment, Plan, Subscription, Tenant } from '../../db/models.js';
import { getNetworkController } from '../../network/index.js';
import { AppError } from '../../utils/AppError.js';
import { decrypt } from '../../utils/crypto.js';
import { formatNaira, whatsappLink } from '../../utils/format.js';
import { audit } from '../audit/audit.service.js';
import { getSetting } from '../settings/settings.service.js';
import { dailyUsage } from '../tenants/tenants.service.js';

/**
 * Tenant self-service: tenants sign in with the same username + password they use on the Wi-Fi
 * login page, and can see (never change) their plan, data left, expiry, usage and payments.
 */

/** Bump when the terms text changes (frontend/src/features/portal/terms.ts and hotspot/terms.html); tenants re-accept. */
export const TERMS_VERSION = '2026-11-24';

// Changes whenever the admin resets the tenant's password, which signs out old portal sessions.
const passwordVersion = (tenant) => createHash('sha256').update(tenant.networkPasswordEnc).digest('hex').slice(0, 12);

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function login({ username, password }) {
  const tenant = await Tenant.findOne({ where: { networkUsername: username.trim().toLowerCase() } });
  const valid = tenant && tenant.status !== 'archived' && safeEqual(decrypt(tenant.networkPasswordEnc), password.trim());
  if (!valid) throw new AppError('Username or password is incorrect', 'INVALID_CREDENTIALS', 401);
  const token = jwt.sign({ sub: tenant.id, role: 'tenant', pv: passwordVersion(tenant) }, config.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: '30d',
  });
  return { token, tenant: { fullName: tenant.fullName, flatLabel: tenant.flatLabel } };
}

/** Load the tenant behind a verified token, or throw 401 if it's stale. */
export async function resolveTenant(payload) {
  const tenant = payload && (await Tenant.findByPk(payload.sub));
  if (!tenant || tenant.status === 'archived' || payload.pv !== passwordVersion(tenant)) {
    throw new AppError('Please sign in again', 'UNAUTHENTICATED', 401);
  }
  return tenant;
}

const sellable = (plans, ctrl) => plans.filter((p) => !p.requiresMetering || ctrl.capabilities.metering);

/** Payments are manual for now: "Buy" opens WhatsApp to the owner with the request filled in. */
function toPortalPlan(p, ownerPhone, buyText) {
  return {
    id: p.id,
    name: p.name,
    category: p.category,
    kind: p.kind,
    description: p.description,
    priceNaira: p.priceNaira,
    durationHours: p.durationHours,
    dataCapMb: p.dataCapMb,
    downMbps: p.downMbps,
    maxDevices: p.maxDevices,
    buyWhatsappLink: ownerPhone ? whatsappLink(ownerPhone, buyText) : null,
  };
}

/**
 * Public "join" page data for people who aren't customers yet (reachable from the Wi-Fi login page
 * before they've paid). Only prices and a WhatsApp link: no bank details, no tenant data.
 */
export async function publicPlans() {
  const ctrl = getNetworkController();
  const { ownerWhatsapp } = await getSetting('business');
  const plans = await Plan.findAll({ where: { isActive: true }, order: [['sortOrder', 'ASC']] });
  const join = (name, price) =>
    `Hi, I'd like to join ${config.businessName}${name ? ` with ${name} (${formatNaira(price)})` : ''}. My name and flat: `;
  return {
    business: {
      name: config.businessName,
      joinWhatsappLink: ownerWhatsapp ? whatsappLink(ownerWhatsapp, join()) : null,
    },
    plans: sellable(plans, ctrl).map((p) => toPortalPlan(p, ownerWhatsapp, join(p.name, p.priceNaira))),
  };
}

const publicSub = (s) =>
  s && {
    id: s.id,
    planName: s.planName,
    planKind: s.planKind,
    status: s.status,
    startsAt: s.startsAt,
    endsAt: s.endsAt,
    dataCapBytes: s.dataCapBytes,
    bytesUsed: s.bytesUsed,
    downMbps: s.downMbps,
    maxDevices: s.maxDevices,
  };

export async function dashboard(tenant) {
  const ctrl = getNetworkController();
  const business = await getSetting('business');
  const now = new Date();

  const [subs, payments, plans, sessions, openSessions] = await Promise.all([
    Subscription.findAll({
      where: { tenantId: tenant.id, status: { [Op.in]: ['active', 'scheduled', 'exhausted'] } },
      order: [['startsAt', 'ASC']],
    }),
    Payment.findAll({
      where: { tenantId: tenant.id },
      include: [{ model: Plan, as: 'plan', attributes: ['name'] }],
      order: [['paidAt', 'DESC']],
      limit: 10,
    }),
    Plan.findAll({ where: { isActive: true }, order: [['sortOrder', 'ASC']] }),
    ctrl.capabilities.liveSessions
      ? NetworkSession.findAll({ where: { tenantId: tenant.id }, order: [['startedAt', 'DESC']], limit: 8 })
      : [],
    NetworkSession.count({ where: { tenantId: tenant.id, endedAt: null } }),
  ]);

  const active = subs.find((s) => s.status === 'active');
  const exhausted = subs.find((s) => s.status === 'exhausted' && s.endsAt > now);
  const ownerPhone = business.ownerWhatsapp;
  const firstName = tenant.fullName.split(' ')[0];
  const hasBank = Boolean(business.bankName || business.accountNumber || business.accountName);

  return {
    business: {
      name: config.businessName,
      bankDetails: hasBank
        ? {
            bankName: business.bankName || null,
            accountNumber: business.accountNumber || null,
            accountName: business.accountName || null,
          }
        : null,
      paymentInstructions: business.paymentInstructions || null,
      contactWhatsappLink: ownerPhone ? whatsappLink(ownerPhone, `Hi, it's ${firstName} (${tenant.flatLabel}). `) : null,
    },
    tenant: {
      fullName: tenant.fullName,
      flatLabel: tenant.flatLabel,
      username: tenant.networkUsername,
      status: tenant.status,
    },
    capabilities: ctrl.capabilities,
    terms: {
      version: TERMS_VERSION,
      acceptedAt: tenant.termsVersion === TERMS_VERSION ? tenant.termsAcceptedAt : null,
      mustAccept: tenant.termsVersion !== TERMS_VERSION,
    },
    online: openSessions > 0,
    current: publicSub(active ?? exhausted ?? null),
    queued: subs.filter((s) => s.status === 'scheduled').map(publicSub),
    usage: ctrl.capabilities.metering ? await dailyUsage(tenant.id, { days: 14 }) : [],
    sessions: sessions.map((s) => ({
      id: s.id,
      macAddress: s.macAddress,
      startedAt: s.startedAt,
      endedAt: s.endedAt,
      bytesDown: s.bytesDown,
      bytesUp: s.bytesUp,
    })),
    payments: payments.map((p) => ({ id: p.id, paidAt: p.paidAt, amountNaira: p.amountNaira, planName: p.plan?.name })),
    plans: sellable(plans, ctrl).map((p) =>
      toPortalPlan(
        p,
        ownerPhone,
        `Hi, it's ${firstName} (${tenant.flatLabel}). I'd like to buy ${config.businessName} ${p.name} ` +
          `(${formatNaira(p.priceNaira)}). I'm sending the transfer now.`,
      ),
    ),
  };
}

/** Record that the tenant accepted the current terms (kept as evidence, with an audit entry). */
export async function acceptTerms(tenant, { version }) {
  if (version !== TERMS_VERSION) {
    throw AppError.conflict('The terms have been updated. Please reload and read the latest version.', 'TERMS_OUTDATED');
  }
  await tenant.update({ termsAcceptedAt: new Date(), termsVersion: TERMS_VERSION });
  await audit({ action: 'tenant.terms.accept', entityType: 'tenant', entityId: tenant.id, data: { version } });
  return { version: TERMS_VERSION, acceptedAt: tenant.termsAcceptedAt };
}
