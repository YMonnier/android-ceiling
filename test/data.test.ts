import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadDevices } from '../src/devices.ts';

test('every device file in data/devices is valid', () => {
  const { devices, errors } = loadDevices();
  assert.deepEqual(errors, []);
  assert.ok(devices.length > 0);
});
