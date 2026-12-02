// -----------------------------------------------------------------------------
// Meter identity: the meter id and the logical register numbers.
//
// Both are named by the portal page the user would open (see
// fetchMeterIdentity in src/sil.js), so the user does not have to dig them out
// of the browser developer tools. A value the user configured always wins:
//   - meter_id builds the external ids, which are forever (a new value would
//     create a new, empty device);
//   - register_numbers may deliberately differ (a warning is logged then).
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { parseRegisters } from './config.js';
import { hasCredentials, silSession } from './auth.js';

const logger = createLogger({ name: 'identity' });

/**
 * Fill an empty meter_id / register_numbers from the portal.
 * Never throws: without the portal, the config is returned as is.
 * @param {object} config normalized config
 * @param {object} [session] the SiL session (injected by the tests)
 * @returns {Promise<object>} the config, completed when possible
 */
export async function completeMeterIdentity(config, session = silSession) {
  if (!hasCredentials(config) && !config.cookie) {
    return config;
  }
  let identity;
  try {
    identity = await session.fetchMeterIdentity(config);
  } catch (err) {
    if (!config.meter_id || !config.register_numbers) {
      logger.warn(`Could not read the meter id / registers from the portal: ${err.message}`);
    }
    return config;
  }
  if (identity.meters > 1) {
    logger.warn(
      `The portal lists ${identity.meters} meters; using the first one (${identity.deviceId})`,
    );
  }
  const configured = parseRegisters(config.register_numbers);
  if (configured.length > 0 && identity.registers.length > 0) {
    const missing = identity.registers.filter((r) => !configured.includes(r));
    const unknown = configured.filter((r) => !identity.registers.includes(r));
    if (missing.length > 0 || unknown.length > 0) {
      logger.warn(
        `Configured registers differ from the portal's (${identity.registers.join(',')}):` +
          ` missing ${missing.join(',') || '-'}, unknown ${unknown.join(',') || '-'}.` +
          ' Empty the field to use the portal list.',
      );
    }
  }
  const completed = {
    ...config,
    meter_id: config.meter_id || identity.deviceId || '',
    register_numbers: config.register_numbers || identity.registers.join(','),
  };
  if (
    completed.meter_id !== config.meter_id ||
    completed.register_numbers !== config.register_numbers
  ) {
    logger.info(
      `From the portal: meter ${completed.meter_id || 'n/a'}, registers ${completed.register_numbers || 'n/a'}`,
    );
  }
  return completed;
}

/**
 * Make sure the config carries logical register numbers, reading them from the
 * portal when the field is empty (and when the startup / config-update lookup
 * failed or has not finished yet). Unlike completeMeterIdentity, a failure is
 * thrown, so the caller can report why. The meter id is left as is: it builds
 * the external ids of the device already published.
 * @param {object} config normalized config
 * @param {object} [session] the SiL session (injected by the tests)
 * @returns {Promise<object>} the config, with register_numbers filled
 * @throws {Error} when the portal cannot be read or lists no register
 */
export async function requireRegisters(config, session = silSession) {
  if (parseRegisters(config.register_numbers).length > 0) {
    return config;
  }
  const identity = await session.fetchMeterIdentity(config);
  if (identity.registers.length === 0) {
    throw new Error(
      'The portal page lists no logical register number; fill them in the configuration',
    );
  }
  logger.info(`Registers from the portal: ${identity.registers.join(',')}`);
  return { ...config, register_numbers: identity.registers.join(',') };
}
