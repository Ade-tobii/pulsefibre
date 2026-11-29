import request from 'supertest';
import { describe, test } from 'vitest';
import { config } from '../../config/index.js';
import { api, app, loginToken } from '../../../tests/helpers.js';

describe('admin auth', () => {
  test('changing password invalidates previously issued admin tokens', async () => {
    const oldToken = await loginToken();
    const newPassword = 'EvenStrongerPassword-2026!';

    await api(oldToken)
      .post('/auth/change-password')
      .send({ currentPassword: config.admin.password, newPassword })
      .expect(204);

    // Old token must now be rejected immediately.
    await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${oldToken}`).expect(401);

    // Signing in with the new password succeeds.
    const fresh = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: config.admin.email, password: newPassword })
      .expect(200);
    await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${fresh.body.data.token}`).expect(200);
  });
});
