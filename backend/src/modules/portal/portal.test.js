import { existsSync, readFileSync } from 'node:fs';
import request from 'supertest';
import { beforeEach, describe, expect, test } from 'vitest';
import { api, app, loginToken, plan } from '../../../tests/helpers.js';
import { TERMS_VERSION } from './portal.service.js';

let admin;
let tenantId;
let password;

beforeEach(async () => {
  admin = api(await loginToken());
  const t = await admin.post('/tenants', { fullName: 'Ada Obi', flatLabel: 'Flat 2', phone: '08031234567' });
  tenantId = t.body.data.id;
  password = (await admin.get(`/tenants/${tenantId}/credentials`)).body.data.password;
  await admin.patch('/finance/business', { ownerWhatsapp: '08099999999', paymentInstructions: 'Pay to GTB 0123' }).expect(200);
});

const portalLogin = (username, pw) => request(app).post('/api/v1/portal/login').send({ username, password: pw });

describe('tenant portal', () => {
  test('tenant signs in with their Wi-Fi login and sees their own plan', async () => {
    await admin.post('/payments', { tenantId, planId: (await plan('plus-25gb')).id }).expect(201);
    const login = await portalLogin('FLAT-2-ADA', password); // username is case-insensitive
    expect(login.status).toBe(200);

    const me = await request(app).get('/api/v1/portal/me').set('Authorization', `Bearer ${login.body.data.token}`);
    expect(me.status).toBe(200);
    expect(me.body.data.tenant).toEqual({ fullName: 'Ada Obi', flatLabel: 'Flat 2', username: 'flat-2-ada', status: 'active' });
    expect(me.body.data.current).toMatchObject({ planName: 'Plus', status: 'active', bytesUsed: 0 });
    expect(me.body.data.business.paymentInstructions).toBe('Pay to GTB 0123');
    const flexi = me.body.data.plans.find((p) => p.name === 'Flexi 10GB');
    expect(flexi.buyWhatsappLink).toMatch(/^https:\/\/wa\.me\/2348099999999\?text=.*Flexi%2010GB/);
    expect(JSON.stringify(me.body)).not.toMatch(/networkPasswordEnc|phone/);
  });

  test('wrong password is rejected', async () => {
    const res = await portalLogin('flat-2-ada', 'wrong');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  test('a tenant token cannot open admin routes', async () => {
    const { token } = (await portalLogin('flat-2-ada', password)).body.data;
    const res = await request(app).get('/api/v1/tenants').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401);
  });

  test('admin password reset signs the tenant out of the portal', async () => {
    const { token } = (await portalLogin('flat-2-ada', password)).body.data;
    await admin.post(`/tenants/${tenantId}/credentials/reset`).expect(200);
    const res = await request(app).get('/api/v1/portal/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401);
  });

  test('public plan list works without login and exposes no bank details', async () => {
    const res = await request(app).get('/api/v1/portal/plans');
    expect(res.status).toBe(200);
    expect(res.body.data.business.joinWhatsappLink).toContain('wa.me/2348099999999');
    expect(res.body.data.plans.map((p) => p.name)).toContain('Unlimited');
    expect(JSON.stringify(res.body)).not.toContain('GTB');
  });

  test('terms must be accepted once per version, and acceptance is recorded', async () => {
    const { token } = (await portalLogin('flat-2-ada', password)).body.data;
    const auth = (r) => r.set('Authorization', `Bearer ${token}`);
    let me = await auth(request(app).get('/api/v1/portal/me'));
    expect(me.body.data.terms).toMatchObject({ mustAccept: true, acceptedAt: null });

    const stale = await auth(request(app).post('/api/v1/portal/terms/accept')).send({ version: 'old' });
    expect(stale.status).toBe(409);

    const version = me.body.data.terms.version;
    await auth(request(app).post('/api/v1/portal/terms/accept')).send({ version }).expect(200);
    me = await auth(request(app).get('/api/v1/portal/me'));
    expect(me.body.data.terms.mustAccept).toBe(false);
    const detail = await admin.get(`/tenants/${tenantId}`);
    expect(detail.body.data).toMatchObject({ termsVersion: version });
    expect(detail.body.data.termsAcceptedAt).toBeTruthy();
  });

  test('structured bank details appear in tenant portal and stay hidden on public plans', async () => {
    await admin
      .patch('/finance/business')
      .send({ bankName: 'OPay', accountNumber: '8031234567', accountName: 'PulseFibre Admin' })
      .expect(200);

    const { token } = (await portalLogin('flat-2-ada', password)).body.data;
    const me = await request(app).get('/api/v1/portal/me').set('Authorization', `Bearer ${token}`).expect(200);
    expect(me.body.data.business.bankDetails).toEqual({
      bankName: 'OPay',
      accountNumber: '8031234567',
      accountName: 'PulseFibre Admin',
    });

    const pub = await request(app).get('/api/v1/portal/plans').expect(200);
    const serialized = JSON.stringify(pub.body);
    expect(serialized).not.toContain('8031234567');
    expect(serialized).not.toContain('OPay');
    expect(serialized).not.toContain('bankDetails');
  });

  // The terms text lives in the frontend; the router login page and this API must agree on its version.
  test.runIf(existsSync('../frontend/src/features/portal/terms.json'))('terms version is the same everywhere', () => {
    const json = JSON.parse(readFileSync('../frontend/src/features/portal/terms.json', 'utf8'));
    const login = readFileSync('../hotspot/login.html', 'utf8');
    expect(json.version).toBe(TERMS_VERSION);
    expect(login).toContain(`var TERMS_VERSION = '${TERMS_VERSION}'`);
    expect(readFileSync('../hotspot/terms.html', 'utf8')).toContain(`Version ${TERMS_VERSION}`);
  });
});
