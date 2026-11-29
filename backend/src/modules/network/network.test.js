import { describe, expect, test } from 'vitest';
import { makeTenant, plan } from '../../../tests/helpers.js';
import { CounterSnapshot, Device, NetworkSession, Notification, RouterTask, Subscription, Tenant, sequelize } from '../../db/models.js';
import { setNetworkController } from '../../network/index.js';
import { createManualController } from '../../network/manual.controller.js';
import { AppError } from '../../utils/AppError.js';
import { GB } from '../../utils/format.js';
import { applyPurchase } from '../subscriptions/subscriptions.service.js';
import { checkSharing, pollUsage, setSharingMode, syncSessions, syncTenantAccess, syncTenants } from './network.service.js';

const caps = { metering: true, liveSessions: true, autoEnforce: true };
const buy = async (tenant, code, capabilities = caps) =>
  sequelize.transaction(async (transaction) =>
    applyPurchase({ tenant, plan: await plan(code), startMode: 'now', capabilities, transaction }),
  );

/** Controller double that reports whatever counters/sessions the test sets. */
function scriptedController() {
  const state = { counters: [], sessions: [], resets: [], granted: [], revoked: [], suspects: [], policy: null };
  return {
    state,
    mode: 'simulated',
    capabilities: caps,
    health: async () => ({ ok: true, message: 'ok' }),
    grantAccess: async ({ tenant }) => (state.granted.push(tenant.networkUsername), {}),
    revokeAccess: async ({ tenant }) => (state.revoked.push(tenant.networkUsername), {}),
    resetCounters: async (u) => state.resets.push(u),
    readCounters: async () => state.counters,
    listActiveSessions: async () => state.sessions,
    applySharingPolicy: async (mode) => {
      state.policy = mode;
    },
    listSharingSuspects: async () => state.suspects,
  };
}

describe('manual mode checklist', () => {
  test('allow on purchase, block on expiry, no duplicates on re-sync', async () => {
    setNetworkController(createManualController());
    const tenant = await makeTenant();
    await Device.create({ tenantId: tenant.id, macAddress: 'AA:BB:CC:00:00:01' });
    await buy(tenant, 'unlimited', { metering: false, liveSessions: false, autoEnforce: false });

    await syncTenantAccess(tenant.id);
    await syncTenantAccess(tenant.id); // idempotent
    let tasks = await RouterTask.findAll({ order: [['createdAt', 'ASC']] });
    expect(tasks.map((t) => [t.action, t.status])).toEqual([['allow', 'pending']]);

    await Subscription.update({ status: 'expired' }, { where: { tenantId: tenant.id } });
    await syncTenantAccess(tenant.id);
    tasks = await RouterTask.findAll({ order: [['createdAt', 'ASC']] });
    // The un-done "allow" is superseded by the "block".
    expect(tasks.map((t) => [t.action, t.status])).toEqual([
      ['allow', 'dismissed'],
      ['block', 'pending'],
    ]);
    expect(tasks[1].title).toContain('plan expired');
  });

  test('never-allowed tenants get no block task', async () => {
    setNetworkController(createManualController());
    const tenant = await makeTenant();
    await Device.create({ tenantId: tenant.id, macAddress: 'AA:BB:CC:00:00:02' });
    await syncTenantAccess(tenant.id);
    expect(await RouterTask.count()).toBe(0);
  });
});

