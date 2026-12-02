// -----------------------------------------------------------------------------
// Device type: SiL LAUSANNE ELECTRICITY METER
//
// One device, read-only, fed from the SiL portal (see src/sil.js). It exposes:
//   - grid-sensor / input-index   cumulative grid consumption (HP + HC), kWh
//   - grid-sensor / output-index  cumulative feed-in / refoulement, kWh
//   - energy-sensor / index  x2   cumulative HP and HC indexes, kWh (detail)
//   - currency / decimal          cumulative cost in CHF ("argent depense")
//
// The native Gladys energy dashboard should take the grid INPUT-INDEX as the
// single consumption source and the OUTPUT-INDEX as production; the HP/HC
// indexes are there for per-tariff charts and to make the computed cost
// auditable. Do NOT also add HP + HC as consumption sources, or the total is
// counted twice.
// -----------------------------------------------------------------------------

import {
  createLogger,
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
  DEVICE_POLL_FREQUENCIES,
} from '@gladysassistant/integration-sdk';
import { SilAuthError, SilCredentialsError } from '../sil.js';
import { hasCredentials, silSession } from '../auth.js';
import { accumulate, addDays, firstAvailableDay, zeroTotals } from '../energy.js';
import { loadState, saveState, emptyState } from '../state.js';

const DEVICE_TYPE = 'meter';
const logger = createLogger({ name: DEVICE_TYPE });

// Default backfill horizon when the user leaves "history start" empty: the
// portal keeps a limited history, 13 months covers a full year of billing.
const DEFAULT_BACKFILL_DAYS = 400;

// 5 feature states per day; 100 states/request -> 20 days per publishStates.
const MAX_STATES_PER_REQUEST = 100;

export const FEATURE = {
  INPUT_INDEX: 'input-index',
  OUTPUT_INDEX: 'output-index',
  INDEX_HP: 'index-hp',
  INDEX_HC: 'index-hc',
  COST: 'cost',
};

/** Today / yesterday in UTC as YYYY-MM-DD (portal data is consolidated at D+1). */
export function todayUtc() {
  return new Date().toISOString().slice(0, 10);
}

/** Prices object the accumulator expects, from the normalized config. */
function pricesFromConfig(config) {
  return { hp: config.price_hp, hc: config.price_hc, injection: config.price_injection };
}

/**
 * Turn accumulated records into publishStates batches (<= 100 states each).
 * @param {object} ids gladys.externalIds(...) result
 * @param {Array} records accumulate() output
 * @returns {Array<Array>} batches of state objects
 */
export function recordsToBatches(ids, records) {
  const states = [];
  for (const record of records) {
    states.push(
      {
        device_feature_external_id: ids.feature(FEATURE.INPUT_INDEX),
        state: record.idxImport,
        created_at: record.created_at,
      },
      {
        device_feature_external_id: ids.feature(FEATURE.OUTPUT_INDEX),
        state: record.idxOutput,
        created_at: record.created_at,
      },
      {
        device_feature_external_id: ids.feature(FEATURE.INDEX_HP),
        state: record.idxHp,
        created_at: record.created_at,
      },
      {
        device_feature_external_id: ids.feature(FEATURE.INDEX_HC),
        state: record.idxHc,
        created_at: record.created_at,
      },
      {
        device_feature_external_id: ids.feature(FEATURE.COST),
        state: record.cost,
        created_at: record.created_at,
      },
    );
  }
  const batches = [];
  for (let start = 0; start < states.length; start += MAX_STATES_PER_REQUEST) {
    batches.push(states.slice(start, start + MAX_STATES_PER_REQUEST));
  }
  return batches;
}

/**
 * Core sync routine, shared by polling and the manual backfill.
 *
 * @param {object} gladys SDK instance
 * @param {object} config normalized config
 * @param {{ fullBackfill?: boolean }} [options]
 * @returns {Promise<{ daysImported: number, firstDay?: string, lastDay: string|null,
 *   totals: object, portalDays: number }>} portalDays: days the portal returned
 */
