import { describe, expect, test, vi } from 'vitest';
import { createMikrotikController, profileNameFor, rateLimitFor, sharingRules } from './mikrotik.controller.js';

function fakeClient(state = {}) {
  const db = {
    '/ip/hotspot/user': state.users ?? [],
    '/ip/hotspot/user/profile': state.profiles ?? [],
    '/ip/hotspot/active': state.active ?? [],
    '/ip/firewall/raw': state.raw ?? [],
    '/ip/firewall/address-list': state.lists ?? [],
  };
  return {
    calls: [],
    get: vi.fn(async (path, query) => {
      const rows = db[path] ?? [];
      if (!query) return rows;
      return rows.filter((r) => Object.entries(query).every(([k, v]) => r[k] === v));
    }),
    add: vi.fn(async () => ({ ret: '*99' })),
    set: vi.fn(async () => ({})),
    remove: vi.fn(async () => null),
    command: vi.fn(async () => []),
  };
}

const tenant = { id: 't1', networkUsername: 'flat-2-ada' };
const lite = { id: 's1', dataCapBytes: 10737418240, downMbps: 5, upMbps: 2, maxDevices: 2, endsAt: new Date('2026-12-31T10:00:00Z') };

describe('MikroTik controller', () => {
  test('rate-limit is upload/download from the client view', () => {
    expect(rateLimitFor({ downMbps: 10, upMbps: 3 })).toBe('3M/10M');
    // Time passes (no data cap) get their own "-u" profile, which feeds the sharing check.
    expect(profileNameFor({ downMbps: 10, upMbps: 3, maxDevices: 2, dataCapBytes: null })).toBe('pf-10m-3m-2d-u');
    expect(profileNameFor({ downMbps: 10, upMbps: 3, maxDevices: 5, dataCapBytes: 1 })).toBe('pf-10m-3m-5d');
  });

  test('grantAccess creates profile and user with data cap and expiry comment', async () => {
    const client = fakeClient();
    const ctrl = createMikrotikController({}, client);
    await ctrl.grantAccess({ tenant, password: 'pw', subscription: lite });

    expect(client.add).toHaveBeenCalledWith('/ip/hotspot/user/profile', {
      name: 'pf-5m-2m-2d',
      'rate-limit': '2M/5M',
      'shared-users': '2',
      'address-list': '', // data plans may share; not checked
    });
    expect(client.add).toHaveBeenCalledWith('/ip/hotspot/user', {
      name: 'flat-2-ada',
      password: 'pw',
      profile: 'pf-5m-2m-2d',
      'limit-bytes-total': '10737418240',
      comment: 'pf:tenant=t1;sub=s1;exp=2026-12-31T10:00:00.000Z',
      disabled: 'no',
    });
  });

  test('grantAccess updates an existing user instead of duplicating it', async () => {
    const client = fakeClient({
      users: [{ '.id': '*5', name: 'flat-2-ada' }],
      profiles: [{ '.id': '*2', name: 'pf-5m-2m-2d', 'rate-limit': '2M/5M', 'shared-users': '2', 'address-list': '' }],
    });
    await createMikrotikController({}, client).grantAccess({ tenant, password: 'pw', subscription: lite });
    expect(client.add).not.toHaveBeenCalled();
    expect(client.set).toHaveBeenCalledWith('/ip/hotspot/user/*5', expect.objectContaining({ disabled: 'no' }));
  });

  test('revokeAccess disables the user and kicks active sessions', async () => {
    const client = fakeClient({
      users: [{ '.id': '*5', name: 'flat-2-ada', disabled: 'false' }],
      active: [{ '.id': '*A1', user: 'flat-2-ada' }, { '.id': '*A2', user: 'someone-else' }],
    });
    await createMikrotikController({}, client).revokeAccess({ tenant });
    expect(client.set).toHaveBeenCalledWith('/ip/hotspot/user/*5', { disabled: 'yes' });
    expect(client.remove).toHaveBeenCalledTimes(1);
    expect(client.remove).toHaveBeenCalledWith('/ip/hotspot/active/*A1');
  });

  test('readCounters = stored user counters + open sessions, only for PulseFibre users', async () => {
    const client = fakeClient({
      users: [
        { name: 'flat-2-ada', comment: 'pf:tenant=t1', 'bytes-out': '1000', 'bytes-in': '100' },
        { name: 'admin-laptop', comment: 'not ours', 'bytes-out': '5', 'bytes-in': '5' },
      ],
      active: [{ user: 'flat-2-ada', 'bytes-out': '500', 'bytes-in': '50', uptime: '1h2m3s', 'mac-address': 'aa:bb:cc:dd:ee:ff' }],
    });
    const ctrl = createMikrotikController({}, client);
    expect(await ctrl.readCounters()).toEqual([{ username: 'flat-2-ada', bytesDown: 1500, bytesUp: 150 }]);
    const [session] = await ctrl.listActiveSessions();
    expect(session).toMatchObject({ username: 'flat-2-ada', macAddress: 'AA:BB:CC:DD:EE:FF', bytesDown: 500, bytesUp: 50 });
    expect(Date.now() - session.loginAt.getTime()).toBeGreaterThanOrEqual(3723 * 1000);
  });

  test('time passes put users in the unmetered list that the sharing rules watch', async () => {
    const client = fakeClient();
    const unlimited = { id: 's2', dataCapBytes: null, downMbps: 10, upMbps: 3, maxDevices: 2, endsAt: new Date() };
    await createMikrotikController({}, client).grantAccess({ tenant, password: 'pw', subscription: unlimited });
    expect(client.add).toHaveBeenCalledWith('/ip/hotspot/user/profile', expect.objectContaining({ 'address-list': 'pf-unmetered' }));
  });

  test('applySharingPolicy creates the TTL rules once, then only toggles the block rules', async () => {
    const client = fakeClient();
    const ctrl = createMikrotikController({}, client);
    await ctrl.applySharingPolicy('watch');
    expect(client.add).toHaveBeenCalledTimes(4);
    expect(client.add).toHaveBeenCalledWith(
      '/ip/firewall/raw',
      expect.objectContaining({ ttl: 'equal:63', action: 'drop', disabled: 'yes', 'src-address-list': 'pf-unmetered' }),
    );

    const existing = sharingRules(false).map((r, i) => ({ '.id': `*${i}`, comment: r.comment, disabled: r.disabled === 'yes' ? 'true' : 'false' }));
    const client2 = fakeClient({ raw: existing });
    await createMikrotikController({}, client2).applySharingPolicy('block');
    expect(client2.add).not.toHaveBeenCalled();
    expect(client2.set).toHaveBeenCalledTimes(2); // the two drop rules switch on
    expect(client2.set).toHaveBeenCalledWith('/ip/firewall/raw/*1', { disabled: 'no' });
  });

  test('listSharingSuspects reads the pf-sharing address list', async () => {
    const client = fakeClient({ lists: [{ list: 'pf-sharing', address: '10.5.50.20' }, { list: 'other', address: '1.1.1.1' }] });
    expect(await createMikrotikController({}, client).listSharingSuspects()).toEqual(['10.5.50.20']);
  });
});