describe('usage polling', () => {
  test('turns cumulative counters into deltas and handles router reboots', async () => {
    const ctrl = scriptedController();
    setNetworkController(ctrl);
    const tenant = await makeTenant();
    const { subscription } = await buy(tenant, 'plus-25gb');
    await syncTenantAccess(tenant.id);
    expect(ctrl.state.resets).toEqual([tenant.networkUsername]); // new data plan starts from zero

    const u = tenant.networkUsername;
    ctrl.state.counters = [{ username: u, bytesDown: 2 * GB, bytesUp: 0 }];
    await pollUsage();
    ctrl.state.counters = [{ username: u, bytesDown: 3 * GB, bytesUp: 0 }];
    await pollUsage();
    expect((await subscription.reload()).bytesUsed).toBe(3 * GB);

    // Reboot: counter drops to 1GB → that 1GB is new usage, not negative.
    ctrl.state.counters = [{ username: u, bytesDown: GB, bytesUp: 0 }];
    await pollUsage();
    expect((await subscription.reload()).bytesUsed).toBe(4 * GB);
    expect((await CounterSnapshot.findByPk(u)).bytesDown).toBe(GB);
  });

  test('cap reached → subscription exhausted and access revoked', async () => {
    const ctrl = scriptedController();
    setNetworkController(ctrl);
    const tenant = await makeTenant();
    const { subscription } = await buy(tenant, 'lite-10gb');
    await syncTenantAccess(tenant.id);

    ctrl.state.counters = [{ username: tenant.networkUsername, bytesDown: 9 * GB, bytesUp: GB }];
    await pollUsage();
    expect((await subscription.reload()).status).toBe('exhausted');
    expect(ctrl.state.revoked).toContain(tenant.networkUsername);
  });
});

describe('session sync', () => {
  test('opens, updates and closes connection history; discovers devices', async () => {
    const ctrl = scriptedController();
    setNetworkController(ctrl);
    const tenant = await makeTenant();
    const session = {
      username: tenant.networkUsername,
      macAddress: 'AA:BB:CC:00:00:09',
      ipAddress: '10.5.50.20',
      loginAt: new Date(Date.now() - 60_000),
      bytesDown: 100,
      bytesUp: 10,
    };
    ctrl.state.sessions = [session];
    await syncSessions();
    ctrl.state.sessions = [{ ...session, bytesDown: 900 }];
    await syncSessions();

    let rows = await NetworkSession.findAll();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ tenantId: tenant.id, bytesDown: 900, endedAt: null });
    expect(await Device.count({ where: { tenantId: tenant.id, source: 'discovered' } })).toBe(1);

    ctrl.state.sessions = [];
    await syncSessions();
    rows = await NetworkSession.findAll();
    expect(rows[0].endedAt).not.toBeNull();
  });
});

describe('hotspot sharing', () => {
  test('router-reported IPs are matched to tenants, flagged once per day, and the policy is pushed', async () => {
    const ctrl = scriptedController();
    setNetworkController(ctrl);
    const tenant = await makeTenant();
    ctrl.state.sessions = [
      { username: tenant.networkUsername, macAddress: 'AA:BB:CC:00:00:10', ipAddress: '10.5.50.30', loginAt: new Date(), bytesDown: 0, bytesUp: 0 },
    ];
    await syncSessions();
    ctrl.state.suspects = ['10.5.50.30', '10.5.50.99'];

    expect(await checkSharing()).toEqual({ flagged: 1 });
    expect(await checkSharing()).toEqual({ flagged: 1 });
    expect(ctrl.state.policy).toBe('watch');
    expect((await Tenant.findByPk(tenant.id)).sharingFlaggedAt).not.toBeNull();
    const alerts = await Notification.findAll({ where: { type: 'sharing_detected' } });
    expect(alerts).toHaveLength(1);
    expect(alerts[0].whatsappLink).toContain('wa.me');

    await setSharingMode('block');
    expect(ctrl.state.policy).toBe('block');
  });
});

describe('sync batch circuit breaker', () => {
  test('syncTenants stops early when the router is unreachable', async () => {
    const ctrl = scriptedController();
    let calls = 0;
    ctrl.grantAccess = async () => {
      calls += 1;
      throw new AppError('MikroTik unreachable: ETIMEDOUT', 'NETWORK_UNREACHABLE', 502);
    };
    setNetworkController(ctrl);

    const t1 = await makeTenant();
    const t2 = await makeTenant();
    const t3 = await makeTenant();
    await buy(t1, 'unlimited');
    await buy(t2, 'unlimited');
    await buy(t3, 'unlimited');

    const results = await syncTenants([t1.id, t2.id, t3.id]);
    expect(calls).toBe(1);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ ok: false, code: 'NETWORK_UNREACHABLE' });
  });
});
