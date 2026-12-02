// -----------------------------------------------------------------------------
// Device registry.
//
// One device type here (the SiL meter), but the template's registry shape is
// kept so adding another (e.g. a water or gas meter) later is a one-line
// change. Each blueprint exposes: key, deviceExternalId(gladys, config),
// buildDevice(gladys, config), onPoll(gladys, config) and optional actions.
// -----------------------------------------------------------------------------

import { DEVICE_POLL_FREQUENCIES } from '@gladysassistant/integration-sdk';
import { meter } from './meter.js';

export const DEVICE_BLUEPRINTS = [meter];

/**
 * Discovery payload for Gladys (all devices). Without a meter id (not
 * configured, not read from the portal yet), nothing is proposed: its external
 * id would be incomplete, and external ids are forever.
 */
export function buildDiscoveredDevices(gladys, config) {
  if (!config.meter_id) {
    return [];
  }
  return DEVICE_BLUEPRINTS.map((bp) => bp.buildDevice(gladys, config));
}

/** Find the blueprint that owns a device, from its external_id. */
export function findBlueprintByDevice(gladys, device, config) {
  return DEVICE_BLUEPRINTS.find((bp) => bp.deviceExternalId(gladys, config) === device.external_id);
}

// Gladys' poll ticks drift by a few milliseconds: a read due within the next
// half-minute runs now, so a 3600 s interval does not slip to 3660 s.
const POLL_TOLERANCE_MS = DEVICE_POLL_FREQUENCIES.EVERY_MINUTES / 2;

/**
 * Create the `onPoll` dispatcher: route the poll to the owner blueprint, at
 * the refresh interval the user chose (`poll_frequency`, in seconds). Gladys
 * polls at most once a minute; the slower interval is applied by skipping the
 * polls in between. Resolves true when read, false when skipped.
 */
export function createPoller() {
  const lastReads = new Map();
  return async function pollDevice(gladys, device, config) {
    const blueprint = findBlueprintByDevice(gladys, device, config);
    if (!blueprint || typeof blueprint.onPoll !== 'function') {
      return false;
    }
    const now = Date.now();
    const lastRead = lastReads.get(device.external_id);
    if (
      lastRead !== undefined &&
      now - lastRead < config.poll_frequency * 1000 - POLL_TOLERANCE_MS
    ) {
      return false;
    }
    await blueprint.onPoll(gladys, config);
    lastReads.set(device.external_id, now);
    return true;
  };
}
