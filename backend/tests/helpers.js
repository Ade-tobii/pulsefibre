import request from 'supertest';
import { createApp } from '../src/app.js';
import { Plan, Tenant } from '../src/db/models.js';
import { encrypt } from '../src/utils/crypto.js';

export const app = createApp();

export async function loginToken() {
  const res = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'admin@test.local', password: 'test-password-123' });
  if (res.status !== 200) throw new Error(`login failed: ${JSON.stringify(res.body)}`);
  return res.body.data.token;
}

export function api(token) {
  const withAuth = (r) => r.set('Authorization', `Bearer ${token}`);
  return {
    get: (url) => withAuth(request(app).get(`/api/v1${url}`)),
    post: (url, body) => withAuth(request(app).post(`/api/v1${url}`)).send(body ?? {}),
    patch: (url, body) => withAuth(request(app).patch(`/api/v1${url}`)).send(body ?? {}),
    delete: (url) => withAuth(request(app).delete(`/api/v1${url}`)),
  };
}

let n = 0;
export async function makeTenant(overrides = {}) {
  n += 1;
  return Tenant.create({
    fullName: `Tenant ${n}`,
    flatLabel: `Flat ${n}`,
    phone: '08031234567',
    networkUsername: `flat-${n}-tenant-${Date.now() % 100000}`,
    networkPasswordEnc: encrypt('pass1234'),
    ...overrides,
  });
}

export const plan = (code) => Plan.findOne({ where: { code } });
