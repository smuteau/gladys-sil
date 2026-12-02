// -----------------------------------------------------------------------------
// Persistent state (cumulative indexes + last processed day).
//
// The container rootfs is READ-ONLY; `/data` is the only writable volume. We
// keep a tiny JSON there so the integration resumes its running totals across
// restarts instead of re-importing everything. The cookie is NEVER stored here.
// -----------------------------------------------------------------------------

import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { dirname } from 'node:path';
import { createLogger } from '@gladysassistant/integration-sdk';
import { zeroTotals } from './energy.js';

const logger = createLogger({ name: 'state' });

// Overridable for tests; defaults to the writable volume in the container.
export const STATE_PATH = process.env.GLADYS_SIL_STATE_PATH || '/data/state.json';

/** The empty state of a fresh install (no day processed yet). */
export function emptyState() {
  return { lastDay: null, totals: zeroTotals() };
}

/**
 * Load the persisted state, or the empty state when there is none / it is
 * unreadable. Never throws: a corrupt file must not stop the integration.
 * @param {string} [path]
 */
export async function loadState(path = STATE_PATH) {
  try {
    const raw = await readFile(path, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      lastDay: parsed.lastDay ?? null,
      totals: { ...zeroTotals(), ...(parsed.totals ?? {}) },
    };
  } catch (err) {
    if (err.code !== 'ENOENT') {
      logger.warn(`Could not read state (${err.message}); starting fresh`);
    }
    return emptyState();
  }
}

/**
 * Persist the state atomically enough for our needs (write + rename).
 * @param {object} state
 * @param {string} [path]
 */
export async function saveState(state, path = STATE_PATH) {
  const payload = JSON.stringify(
    { lastDay: state.lastDay ?? null, totals: { ...zeroTotals(), ...(state.totals ?? {}) } },
    null,
    2,
  );
  await mkdir(dirname(path), { recursive: true }).catch(() => {});
  // Write to a temp file then rename: an atomic replace on the same volume,
  // so a crash mid-write never leaves a half-written state.json.
  const tmp = `${path}.tmp`;
  await writeFile(tmp, payload, 'utf8');
  await rename(tmp, path);
}
