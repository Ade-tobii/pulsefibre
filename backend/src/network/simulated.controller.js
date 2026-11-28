import { randomInt } from 'node:crypto';

/**
 * A fake MikroTik that lives in memory, so the whole platform (usage tracking, data caps,
 * live sessions, history) can be developed and demoed before buying hardware.
 * It behaves like the real controller: data caps cut users off, counters reset on request.
 */
export function createSimulatedController({ random = randomInt, now = () => Date.now() } = {}) {
  /** @type {Map<string, {enabled: boolean, capBytes: number, down: number, up: number, maxDevices: number, downMbps: number, sessions: Map<string, any>}>} */
  const users = new Map();
  let lastTick = now();
  let sharingMode = 'watch';

  function fakeMac(username, i) {
    let h = 0;
    for (const c of `${username}${i}`) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const bytes = [0x02, (h >>> 24) & 255, (h >>> 16) & 255, (h >>> 8) & 255, h & 255, i & 255];
    return bytes.map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join(':');
  }

  function tick() {
    const t = now();
    const seconds = Math.max(0, (t - lastTick) / 1000);
    lastTick = t;
    for (const [username, u] of users) {
      if (!u.enabled) {
        u.sessions.clear();
        continue;
      }
      // Devices come and go.
      for (let i = 0; i < u.maxDevices; i += 1) {
        const mac = fakeMac(username, i);
        const online = u.sessions.has(mac);
        if (!online && random(100) < 35) {
          u.sessions.set(mac, { mac, ip: `10.5.50.${10 + random(200)}`, loginAt: new Date(t), down: 0, up: 0 });
        } else if (online && random(100) < 10) {
          u.sessions.delete(mac);
        }
      }
      // Each online device uses 2–60% of the plan speed on average.
      for (const s of u.sessions.values()) {
        const mbps = (u.downMbps * (2 + random(58))) / 100;
        const down = Math.round((mbps * 1_000_000 * seconds) / 8);
        const up = Math.round(down * 0.12);
        s.down += down;
        s.up += up;
        u.down += down;
        u.up += up;
      }
      if (u.capBytes > 0 && u.down + u.up >= u.capBytes) {
        u.enabled = false; // the real router does the same with limit-bytes-total
        u.sessions.clear();
      }
    }
  }

  return {
    mode: 'simulated',
    capabilities: { metering: true, liveSessions: true, autoEnforce: true },

    async health() {
      return { ok: true, message: `Simulated router: ${users.size} login(s), traffic is generated` };
    },

    async grantAccess({ tenant, subscription }) {
      const u = users.get(tenant.networkUsername) ?? { down: 0, up: 0, sessions: new Map() };
      Object.assign(u, {
        enabled: true,
        capBytes: Number(subscription.dataCapBytes ?? 0),
        unmetered: subscription.dataCapBytes == null,
        maxDevices: subscription.maxDevices ?? 1,
        downMbps: subscription.downMbps ?? 5,
      });
      users.set(tenant.networkUsername, u);
      return {};
    },

    async revokeAccess({ tenant }) {
      const u = users.get(tenant.networkUsername);
      if (u) {
        u.enabled = false;
        u.sessions.clear();
      }
      return {};
    },

    async applySharingPolicy(mode) {
      sharingMode = mode;
    },

    /** Now and then, pretend an unlimited user is running a phone hotspot (watch mode only shows it). */
    async listSharingSuspects() {
      const out = [];
      for (const u of users.values()) {
        if (!u.enabled || !u.unmetered || sharingMode === 'block') continue;
        const s = [...u.sessions.values()][0];
        if (s && random(100) < 3) out.push(s.ip);
      }
      return out;
    },

    async resetCounters(username) {
      const u = users.get(username);
      if (u) Object.assign(u, { down: 0, up: 0 });
    },

    async listActiveSessions() {
      tick();
      const out = [];
      for (const [username, u] of users) {
        for (const s of u.sessions.values()) {
          out.push({ username, macAddress: s.mac, ipAddress: s.ip, loginAt: s.loginAt, bytesDown: s.down, bytesUp: s.up });
        }
      }
      return out;
    },

    async readCounters() {
      tick();
      return [...users].map(([username, u]) => ({ username, bytesDown: u.down, bytesUp: u.up }));
    },

    /** test helper */
    _users: users,
  };
}
