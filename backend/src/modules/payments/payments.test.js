import request from 'supertest';
import { beforeEach, describe, expect, test } from 'vitest';
import { api, app, loginToken, plan } from '../../../tests/helpers.js';
import { AuditLog, Subscription, Tenant } from '../../db/models.js';
import { getNetworkController, setNetworkController } from '../../network/index.js';
import { createManualController } from '../../network/manual.controller.js';

let http;
let tenantId;

beforeEach(async () => {
  http = api(await loginToken());
  const res = await http.post('/tenants', { fullName: 'Ada Obi', flatLabel: 'Flat 2', phone: '0803 123 4567' });
  expect(res.status).toBe(201);
  tenantId = res.body.data.id;
  expect(res.body.data.networkUsername).toBe('flat-2-ada');
  expect(res.body.data.networkPasswordEnc).toBeUndefined();
});

describe('POST /payments', () => {
  test('requires authentication', async () => {
    const res = await request(app).post('/api/v1/payments').send({});
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  test('validates input', async () => {
    const res = await http.post('/payments', { tenantId: 'nope', method: 'crypto' });
    expect(res.status).toBe(422);
    expect(res.body.error.details.map((d) => d.path)).toEqual(expect.arrayContaining(['tenantId', 'planId', 'method']));
  });

  test('records payment, activates the plan, grants access on the router and returns a WhatsApp receipt', async () => {
    const unlimited = await plan('unlimited');
    const res = await http.post('/payments', { tenantId, planId: unlimited.id, reference: 'GTB-001' });

    expect(res.status).toBe(201);
    expect(res.body.data.outcome).toBe('activated');
    expect(res.body.data.payment.amountNaira).toBe(10000); // defaults to plan price
    expect(res.body.data.sync).toMatchObject({ ok: true, state: 'granted' });
    expect(res.body.data.receiptWhatsappLink).toContain('wa.me/2348031234567');

    const routerUser = getNetworkController()._users.get('flat-2-ada');
    expect(routerUser).toMatchObject({ enabled: true, capBytes: 0, maxDevices: 2 });
    expect((await Tenant.findByPk(tenantId)).accessState).toBe('granted');
    expect(await AuditLog.count({ where: { action: 'payment.record' } })).toBe(1);
  });

  test('the same bank reference cannot be recorded twice', async () => {
    const unlimited = await plan('unlimited');
    await http.post('/payments', { tenantId, planId: unlimited.id, reference: 'GTB-002' }).expect(201);
    const dup = await http.post('/payments', { tenantId, planId: unlimited.id, reference: 'GTB-002' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('DUPLICATE_PAYMENT');
    expect(await Subscription.count({ where: { tenantId } })).toBe(1); // rolled back with the payment
  });

  test('manual mode: payment produces an "allow" checklist task for the MTN router', async () => {
    setNetworkController(createManualController());
    await http.post(`/tenants/${tenantId}/devices`, { macAddress: 'a4-5e-60-12-34-56', label: 'Ada phone' }).expect(201);
    const unlimited = await plan('unlimited');
    await http.post('/payments', { tenantId, planId: unlimited.id }).expect(201);

    const tasks = await http.get('/network/tasks?status=pending');
    const allow = tasks.body.data.filter((t) => t.action === 'allow');
    expect(allow.at(-1)?.macAddresses ?? allow[0].macAddresses).toEqual(['A4:5E:60:12:34:56']);
    expect(allow[0].instructions).toContain('A4:5E:60:12:34:56');

    // Data plans are blocked in manual mode, with a clear reason.
    const lite = await plan('lite-10gb');
    const refused = await http.post('/payments', { tenantId, planId: lite.id });
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe('PLAN_REQUIRES_METERING');
  });
});

describe('GET /dashboard/overview', () => {
  test('summarises tenants, finance and network', async () => {
    const unlimited = await plan('unlimited');
    await http.post('/payments', { tenantId, planId: unlimited.id }).expect(201);
    const res = await http.get('/dashboard/overview');
    expect(res.status).toBe(200);
    expect(res.body.data.tenants).toEqual({ active: 1, withActivePlan: 1 });
    expect(res.body.data.finance.thisMonth).toMatchObject({ revenue: 10000, cost: 27000, profit: -17000 });
    expect(res.body.data.buildingUsage).toMatchObject({ capGb: 1000, resetDay: 1, usedBytes: 0 });
    expect(res.body.data.network.mode).toBe('simulated');
  });
});

describe('plans', () => {
  test('lists every category, and new plans get a kind and code from their category', async () => {
    const list = await http.get('/plans');
    const categories = [...new Set(list.body.data.map((p) => p.category))].sort();
    expect(categories).toEqual(['bundle', 'monthly_data', 'time', 'topup']);
    expect(list.body.data.filter((p) => p.category === 'bundle').map((p) => p.name)).toEqual([
      'Flexi 5GB',
      'Flexi 10GB',
      'Flexi 20GB',
    ]);

    const res = await http.post('/plans', {
      category: 'bundle',
      name: 'Flexi 50GB',
      priceNaira: 12000,
      dataCapMb: 50 * 1024,
      durationHours: 120 * 24,
    });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ code: 'flexi-50gb', kind: 'data', requiresMetering: true, maxDevices: 2 });

    const weekly = await http.post('/plans', { category: 'time', name: 'Weekly', priceNaira: 3000, durationHours: 168 });
    expect(weekly.body.data).toMatchObject({ kind: 'unlimited', dataCapMb: null, requiresMetering: false });

    const bad = await http.post('/plans', { category: 'bundle', name: 'No cap', priceNaira: 1, durationHours: 24 });
    expect(bad.status).toBe(422);
  });
});
