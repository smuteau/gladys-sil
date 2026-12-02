import { test } from 'node:test';
import assert from 'node:assert/strict';
import { completeMeterIdentity, requireRegisters } from '../src/identity.js';
import { normalizeConfig } from '../src/config.js';

const PORTAL = { deviceId: '1067459', registers: ['1529542', '1529543'], meters: 1 };
const session = (answer) => ({
  calls: 0,
  async fetchMeterIdentity() {
    this.calls += 1;
    if (answer instanceof Error) throw answer;
    return answer;
  },
});
const base = { email: 'me@example.com', password: 'pw' };

test('empty meter id and registers are read from the portal', async () => {
  const config = await completeMeterIdentity(normalizeConfig(base), session(PORTAL));
  assert.equal(config.meter_id, '1067459');
  assert.equal(config.register_numbers, '1529542,1529543');
});

test('configured values always win (external ids are forever)', async () => {
  const config = await completeMeterIdentity(
    normalizeConfig({ ...base, meter_id: '42', register_numbers: '1529542' }),
    session(PORTAL),
  );
  assert.equal(config.meter_id, '42');
  assert.equal(config.register_numbers, '1529542');
});

test('without credentials or when the portal fails, the config is unchanged', async () => {
  const none = session(PORTAL);
  const noCreds = normalizeConfig({});
  assert.deepEqual(await completeMeterIdentity(noCreds, none), noCreds);
  assert.equal(none.calls, 0, 'no portal request without a way to log in');

  const failing = normalizeConfig(base);
  assert.deepEqual(await completeMeterIdentity(failing, session(new Error('down'))), failing);
});

test('requireRegisters reads the registers on demand, keeping the meter id', async () => {
  const s = session(PORTAL);
  const config = await requireRegisters(normalizeConfig({ ...base, meter_id: '42' }), s);
  assert.equal(config.register_numbers, '1529542,1529543');
  assert.equal(config.meter_id, '42');
  const configured = normalizeConfig({ ...base, register_numbers: '7' });
  assert.equal(await requireRegisters(configured, s), configured);
  assert.equal(s.calls, 1);
});

test('requireRegisters reports why the registers are missing', async () => {
  const config = normalizeConfig(base);
  await assert.rejects(requireRegisters(config, session(new Error('down'))), /down/);
  await assert.rejects(
    requireRegisters(config, session({ deviceId: null, registers: [], meters: 0 })),
    /lists no logical register/,
  );
});
