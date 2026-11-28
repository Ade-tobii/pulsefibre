import { Op, QueryTypes } from 'sequelize';
import { config } from '../../config/index.js';
import { Device, NetworkSession, Payment, Subscription, Tenant, sequelize } from '../../db/models.js';
import { getNetworkController } from '../../network/index.js';
import { AppError } from '../../utils/AppError.js';
import { decrypt, encrypt, generatePassword } from '../../utils/crypto.js';
import { normalizeMac } from '../../utils/format.js';
import { pageMeta, toOffset } from '../../utils/pagination.js';
import { audit } from '../audit/audit.service.js';
import { saveTasks, syncTenantAccess } from '../network/network.service.js';

const ONLINE_WINDOW_MS = 3 * 60_000;

export function toPublic(t) {
  const { networkPasswordEnc: _omit, ...rest } = t.toJSON();
  return rest;
}

function slug(s) {
  return String(s)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** "Flat 2" + "Ada Obi" → "flat-2-ada"; suffixes -2, -3… if taken. */
async function uniqueUsername(flatLabel, fullName, transaction) {
  const base = `${slug(flatLabel)}-${slug(fullName.split(' ')[0])}`.slice(0, 30).replace(/-+$/, '') || 'tenant';
  for (let i = 1; i < 100; i += 1) {
    const candidate = i === 1 ? base : `${base}-${i}`;
    if (!(await Tenant.count({ where: { networkUsername: candidate }, transaction }))) return candidate;
  }
  throw AppError.conflict('Could not generate a unique network username');
}

export async function create(input, { actorId }) {
  return sequelize.transaction(async (transaction) => {
    const tenant = await Tenant.create(
      {
        ...input,
        networkUsername: await uniqueUsername(input.flatLabel, input.fullName, transaction),
        networkPasswordEnc: encrypt(generatePassword()),
      },
      { transaction },
    );
    await audit({ actorId, action: 'tenant.create', entityType: 'tenant', entityId: tenant.id }, { transaction });
    return toPublic(tenant);
  });
}

export async function list({ status, search, page, limit }) {
  const where = {};
  if (status) where.status = status;
  else where.status = { [Op.ne]: 'archived' };
  if (search) {
    where[Op.or] = ['fullName', 'flatLabel', 'phone', 'networkUsername'].map((f) => ({ [f]: { [Op.iLike]: `%${search}%` } }));
  }
  const { rows, count } = await Tenant.findAndCountAll({
    where,
    include: [
      { model: Subscription, as: 'subscriptions', where: { status: { [Op.in]: ['active', 'scheduled', 'exhausted'] } }, required: false },
    ],
    order: [['flatLabel', 'ASC'], ['fullName', 'ASC']],
    distinct: true,
    ...toOffset({ page, limit }),
  });
  const now = Date.now();
  return {
    rows: rows.map((t) => {
      const subs = t.subscriptions ?? [];
      const { subscriptions: _s, ...rest } = toPublic(t);
      const current =
        subs.find((s) => s.status === 'active') ??
        subs.filter((s) => s.status === 'exhausted' && s.endsAt > new Date()).sort((a, b) => b.endsAt - a.endsAt)[0] ??
        null;
      return {
        ...rest,
        currentSubscription: current,
        queuedSubscriptions: subs.filter((s) => s.status === 'scheduled').length,
        online: Boolean(t.lastSeenAt && now - t.lastSeenAt.getTime() < ONLINE_WINDOW_MS),
      };
    }),
    meta: pageMeta({ page, limit }, count),
  };
}

async function mustFind(id, opts = {}) {
  const tenant = await Tenant.findByPk(id, opts);
  if (!tenant) throw AppError.notFound('Tenant');
  return tenant;
}

export async function getDetail(id) {
  const tenant = await mustFind(id, { include: [{ model: Device, as: 'devices' }] });
  const [subscriptions, payments, openSessions] = await Promise.all([
    Subscription.findAll({ where: { tenantId: id }, order: [['startsAt', 'DESC']], limit: 24 }),
    Payment.findAll({ where: { tenantId: id }, order: [['paidAt', 'DESC']], limit: 24 }),
    NetworkSession.count({ where: { tenantId: id, endedAt: null } }),
  ]);
  return {
    ...toPublic(tenant),
    devices: tenant.devices.sort((a, b) => a.createdAt - b.createdAt),
    activeSubscription: subscriptions.find((s) => s.status === 'active') ?? null,
    scheduledSubscriptions: subscriptions.filter((s) => s.status === 'scheduled').reverse(),
    subscriptions,
    payments,
    online: openSessions > 0,
    openSessions,
  };
}

export async function update(id, input, { actorId }) {
  const tenant = await mustFind(id);
  await tenant.update(input);
  await audit({ actorId, action: 'tenant.update', entityType: 'tenant', entityId: id, data: input });
  return toPublic(tenant);
}

export async function setStatus(id, status, { actorId }) {
  const tenant = await mustFind(id);
  if (tenant.status === status) return { tenant: toPublic(tenant), sync: null };
  await tenant.update({ status });
  await audit({ actorId, action: `tenant.${status}`, entityType: 'tenant', entityId: id });
  const sync = await syncTenantAccess(id);
  return { tenant: toPublic(await tenant.reload()), sync };
}

/** Reveal Wi-Fi login. Audited, because it's a secret. */
export async function credentials(id, { actorId }) {
  const tenant = await mustFind(id);
  await audit({ actorId, action: 'tenant.credentials.view', entityType: 'tenant', entityId: id });
  const mode = getNetworkController().mode;
  return {
    username: tenant.networkUsername,
    password: decrypt(tenant.networkPasswordEnc),
    howToConnect:
      mode === 'manual'
        ? `Connect to the ${config.businessName} Wi-Fi with the shared Wi-Fi password. Your device must be registered first.`
        : `Connect to the ${config.businessName} Wi-Fi. A login page opens; sign in with this username and password.`,
  };
}

export async function resetPassword(id, { actorId }) {
  const tenant = await mustFind(id);
  await tenant.update({ networkPasswordEnc: encrypt(generatePassword()) });
  await audit({ actorId, action: 'tenant.credentials.reset', entityType: 'tenant', entityId: id });
  await syncTenantAccess(id);
  return credentials(id, { actorId });
}

export async function addDevice(tenantId, { macAddress, label }, { actorId }) {
  const tenant = await mustFind(tenantId);
  const mac = normalizeMac(macAddress);
  if (!mac) throw AppError.badRequest('That is not a valid MAC address (e.g. A4:5E:60:12:34:56)', 'INVALID_MAC');
  const existing = await Device.findOne({ where: { macAddress: mac } });
  if (existing && existing.tenantId !== tenantId) {
    throw AppError.conflict('This device is registered to another tenant', 'DEVICE_TAKEN');
  }
  const device = existing ?? (await Device.create({ tenantId, macAddress: mac, label, source: 'manual' }));
  if (existing && label) await existing.update({ label });
  await audit({ actorId, action: 'device.add', entityType: 'tenant', entityId: tenantId, data: { mac } });
  await syncTenantAccess(tenant.id); // manual mode: produces an updated "allow" task
  return device;
}

export async function removeDevice(tenantId, deviceId, { actorId }) {
  const tenant = await mustFind(tenantId);
  const device = await Device.findOne({ where: { id: deviceId, tenantId } });
  if (!device) throw AppError.notFound('Device');
  await device.destroy();
  await audit({ actorId, action: 'device.remove', entityType: 'tenant', entityId: tenantId, data: { mac: device.macAddress } });
  const ctrl = getNetworkController();
  if (!ctrl.capabilities.autoEnforce && tenant.accessState === 'granted') {
    const { tasks } = await ctrl.revokeAccess({ tenant, devices: [device], reason: 'device removed' });
    await saveTasks(tenant, tasks);
  }
}

/** Daily usage in the business timezone, zero-filled, oldest first. */
export async function dailyUsage(tenantId, { days }) {
  await mustFind(tenantId);
  const rows = await sequelize.query(
    `WITH d AS (
       SELECT generate_series(
         (now() AT TIME ZONE :tz)::date - (:days - 1),
         (now() AT TIME ZONE :tz)::date, interval '1 day')::date AS day
     )
     SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
            COALESCE(SUM(u.bytes_down), 0)::bigint AS "bytesDown",
            COALESCE(SUM(u.bytes_up), 0)::bigint AS "bytesUp"
       FROM d
       LEFT JOIN usage_samples u
         ON u.tenant_id = :tenantId AND (u.sampled_at AT TIME ZONE :tz)::date = d.day
      GROUP BY d.day ORDER BY d.day`,
    { replacements: { tz: config.timezone, days, tenantId }, type: QueryTypes.SELECT },
  );
  return rows;
}
