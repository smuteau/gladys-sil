import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConfig, DEFAULT_CONFIG, parseRegisters } from '../src/config.js';

test('normalizeConfig returns the defaults when called with no argument', () => {
  assert.deepEqual(normalizeConfig(), DEFAULT_CONFIG);
});

test('normalizeConfig keeps user values over the defaults', () => {
  const config = normalizeConfig({ price_hp: 0.4, price_hc: 0.25, meter_id: '42' });
  assert.equal(config.price_hp, 0.4);
  assert.equal(config.price_hc, 0.25);
  assert.equal(config.meter_id, '42');
});

test('normalizeConfig coerces numeric strings coming from a form', () => {
  const config = normalizeConfig({
    price_hp: '0.32',
    price_injection: '0.1',
    poll_frequency: '600',
  });
  assert.equal(config.price_hp, 0.32);
  assert.equal(config.price_injection, 0.1);
  assert.equal(config.poll_frequency, 600);
  assert.equal(typeof config.poll_frequency, 'number');
});

test('normalizeConfig falls back to the default for a missing numeric field', () => {
  const config = normalizeConfig({ cookie: 'x' });
  assert.equal(config.poll_frequency, DEFAULT_CONFIG.poll_frequency);
  assert.equal(config.price_hp, DEFAULT_CONFIG.price_hp);
});

test('normalizeConfig trims string fields', () => {
  const config = normalizeConfig({ cookie: '  a=b  ', meter_id: ' 1067459 ' });
  assert.equal(config.cookie, 'a=b');
  assert.equal(config.meter_id, '1067459');
});

test('parseRegisters splits, trims and drops empties', () => {
  assert.deepEqual(parseRegisters('1, 2 ,3,'), ['1', '2', '3']);
  assert.deepEqual(parseRegisters(''), []);
});
