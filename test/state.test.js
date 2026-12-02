import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadState, saveState, emptyState } from '../src/state.js';

test('loadState returns the empty state when the file is absent', async () => {
  const missing = join(tmpdir(), 'sil-does-not-exist', 'state.json');
  assert.deepEqual(await loadState(missing), emptyState());
});

test('saveState then loadState round-trips the totals', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sil-state-'));
  const path = join(dir, 'state.json');
  const state = {
    lastDay: '2026-11-08',
    totals: { idxImport: 14, idxOutput: 3, idxHp: 5, idxHc: 9, cost: 3.5 },
  };
  try {
    await saveState(state, path);
    assert.deepEqual(await loadState(path), state);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('loadState fills missing totals fields with zeros', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sil-state-'));
  const path = join(dir, 'state.json');
  try {
    await saveState({ lastDay: '2026-11-01', totals: { idxImport: 2 } }, path);
    const loaded = await loadState(path);
    assert.equal(loaded.totals.idxImport, 2);
    assert.equal(loaded.totals.cost, 0);
    assert.equal(loaded.totals.idxHc, 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