export async function syncMeter(gladys, config, { fullBackfill = false } = {}) {
  const ids = gladys.externalIds(DEVICE_TYPE, config.meter_id);

  // Where do we resume from, and with which running totals?
  const state = fullBackfill ? emptyState() : await loadState();
  const fromScratch = fullBackfill || !state.lastDay;
  const defaultStart = addDays(todayUtc(), -DEFAULT_BACKFILL_DAYS);
  const requestFrom = fromScratch
    ? config.history_start || defaultStart
    : addDays(state.lastDay, 1);
  const endDay = addDays(todayUtc(), -1); // yesterday: today is not available yet
  const unchanged = { daysImported: 0, lastDay: state.lastDay, totals: state.totals };

  if (requestFrom > endDay) {
    logger.debug(`Already up to date (last day ${state.lastDay})`);
    return { ...unchanged, portalDays: 0 };
  }

  const dailyMap = await silSession.fetchDaily(config, requestFrom, endDay);
  // From scratch, start at the portal's first day: the days before it are
  // simply not in its history. When resuming, the next day must be there (the
  // gap rule of accumulate), or a not-yet-available day would be skipped.
  const fromDay = fromScratch ? firstAvailableDay(dailyMap, requestFrom) : requestFrom;
  if (fromDay === null) {
    logger.info(`The portal returned no data between ${requestFrom} and ${endDay}`);
    return { ...unchanged, portalDays: 0 };
  }
  const startTotals = fromScratch ? zeroTotals() : state.totals;
  const { records, lastDay, totals } = accumulate(
    dailyMap,
    fromDay,
    startTotals,
    pricesFromConfig(config),
  );

  if (records.length === 0) {
    logger.debug(`No new day available between ${requestFrom} and ${endDay}`);
    return { ...unchanged, portalDays: dailyMap.size };
  }
  if (fromScratch && fromDay > requestFrom) {
    logger.info(`Portal history starts on ${fromDay} (requested ${requestFrom})`);
  }

  for (const batch of recordsToBatches(ids, records)) {
    await gladys.publishStates(batch);
  }
  await saveState({ lastDay, totals }, undefined);

  logger.info(`Imported ${records.length} day(s), ${fromDay} to ${lastDay}`);
  return {
    daysImported: records.length,
    firstDay: fromDay,
    lastDay,
    totals,
    portalDays: dailyMap.size,
  };
}

/** User-facing hint for a login / session error, depending on the auth mode. */
export function authErrorMessage(err, config) {
  if (err instanceof SilCredentialsError) {
    return {
      en: `Login failed: ${err.message}. Check the email and password.`,
      fr: `Connexion refusee : ${err.message}. Verifiez l'email et le mot de passe.`,
    };
  }
  if (hasCredentials(config)) {
    return {
      en: `Session invalid even after logging in again: ${err.message}.`,
      fr: `Session invalide meme apres reconnexion : ${err.message}.`,
    };
  }
  return {
    en: `Session invalid: ${err.message}. Paste a fresh cookie, or enter your email and password.`,
    fr: `Session invalide : ${err.message}. Collez un cookie frais, ou renseignez votre email et mot de passe.`,
  };
}

const kwhFeature = (ids, key, name, category, type) => ({
  name,
  external_id: ids.feature(key),
  category,
  type,
  unit: DEVICE_FEATURE_UNITS.KILOWATT_HOUR,
  min: 0,
  max: 100_000_000, // a lifetime meter index never approaches this
  read_only: true,
  has_feedback: false,
  keep_history: true,
});

