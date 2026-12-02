// -----------------------------------------------------------------------------
// Consistency checks between gladys-assistant-integration.json and the code.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DEVICE_BLUEPRINTS } from '../src/devices/index.js';
import { DEFAULT_CONFIG } from '../src/config.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

const actionHandlers = new Set(DEVICE_BLUEPRINTS.flatMap((bp) => Object.keys(bp.actions ?? {})));

test('every manifest action has a registered handler', () => {
  for (const action of manifest.actions ?? []) {
    assert.ok(actionHandlers.has(action.key), `no handler for action ${action.key}`);
  }
});

test('every registered action handler is declared in the manifest', () => {
  const declared = new Set((manifest.actions ?? []).map((a) => a.key));
  for (const key of actionHandlers) {
    assert.ok(declared.has(key), `handler ${key} is not declared in the manifest`);
  }
});

test('config_schema keys and defaults agree with DEFAULT_CONFIG', () => {
  const fields = (manifest.config_schema ?? []).filter((f) => f.type !== 'section');
  for (const field of fields) {
    assert.ok(
      field.key in DEFAULT_CONFIG,
      `manifest field ${field.key} missing from DEFAULT_CONFIG`,
    );
    if ('default' in field) {
      assert.deepEqual(
        field.default,
        DEFAULT_CONFIG[field.key],
        `default mismatch for ${field.key}`,
      );
    }
  }
});

test('manifest and package versions agree', () => {
  assert.equal(manifest.version, pkg.version);
  assert.ok(manifest.docker_image.endsWith(`:${manifest.version}`));
});

test('user-facing texts are bilingual (en + fr)', () => {
  const checkText = (text, where) => {
    assert.equal(typeof text.en, 'string', `${where}: en`);
    assert.equal(typeof text.fr, 'string', `${where}: fr`);
  };
  checkText(manifest.description, 'description');
  assert.ok(manifest.description.en.length >= 10 && manifest.description.en.length <= 100);
  for (const field of manifest.config_schema ?? []) {
    checkText(field.label, `config_schema ${field.key} label`);
  }
  for (const action of manifest.actions ?? []) {
    checkText(action.label, `action ${action.key} label`);
  }
});

test('categories require Gladys >= 4.86 and the manifest asks for >= 5.1', () => {
  const match = manifest.gladys_version.match(/>=\s*(\d+)\.(\d+)\.(\d+)/);
  assert.ok(match, 'gladys_version declares a minimum');
  const [, major, minor] = match.map(Number);
  assert.ok(major > 5 || (major === 5 && minor >= 1), 'minimum must be >= 5.1.0');
});
