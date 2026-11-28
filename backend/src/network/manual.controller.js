/**
 * Manual mode: there is no router we can control, only the MTN router's web page.
 * Instead of acting, this controller returns step-by-step tasks that the app shows
 * as a checklist. Access is controlled with the MTN router's MAC filter (allow-list).
 */
const ROUTER_PAGE = 'the MTN router admin page (usually http://192.168.0.1, login is on the sticker under the router)';

function macList(devices) {
  return devices.map((d) => d.macAddress).sort();
}

function describeDevices(devices) {
  return devices.map((d) => `  • ${d.macAddress}${d.label ? `  (${d.label})` : ''}`).join('\n');
}

export function createManualController() {
  return {
    mode: 'manual',
    capabilities: { metering: false, liveSessions: false, autoEnforce: false },

    async health() {
      return { ok: true, message: 'Manual mode: access changes are made by hand on the MTN router.' };
    },

    async grantAccess({ tenant, subscription, devices }) {
      const macs = macList(devices);
      if (macs.length === 0) {
        return {
          tasks: [
            {
              action: 'allow',
              title: `Add ${tenant.fullName}'s devices (${tenant.flatLabel})`,
              instructions: [
                `${tenant.fullName} has an active ${subscription.planName} plan but no devices are registered.`,
                'Ask them for the Wi-Fi (MAC) address of each phone/laptop:',
                '  • Android: Settings → Wi-Fi → tap the PulseFibre network → (Advanced) → MAC address',
                '  • iPhone: Settings → Wi-Fi → tap (i) next to PulseFibre → Wi-Fi Address',
                '  • Keep "Private/Randomised address" on "Fixed" or "Use device MAC" for this network.',
                "Add them on the tenant's page in PulseFibre; you'll then get an 'allow' task.",
              ].join('\n'),
              macAddresses: [],
            },
          ],
        };
      }
      const limit = subscription.maxDevices ?? macs.length;
      return {
        tasks: [
          {
            action: 'allow',
            title: `Allow ${tenant.fullName} (${tenant.flatLabel}) — ${subscription.planName}`,
            instructions: [
              `1. Open ${ROUTER_PAGE}.`,
              '2. Go to Wi-Fi / WLAN settings → MAC Filter. Make sure the mode is "Allow list" (whitelist).',
              '3. Add these addresses:',
              describeDevices(devices),
              macs.length > limit
                ? `⚠ Plan allows ${limit} device(s) but ${macs.length} are registered. Only add ${limit}.`
                : null,
              '4. Save / Apply.',
            ]
              .filter(Boolean)
              .join('\n'),
            macAddresses: macs,
          },
        ],
      };
    },

    async revokeAccess({ tenant, devices, reason }) {
      const macs = macList(devices);
      if (macs.length === 0) return { tasks: [] };
      return {
        tasks: [
          {
            action: 'block',
            title: `Remove ${tenant.fullName} (${tenant.flatLabel}) — ${reason}`,
            instructions: [
              `1. Open ${ROUTER_PAGE}.`,
              '2. Go to Wi-Fi / WLAN settings → MAC Filter (Allow list).',
              '3. Delete these addresses:',
              describeDevices(devices),
              '4. Save / Apply. Their devices disconnect within a minute.',
            ].join('\n'),
            macAddresses: macs,
          },
        ],
      };
    },

    async resetCounters() {},
    // The MTN router can't see hotspot sharing; these are no-ops in manual mode.
    async applySharingPolicy() {},
    async listSharingSuspects() {
      return [];
    },
    async listActiveSessions() {
      return [];
    },
    async readCounters() {
      return [];
    },
  };
}
