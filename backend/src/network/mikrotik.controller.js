import { parseRouterOsDuration, normalizeMac } from '../utils/format.js';
import { createMikrotikClient } from './mikrotik.client.js';

/**
 * MikroTik hotspot controller.
 *
 * Mapping:
 *   tenant        → /ip/hotspot/user   (name = tenant.networkUsername)
 *   plan limits   → /ip/hotspot/user/profile   (rate-limit + shared-users = max devices)
 *   data cap      → user "limit-bytes-total" (router cuts them off itself, even if PulseFibre is offline)
 *   expiry        → user comment "pf:...;exp=<ISO>"; PulseFibre disables at expiry, and the
 *                   RouterOS script in docs/MIKROTIK.md enforces it if the server is unreachable.
 *
 *   sharing       → time-pass profiles put logged-in IPs in address-list "pf-unmetered"; two raw-firewall
 *                   rules catch packets that arrive with TTL 63/127 (they passed through a phone hotspot):
 *                   one always lists the source ("pf-sharing"), the other drops them when policy = block.
 *                   Data plans aren't in that list: sharing them only uses up the tenant's own data.
 *
 * Direction: RouterOS counts from the router's side, so "bytes-out" = the tenant's download.
 */
export const COMMENT_PREFIX = 'pf:';
export const UNMETERED_LIST = 'pf-unmetered';
export const SHARING_LIST = 'pf-sharing';

const isUnmetered = (subscription) => subscription.dataCapBytes == null;

export function profileNameFor({ downMbps, upMbps, maxDevices, dataCapBytes }) {
  const suffix = dataCapBytes == null ? '-u' : '';
  return `pf-${downMbps ?? 0}m-${upMbps ?? 0}m-${maxDevices ?? 1}d${suffix}`;
}

/** The raw-firewall rules PulseFibre owns. TTL 64/128 is what phones/PCs send; one hop through a hotspot makes 63/127. */
export function sharingRules(block) {
  const base = { chain: 'prerouting', 'src-address-list': UNMETERED_LIST };
  return [63, 127].flatMap((ttl) => [
    {
      ...base,
      ttl: `equal:${ttl}`,
      action: 'add-src-to-address-list',
      'address-list': SHARING_LIST,
      'address-list-timeout': '1h',
      comment: `pf:sharing-watch-${ttl}`,
      disabled: 'no',
    },
    { ...base, ttl: `equal:${ttl}`, action: 'drop', comment: `pf:sharing-block-${ttl}`, disabled: block ? 'no' : 'yes' },
  ]);
}

export function rateLimitFor({ downMbps, upMbps }) {
  // RouterOS format is "rx/tx" from the client's view = upload/download.
  if (!downMbps && !upMbps) return '';
  return `${upMbps ?? downMbps}M/${downMbps ?? upMbps}M`;
}

