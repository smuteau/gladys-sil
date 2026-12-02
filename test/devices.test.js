import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import {
  DEVICE_BLUEPRINTS,
  buildDiscoveredDevices,
  findBlueprintByDevice,
} from '../src/devices/index.js';
import { FEATURE, recordsToBatches } from '../src/devices/meter.js';
import { normalizeConfig } from '../src/config.js';

const gladys = createFakeGladys();
const config = normalizeConfig({ cookie: 'x=y' });

test('every blueprint exposes the required shape', () => {
  for (const bp of DEVICE_BLUEPRINTS) {
    assert.equal(typeof bp.key, 'string');
    assert.equal(typeof bp.deviceExternalId, 'function');
    assert.equal(typeof bp.buildDevice, 'function');
  }
});

test('Gladys accepts the discovery payload (categories/types/units are valid)', async () => {
  // The SDK fake validates the payload exactly like the host API: it refuses an
  // unknown category/type/unit, so this test proves grid-sensor/input-index,
  // energy-sensor/index and currency/decimal are accepted as published.
  const fresh = createFakeGladys();
  await fresh.publishDiscoveredDevices(buildDiscoveredDevices(fresh, config));
  assert.equal(fresh.fake.discoveredDevices.length, DEVICE_BLUEPRINTS.length);
});

test('the meter exposes the five expected features', () => {
  const [device] = buildDiscoveredDevices(gladys, config);
  const suffixes = device.features.map((f) => f.external_id.split(':').pop());
  for (const key of Object.values(FEATURE)) {
    assert.ok(suffixes.includes(key), `missing feature ${key}`);
  }
});

test('every feature carries the columns Gladys needs to create it', () => {
  for (const device of buildDiscoveredDevices(gladys, config)) {
    for (const feature of device.features) {
      const where = `${device.name} / ${feature.name ?? feature.external_id}`;
      assert.ok(typeof feature.name === 'string' && feature.name.length > 0, `${where}: name`);
      assert.ok(Number.isFinite(feature.min), `${where}: min`);
      assert.ok(Number.isFinite(feature.max), `${where}: max`);
      assert.ok(feature.min <= feature.max, `${where}: min<=max`);
      assert.equal(typeof feature.read_only, 'boolean', `${where}: read_only`);
      assert.equal(typeof feature.has_feedback, 'boolean', `${where}: has_feedback`);
    }
  }
});

test('findBlueprintByDevice routes by external_id and the config meter id', () => {
  const [device] = buildDiscoveredDevices(gladys, config);
  const bp = findBlueprintByDevice(gladys, device, config);
  assert.ok(bp, 'the meter device must resolve to its blueprint');
  const other = normalizeConfig({ meter_id: '999' });
  assert.equal(findBlueprintByDevice(gladys, device, other), undefined);
});

test('recordsToBatches chunks states at 100 per request (5 per day)', () => {
  const ids = gladys.externalIds('meter', '1067459');
  const records = Array.from({ length: 25 }, (_, i) => ({
    created_at: `2026-11-${String(i + 1).padStart(2, '0')}T12:00:00.000Z`,
    idxImport: i,
    idxOutput: 0,
    idxHp: i,
    idxHc: 0,
    cost: i,
  }));
  const batches = recordsToBatches(ids, records);
  // 25 days * 5 = 125 states -> 100 + 25.
  assert.equal(batches.length, 2);
  assert.equal(batches[0].length, 100);
  assert.equal(batches[1].length, 25);
  assert.ok(batches[0][0].created_at, 'states carry created_at for backfill');
});
