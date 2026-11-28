import { describe, expect, test } from 'vitest';
import { makeTenant, plan } from '../../../tests/helpers.js';
import { Notification, Subscription, sequelize } from '../../db/models.js';
import { GB } from '../../utils/format.js';
import { addHours } from '../../utils/time.js';
import { applyPurchase, recordUsage, runLifecycle } from './subscriptions.service.js';

const metered = { metering: true, liveSessions: true, autoEnforce: true };
const manual = { metering: false, liveSessions: false, autoEnforce: false };

const buy = (tenant, p, opts = {}) =>
  sequelize.transaction((transaction) =>
    applyPurchase({ tenant, plan: p, startMode: 'after_current', capabilities: metered, transaction, ...opts }),
  );

describe('applyPurchase', () => {
  test('first purchase activates immediately for 30 days with a plan snapshot', async () => {
    const tenant = await makeTenant();
    const now = new Date('2026-12-01T10:00:00Z');
    const { subscription, outcome } = await buy(tenant, await plan('unlimited'), { now });

    expect(outcome).toBe('activated');
    expect(subscription.status).toBe('active');
    expect(subscription.endsAt.toISOString()).toBe('2026-12-31T10:00:00.000Z');
    expect(subscription).toMatchObject({ planName: 'Unlimited', priceNaira: 10000, dataCapBytes: null, maxDevices: 2 });
  });

  test('renewal while active is queued to start when the current plan ends', async () => {
    const tenant = await makeTenant();
    const unlimited = await plan('unlimited');
    const first = (await buy(tenant, unlimited)).subscription;
    const { subscription, outcome } = await buy(tenant, unlimited);

    expect(outcome).toBe('scheduled');
    expect(subscription.startsAt.getTime()).toBe(first.endsAt.getTime());
    // Paying twice in advance stacks a third period after the second.
    const third = (await buy(tenant, unlimited)).subscription;
    expect(third.startsAt.getTime()).toBe(subscription.endsAt.getTime());
  });

  test('"now" replaces the current plan and keeps exactly one active', async () => {
    const tenant = await makeTenant();
    const old = (await buy(tenant, await plan('lite-10gb'))).subscription;
    const { outcome } = await buy(tenant, await plan('unlimited'), { startMode: 'now' });

    expect(outcome).toBe('activated');
    await old.reload();
    expect(old).toMatchObject({ status: 'cancelled', endedReason: 'replaced' });
    expect(await Subscription.count({ where: { tenantId: tenant.id, status: 'active' } })).toBe(1);
  });

  test('data plans are refused in manual mode (no way to meter them)', async () => {
    const tenant = await makeTenant();
    await expect(buy(tenant, await plan('lite-10gb'), { capabilities: manual })).rejects.toMatchObject({
      code: 'PLAN_REQUIRES_METERING',
    });
    await expect(buy(tenant, await plan('unlimited'), { capabilities: manual })).resolves.toMatchObject({
      outcome: 'activated',
    });
  });

  test('top-up adds 5GB, keeps the expiry, and revives an exhausted plan', async () => {
    const tenant = await makeTenant();
    const sub = (await buy(tenant, await plan('lite-10gb'))).subscription;
    await sub.update({ status: 'exhausted', bytesUsed: 10 * GB, endedReason: 'data_exhausted' });

    const { subscription, outcome } = await buy(tenant, await plan('topup-5gb'));
    expect(outcome).toBe('topped_up');
    expect(subscription.id).toBe(sub.id);
    expect(subscription.dataCapBytes).toBe(15 * GB);
    expect(subscription.status).toBe('active');
    expect(subscription.endsAt.getTime()).toBe(sub.endsAt.getTime());
  });

  test('Flexi bundle lasts 90 days, and top-ups apply to it', async () => {
    const tenant = await makeTenant();
    const now = new Date('2026-12-01T10:00:00Z');
    const { subscription } = await buy(tenant, await plan('flexi-20gb'), { now });
    expect(subscription).toMatchObject({ planName: 'Flexi 20GB', dataCapBytes: 20 * GB, maxDevices: 5 });
    expect(subscription.endsAt.toISOString()).toBe('2027-03-01T10:00:00.000Z');

    const topped = (await buy(tenant, await plan('topup-5gb'), { now })).subscription;
    expect(topped.id).toBe(subscription.id);
    expect(topped.dataCapBytes).toBe(25 * GB);
  });

  test('top-up without a data plan is refused', async () => {
    const tenant = await makeTenant();
    await buy(tenant, await plan('unlimited'));
    await expect(buy(tenant, await plan('topup-5gb'))).rejects.toMatchObject({ code: 'NO_DATA_PLAN' });
  });

  test('suspended tenants cannot buy', async () => {
    const tenant = await makeTenant({ status: 'suspended' });
    await expect(buy(tenant, await plan('unlimited'))).rejects.toMatchObject({ code: 'TENANT_NOT_ACTIVE' });
  });
});

describe('runLifecycle', () => {
  test('expires a finished plan and hands over to the queued renewal without an "expired" alert', async () => {
    const tenant = await makeTenant();
    const start = new Date('2026-12-01T10:00:00Z');
    const unlimited = await plan('unlimited');
    const first = (await buy(tenant, unlimited, { now: start })).subscription;
    const renewal = (await buy(tenant, unlimited, { now: start })).subscription;

    const affected = await runLifecycle(addHours(first.endsAt, 0.01));
    expect(affected).toEqual([tenant.id]);
    expect((await first.reload()).status).toBe('expired');
    expect((await renewal.reload()).status).toBe('active');
    expect(await Notification.count({ where: { type: 'expired' } })).toBe(0);
  });

  test('a plan with no renewal expires and raises a WhatsApp reminder', async () => {
    const tenant = await makeTenant();
    const sub = (await buy(tenant, await plan('day-pass'))).subscription;
    await runLifecycle(addHours(sub.endsAt, 1));
    expect((await sub.reload()).status).toBe('expired');
    const n = await Notification.findOne({ where: { type: 'expired' } });
    expect(n.whatsappLink).toMatch(/^https:\/\/wa\.me\/2348031234567\?text=/);
  });
});

describe('recordUsage', () => {
  test('marks a data plan exhausted when the cap is reached', async () => {
    const tenant = await makeTenant();
    const sub = (await buy(tenant, await plan('lite-10gb'))).subscription;

    expect(await recordUsage({ tenant, bytesDown: 6 * GB, bytesUp: 0 })).toEqual({ exhausted: false });
    expect(await recordUsage({ tenant, bytesDown: 3 * GB, bytesUp: GB })).toEqual({ exhausted: true });
    await sub.reload();
    expect(sub).toMatchObject({ status: 'exhausted', bytesUsed: 10 * GB });
    expect(await Notification.count({ where: { type: 'data_exhausted' } })).toBe(1);
  });

  test('unlimited plans accumulate usage but are never exhausted', async () => {
    const tenant = await makeTenant();
    const sub = (await buy(tenant, await plan('unlimited'))).subscription;
    await recordUsage({ tenant, bytesDown: 500 * GB, bytesUp: 20 * GB });
    expect((await sub.reload()).status).toBe('active');
  });
});