export function createMikrotikController(options, client = createMikrotikClient(options)) {
  async function findUser(username) {
    const rows = await client.get('/ip/hotspot/user', { name: username });
    return rows?.[0] ?? null;
  }

  async function ensureProfile(subscription) {
    const name = profileNameFor(subscription);
    const wanted = {
      'rate-limit': rateLimitFor(subscription),
      'shared-users': String(subscription.maxDevices ?? 1),
      'address-list': isUnmetered(subscription) ? UNMETERED_LIST : '',
    };
    const [existing] = (await client.get('/ip/hotspot/user/profile', { name })) ?? [];
    if (!existing) await client.add('/ip/hotspot/user/profile', { name, ...wanted });
    else if (Object.entries(wanted).some(([k, v]) => (existing[k] ?? '') !== v)) {
      await client.set(`/ip/hotspot/user/profile/${existing['.id']}`, wanted);
    }
    return name;
  }

  async function kick(username) {
    const active = (await client.get('/ip/hotspot/active', { user: username })) ?? [];
    for (const row of active) await client.remove(`/ip/hotspot/active/${row['.id']}`);
  }

  return {
    mode: 'mikrotik',
    capabilities: { metering: true, liveSessions: true, autoEnforce: true },

    async health() {
      try {
        const r = await client.get('/system/resource');
        return {
          ok: true,
          message: `MikroTik ${r['board-name'] ?? ''} online (RouterOS ${r.version}, up ${r.uptime})`,
          details: { version: r.version, uptime: r.uptime, cpuLoad: Number(r['cpu-load']), board: r['board-name'] },
        };
      } catch (err) {
        return { ok: false, message: err.message };
      }
    },

    async grantAccess({ tenant, password, subscription }) {
      const profile = await ensureProfile(subscription);
      const body = {
        password,
        profile,
        'limit-bytes-total': String(subscription.dataCapBytes ?? 0), // 0 = no limit
        comment: `${COMMENT_PREFIX}tenant=${tenant.id};sub=${subscription.id};exp=${new Date(subscription.endsAt).toISOString()}`,
        disabled: 'no',
      };
      const existing = await findUser(tenant.networkUsername);
      if (existing) await client.set(`/ip/hotspot/user/${existing['.id']}`, body);
      else await client.add('/ip/hotspot/user', { name: tenant.networkUsername, ...body });
      return {};
    },

    async revokeAccess({ tenant }) {
      const existing = await findUser(tenant.networkUsername);
      if (existing && existing.disabled !== 'true') {
        await client.set(`/ip/hotspot/user/${existing['.id']}`, { disabled: 'yes' });
      }
      await kick(tenant.networkUsername);
      return {};
    },

    /** Idempotent: create our raw rules if missing and set the block rules on/off. */
    async applySharingPolicy(mode) {
      const existing = (await client.get('/ip/firewall/raw')) ?? [];
      for (const rule of sharingRules(mode === 'block')) {
        const found = existing.find((r) => r.comment === rule.comment);
        if (!found) await client.add('/ip/firewall/raw', rule);
        else if (found.disabled !== (rule.disabled === 'yes' ? 'true' : 'false')) {
          await client.set(`/ip/firewall/raw/${found['.id']}`, { disabled: rule.disabled });
        }
      }
    },

    /** IPs the router saw forwarding hotspot traffic in the last hour. */
    async listSharingSuspects() {
      const rows = (await client.get('/ip/firewall/address-list', { list: SHARING_LIST })) ?? [];
      return rows.map((r) => r.address);
    },

    async resetCounters(username) {
      const existing = await findUser(username);
      if (existing) await client.command('/ip/hotspot/user/reset-counters', { '.id': existing['.id'] });
    },

    async listActiveSessions() {
      const now = Date.now();
      const rows = (await client.get('/ip/hotspot/active')) ?? [];
      return rows.map((r) => ({
        username: r.user,
        macAddress: normalizeMac(r['mac-address']),
        ipAddress: r.address ?? null,
        loginAt: new Date(now - parseRouterOsDuration(r.uptime) * 1000),
        bytesDown: Number(r['bytes-out'] ?? 0),
        bytesUp: Number(r['bytes-in'] ?? 0),
      }));
    },

    /**
     * RouterOS adds a session's bytes to the user's counters when the session closes, so the
     * running total for a login = stored user counters + bytes of its currently open sessions.
     */
    async readCounters() {
      const [users, active] = await Promise.all([
        client.get('/ip/hotspot/user'),
        client.get('/ip/hotspot/active'),
      ]);
      const live = new Map();
      for (const s of active ?? []) {
        const cur = live.get(s.user) ?? { down: 0, up: 0 };
        cur.down += Number(s['bytes-out'] ?? 0);
        cur.up += Number(s['bytes-in'] ?? 0);
        live.set(s.user, cur);
      }
      return (users ?? [])
        .filter((u) => u.comment?.startsWith(COMMENT_PREFIX))
        .map((u) => ({
          username: u.name,
          bytesDown: Number(u['bytes-out'] ?? 0) + (live.get(u.name)?.down ?? 0),
          bytesUp: Number(u['bytes-in'] ?? 0) + (live.get(u.name)?.up ?? 0),
        }));
    },
  };
}
