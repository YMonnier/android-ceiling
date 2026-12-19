import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseUsageCsv } from '../src/csv.ts';
import { analyzeImpact, parseMajor } from '../src/impact.ts';
import type { Device } from '../src/types.ts';

const device = (id: string, model_codes: string[], max_os: number | null): Device => ({
  id,
  manufacturer: 'Test',
  name: id,
  model_codes,
  max_os,
  max_os_status: max_os == null ? 'unknown' : 'final',
  sources: [{ url: 'https://example.com', checked: '2026-01-01' }],
});

const devices = [device('test/old', ['OLD-1'], 12), device('test/new', ['new-1', 'NEW-2'], 15), device('test/tbd', ['TBD'], null)];

test('parseMajor reads common OS version formats', () => {
  assert.equal(parseMajor('11'), 11);
  assert.equal(parseMajor('13.0.1'), 13);
  assert.equal(parseMajor('Android 14'), 14);
  assert.equal(parseMajor('n/a'), null);
});

test('analyzeImpact splits affected users into upgradable, stuck and unknown', () => {
  const report = analyzeImpact(
    [
      { model: 'OLD-1', os: '12', users: 10 }, // stuck: max 12 <= 12
      { model: 'new-2', os: '11', users: 5 }, // upgradable, case-insensitive match
      { model: 'NEW-1', os: '12', users: 5 }, // upgradable, same device, other code
      { model: 'TBD', os: '10', users: 2 }, // unknown max_os
      { model: 'GHOST', os: '9', users: 1 }, // not in database
      { model: 'OLD-1', os: '13', users: 100 }, // not affected
      { model: 'OLD-1', os: '?', users: 50 }, // ignored
    ],
    devices,
    12,
  );

  assert.equal(report.totalUsers, 123);
  assert.equal(report.affectedUsers, 23);
  assert.equal(report.stuck.users, 10);
  assert.equal(report.upgradable.users, 10);
  assert.deepEqual(report.upgradable.models.map((m) => m.users), [5, 5]);
  assert.equal(report.unknown.users, 3);
  assert.equal(report.unknown.models[0].device?.id, 'test/tbd');
  assert.equal(report.unknown.models[1].device, undefined);
  assert.equal(report.ignoredRows, 1);
});

test('parseUsageCsv handles semicolons and custom columns', () => {
  const rows = parseUsageCsv(readFileSync(new URL('./fixtures/usage.csv', import.meta.url), 'utf8'));
  assert.equal(rows.length, 6);
  assert.deepEqual(rows[0], { model: 'SM-G991B', os: '11', users: 120 });

  const custom = parseUsageCsv('Device,OS\nPixel 5,12\nPixel 5,13\n', { model: 'Device', os: 'OS', users: 'Users' });
  assert.deepEqual(custom.map((r) => r.users), [1, 1]);

  assert.throws(() => parseUsageCsv('a,b\n1,2\n'), /Column "model" not found/);
});

test('parseUsageCsv uses one separator per file, so ";" inside a comma-separated value stays intact', () => {
  const csv = 'Brand,Model Name,Android SDK Versions,Install base\nsamsung,Galaxy S24,34;35;36,5531\n';
  assert.deepEqual(parseUsageCsv(csv, { model: 'Model Name', os: 'Android SDK Versions', users: 'Install base' }), [
    { model: 'Galaxy S24', os: '34;35;36', users: 5531 },
  ]);
});

test('analyzeImpact: with status unknown, max_os is a lower bound (never "stuck")', () => {
  const soFar: Device = { ...device('test/so-far', ['SOFAR'], 12), max_os_status: 'unknown' };
  const rows = [
    { model: 'SOFAR', os: '11', users: 4 },
    { model: 'OLD-1', os: '11', users: 2 },
  ];
  const at12 = analyzeImpact(rows, [...devices, soFar], 12);
  assert.equal(at12.unknown.users, 4, 'known up to 12 so far: might still update');
  assert.equal(at12.stuck.users, 2, 'final ceiling 12: stuck');
  const at11 = analyzeImpact(rows, [...devices, soFar], 11);
  assert.equal(at11.upgradable.users, 6, 'both reach 12 at least');
});
