// -----------------------------------------------------------------------------
// Energy accumulation: turn the portal's per-day energies (kWh) into the
// cumulative INDEXES Gladys stores, plus the running cost.
//
// The SiL portal gives a per-day energy per bucket (hp, hc, prod). Gladys'
// energy dashboard wants a monotonic index (a counter that only goes up): we
// keep the running sum here. This module is PURE (no SDK, no network, no clock
// surprises): it takes a day->energies map and returns dated records, which
// makes it straightforward to unit-test.
// -----------------------------------------------------------------------------

/** Zeroed cumulative totals, the starting point of a from-scratch backfill. */
export function zeroTotals() {
  return { idxImport: 0, idxOutput: 0, idxHp: 0, idxHc: 0, cost: 0 };
}

/**
 * Add days to a YYYY-MM-DD date (UTC math, no DST drift).
 * @param {string} day YYYY-MM-DD
 * @param {number} n
 * @returns {string} YYYY-MM-DD
 */
export function addDays(day, n) {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().slice(0, 10);
}

/**
 * The instant a daily cumulative value is stamped at. Noon UTC lands on the
 * right calendar day for the Europe/Zurich timezone, so day buckets are clean.
 * @param {string} day YYYY-MM-DD
 * @returns {string} ISO timestamp
 */
export function dayToTimestamp(day) {
  return `${day}T12:00:00.000Z`;
}

const round3 = (value) => Math.round(value * 1000) / 1000;
const round2 = (value) => Math.round(value * 100) / 100;

/**
 * Earliest day of the map on or after `fromDay`, or null when there is none.
 * A from-scratch import starts there: the portal keeps a limited history (and a
 * meter may be newer than the requested start), so the first requested days
 * are often missing without being a gap.
 * @param {Map<string, unknown>} dailyMap keyed by YYYY-MM-DD
 * @param {string} fromDay YYYY-MM-DD
 * @returns {string|null}
 */
export function firstAvailableDay(dailyMap, fromDay) {
  let first = null;
  for (const day of dailyMap.keys()) {
    if (day >= fromDay && (first === null || day < first)) {
      first = day;
    }
  }
  return first;
}

/**
 * Accumulate the per-day energies into dated cumulative records, starting at
 * `fromDay`. Processing stops at the first MISSING day (a gap): a day that is
 * not available yet must not be skipped, or its energy would be lost forever.
 *
 * @param {Map<string, { hp: number, hc: number, prod: number }>} dailyMap
 * @param {string} fromDay first day to process (YYYY-MM-DD)
 * @param {object} startTotals cumulative totals BEFORE fromDay (see zeroTotals)
 * @param {{ hp: number, hc: number, injection: number }} prices CHF/kWh
 * @returns {{ records: Array, lastDay: string|null, totals: object }}
 *   records: [{ day, created_at, idxImport, idxOutput, idxHp, idxHc, cost }]
 */
export function accumulate(dailyMap, fromDay, startTotals, prices) {
  const totals = { ...startTotals };
  const records = [];
  let lastDay = null;

  // Walk forward one calendar day at a time, stopping at the first gap.
  for (let day = fromDay; dailyMap.has(day); day = addDays(day, 1)) {
    const { hp = 0, hc = 0, prod = 0 } = dailyMap.get(day);

    totals.idxHp = round3(totals.idxHp + hp);
    totals.idxHc = round3(totals.idxHc + hc);
    totals.idxImport = round3(totals.idxImport + hp + hc);
    totals.idxOutput = round3(totals.idxOutput + prod);
    const dayCost = hp * prices.hp + hc * prices.hc - prod * prices.injection;
    totals.cost = round2(totals.cost + dayCost);

    records.push({
      day,
      created_at: dayToTimestamp(day),
      idxImport: totals.idxImport,
      idxOutput: totals.idxOutput,
      idxHp: totals.idxHp,
      idxHc: totals.idxHc,
      cost: totals.cost,
    });
    lastDay = day;
  }

  return { records, lastDay, totals };
}
