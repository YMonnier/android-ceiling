// Offline consistency audit of data/devices. Prints suspicious values; never edits files.
// Usage: node scripts/audit.ts [--json]
import { loadDevices } from '../src/devices.ts';
import type { Device } from '../src/types.ts';

/** First stable release month of each major Android version (AOSP). */
const ANDROID_RELEASE: Record<number, string> = {
  1: '2008-09', 2: '2009-10', 3: '2011-02', 4: '2011-10', 5: '2014-11', 6: '2015-10',
  7: '2016-08', 8: '2017-08', 9: '2018-08', 10: '2019-09', 11: '2020-09', 12: '2021-10',
  13: '2022-08', 14: '2023-10', 15: '2024-09', 16: '2025-06', 17: '2026-06',
};
const LATEST = Math.max(...Object.keys(ANDROID_RELEASE).map(Number));
const TODAY = new Date().toISOString().slice(0, 7);

/** Latest major version released on or before `month`. */
function currentAt(month: string): number {
  let v = 1;
  for (const [k, d] of Object.entries(ANDROID_RELEASE)) if (d <= month) v = Number(k);
  return v;
}

function monthsBetween(a: string, b: string): number {
  const [ya, ma] = a.split('-').map(Number);
  const [yb, mb] = b.split('-').map(Number);
  return (yb - ya) * 12 + (mb - ma);
}

interface Finding { id: string; check: string; detail: string }

function audit(d: Device): Finding[] {
  const out: Finding[] = [];
  const add = (check: string, detail: string) => out.push({ id: d.id, check, detail });
  const { release_date: rel, launch_os: launch, max_os: max, max_os_status: status } = d;

  if (max != null && max > LATEST && status !== 'promised') {
    add('max-not-released', `max_os ${max} > latest released Android ${LATEST} but status is ${status}`);
  }
  if (launch != null && launch > LATEST) add('launch-not-released', `launch_os ${launch} > ${LATEST}`);

  if (rel && launch != null) {
    const cur = currentAt(rel);
    // A device cannot ship a version released more than ~1 month after the device itself.
    if (ANDROID_RELEASE[launch] && monthsBetween(rel, ANDROID_RELEASE[launch]) > 1) {
      add('launch-after-release', `launch_os ${launch} (${ANDROID_RELEASE[launch]}) is later than release_date ${rel}`);
    }
    if (cur - launch >= 3) add('launch-very-old', `launch_os ${launch} while Android ${cur} was current at ${rel}`);
  }

  if (rel && max != null && ANDROID_RELEASE[max] && ANDROID_RELEASE[max] < rel && max < currentAt(rel) - 1) {
    add('max-before-release', `max_os ${max} (${ANDROID_RELEASE[max]}) predates release_date ${rel} by more than one version`);
  }

  if (status === 'final' && rel && monthsBetween(rel, TODAY) < 24) {
    add('final-too-recent', `status final for a device released ${rel}`);
  }
  if (status === 'final' && max === LATEST && rel && monthsBetween(rel, TODAY) < 60) {
    add('final-at-latest', `status final at the latest Android (${max}), device from ${rel}`);
  }
  if (launch != null && max != null && max - launch > 7) {
    add('too-many-updates', `${max - launch} major updates (${launch} → ${max})`);
  }

  // max_os unknown but the device is old and never went past launch: Wikipedia infobox likely shows the launch OS only.
  if (status === 'unknown' && max != null && launch != null && max === launch && rel && monthsBetween(rel, TODAY) > 36) {
    add('max-equals-launch-old', `max_os = launch_os = ${max}, device from ${rel}`);
  }

  if (d.os_updates_until && rel && d.os_updates_until < rel) {
    add('os-eol-before-release', `os_updates_until ${d.os_updates_until} < release_date ${rel}`);
  }
  if (d.os_updates_until && d.security_updates_until && d.security_updates_until < d.os_updates_until) {
    add('security-before-os', `security_updates_until ${d.security_updates_until} < os_updates_until ${d.os_updates_until}`);
  }
  if (d.os_updates_until && max != null && ANDROID_RELEASE[max] && d.os_updates_until < ANDROID_RELEASE[max]) {
    add('os-eol-before-max', `os_updates_until ${d.os_updates_until} < release of Android ${max} (${ANDROID_RELEASE[max]})`);
  }

  for (const field of ['launch_os', 'max_os', 'release_date'] as const) {
    if (d[field] == null) continue;
    const backed = d.sources.some((s) => !s.fields || s.fields.includes(field));
    if (!backed) add('unsourced', `${field} is set but no source lists it`);
  }
  return out;
}

const { devices, errors } = loadDevices();
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
const findings = devices.flatMap(audit);

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(findings, null, 2));
} else {
  const byCheck = new Map<string, Finding[]>();
  for (const f of findings) byCheck.set(f.check, [...(byCheck.get(f.check) ?? []), f]);
  for (const [check, list] of byCheck) {
    console.log(`\n## ${check} (${list.length})`);
    for (const f of list) console.log(`  ${f.id}: ${f.detail}`);
  }
  console.log(`\n${findings.length} findings on ${devices.length} devices`);
}