export const meter = {
  key: DEVICE_TYPE,

  deviceExternalId(gladys, config) {
    return gladys.externalIds(DEVICE_TYPE, config.meter_id).device;
  },

  buildDevice(gladys, config) {
    const ids = gladys.externalIds(DEVICE_TYPE, config.meter_id);
    return {
      name: 'Compteur SiL Lausanne',
      external_id: ids.device,
      should_poll: true,
      poll_frequency: DEVICE_POLL_FREQUENCIES.EVERY_MINUTES,
      features: [
        kwhFeature(
          ids,
          FEATURE.INPUT_INDEX,
          'Consommation reseau (index)',
          DEVICE_FEATURE_CATEGORIES.GRID_SENSOR,
          DEVICE_FEATURE_TYPES.GRID_SENSOR.INPUT_INDEX,
        ),
        kwhFeature(
          ids,
          FEATURE.OUTPUT_INDEX,
          'Injection reseau (index)',
          DEVICE_FEATURE_CATEGORIES.GRID_SENSOR,
          DEVICE_FEATURE_TYPES.GRID_SENSOR.OUTPUT_INDEX,
        ),
        kwhFeature(
          ids,
          FEATURE.INDEX_HP,
          'Index heures pleines (HP)',
          DEVICE_FEATURE_CATEGORIES.ENERGY_SENSOR,
          DEVICE_FEATURE_TYPES.ENERGY_SENSOR.INDEX,
        ),
        kwhFeature(
          ids,
          FEATURE.INDEX_HC,
          'Index heures creuses (HC)',
          DEVICE_FEATURE_CATEGORIES.ENERGY_SENSOR,
          DEVICE_FEATURE_TYPES.ENERGY_SENSOR.INDEX,
        ),
        {
          name: 'Cout cumule',
          external_id: ids.feature(FEATURE.COST),
          category: DEVICE_FEATURE_CATEGORIES.CURRENCY,
          type: DEVICE_FEATURE_TYPES.CURRENCY.DECIMAL,
          min: 0,
          max: 100_000_000,
          read_only: true,
          has_feedback: false,
          keep_history: true,
        },
      ],
    };
  },

  async onPoll(gladys, config) {
    await syncMeter(gladys, config);
  },

  // Manifest action handlers (buttons in the Configuration screen).
  actions: {
    async test_connection(gladys, { config }) {
      const endDay = addDays(todayUtc(), -1);
      const fromDay = addDays(endDay, -2);
      try {
        // force: the user asked explicitly, retry even rejected credentials.
        const dailyMap = await silSession.fetchDaily(config, fromDay, endDay, { force: true });
        const days = [...dailyMap.keys()].sort();
        const last = days[days.length - 1];
        if (!last) {
          return {
            en: 'Connection OK, but no daily data in the last 3 days yet.',
            fr: 'Connexion OK, mais aucune donnee journaliere sur les 3 derniers jours pour le moment.',
          };
        }
        const d = dailyMap.get(last);
        return {
          en: `Connection OK. ${last}: ${d.hp.toFixed(2)} kWh HP, ${d.hc.toFixed(2)} kWh HC, ${d.prod.toFixed(2)} kWh fed in.`,
          fr: `Connexion OK. ${last} : ${d.hp.toFixed(2)} kWh HP, ${d.hc.toFixed(2)} kWh HC, ${d.prod.toFixed(2)} kWh injectes.`,
        };
      } catch (err) {
        if (err instanceof SilAuthError) {
          return authErrorMessage(err, config);
        }
        return {
          en: `Connection failed: ${err.message}`,
          fr: `Echec de connexion : ${err.message}`,
        };
      }
    },

    async import_history(gladys, { config }) {
      try {
        const { daysImported, firstDay, lastDay, portalDays } = await syncMeter(gladys, config, {
          fullBackfill: true,
        });
        if (portalDays === 0) {
          return {
            en: 'The portal returned no data for this period. Check the meter id, the register numbers and, with several contracts, the contract reference.',
            fr: "Le portail n'a renvoye aucune donnee pour cette periode. Verifiez l'identifiant du compteur, les numeros de registres et, avec plusieurs contrats, la reference du contrat.",
          };
        }
        return {
          en: `History imported: ${daysImported} day(s), ${firstDay ?? 'n/a'} to ${lastDay ?? 'n/a'}.`,
          fr: `Historique importe : ${daysImported} jour(s), du ${firstDay ?? 'n/a'} au ${lastDay ?? 'n/a'}.`,
        };
      } catch (err) {
        if (err instanceof SilAuthError) {
          return authErrorMessage(err, config);
        }
        return { en: `Import failed: ${err.message}`, fr: `Echec de l'import : ${err.message}` };
      }
    },
  },
};
