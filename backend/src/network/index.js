/**
 * Network controller = the only code that talks to (or about) the router.
 * Every mode implements the same contract, so switching from the MTN router to a MikroTik
 * is a config change (NETWORK_MODE), not a rewrite.
 *
 * @typedef {{ metering: boolean, liveSessions: boolean, autoEnforce: boolean }} Capabilities
 * @typedef {{ action: 'allow'|'block', title: string, instructions: string, macAddresses: string[] }} ManualTask
 * @typedef {{ username: string, macAddress: string|null, ipAddress: string|null, loginAt: Date, bytesDown: number, bytesUp: number }} ActiveSession
 * @typedef {{ username: string, bytesDown: number, bytesUp: number }} Counter
 *
 * @typedef {object} NetworkController
 * @property {'manual'|'mikrotik'|'simulated'} mode
 * @property {Capabilities} capabilities
 * @property {() => Promise<{ ok: boolean, message: string, details?: object }>} health
 * @property {(input: { tenant: object, password: string, subscription: object, devices: object[] }) => Promise<{ tasks?: ManualTask[] }>} grantAccess
 *           Idempotent: make the tenant's login exist, be enabled, and carry the subscription's limits.
 * @property {(input: { tenant: object, devices: object[], reason: string }) => Promise<{ tasks?: ManualTask[] }>} revokeAccess
 *           Idempotent: disable the login and disconnect active sessions.
 * @property {(username: string) => Promise<void>} resetCounters  zero the router's data counter for a login
 * @property {() => Promise<ActiveSession[]>} listActiveSessions
 * @property {() => Promise<Counter[]>} readCounters  cumulative bytes per login since the last reset
 * @property {(mode: 'watch'|'block') => Promise<void>} applySharingPolicy  hotspot-sharing rule for time passes
 * @property {() => Promise<string[]>} listSharingSuspects  IPs recently seen sharing via a phone hotspot
 */
import { config } from '../config/index.js';
import { createManualController } from './manual.controller.js';
import { createMikrotikController } from './mikrotik.controller.js';
import { createSimulatedController } from './simulated.controller.js';

let controller;

export function getNetworkController() {
  if (!controller) {
    const factories = {
      manual: createManualController,
      mikrotik: () => createMikrotikController(config.network.mikrotik),
      simulated: createSimulatedController,
    };
    controller = factories[config.network.mode]();
  }
  return controller;
}

/** Tests swap in a specific controller. */
export function setNetworkController(next) {
  controller = next;
}
