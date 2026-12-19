/**
 * Validates data/devices and generates:
 *   dist/devices.json  every device, sorted by id
 *   dist/models.json   normalized Build.MODEL -> device id
 *   dist/index.html    the website (see scripts/site.ts)
 *
 * --check: validate only, write nothing.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { loadDevices, normalizeModel } from '../src/devices.ts';
import { buildSite } from './site.ts';

const { devices, errors } = loadDevices();

if (errors.length) {
  console.error(`✗ ${errors.length} error(s):\n${errors.map((e) => `  - ${e}`).join('\n')}`);
  process.exit(1);
}

console.log(`✓ ${devices.length} device(s) valid`);
if (process.argv.includes('--check')) process.exit(0);

const dist = new URL('../dist/', import.meta.url);
mkdirSync(dist, { recursive: true });

const sorted = devices.toSorted((a, b) => a.id.localeCompare(b.id));
const models = Object.fromEntries(
  sorted.flatMap((d) => d.model_codes.map((code) => [normalizeModel(code), d.id])).sort(([a], [b]) => a.localeCompare(b)),
);

writeFileSync(new URL('devices.json', dist), `${JSON.stringify(sorted, null, 2)}\n`);
writeFileSync(new URL('models.json', dist), `${JSON.stringify(models, null, 2)}\n`);
buildSite(dist);
console.log('✓ dist/devices.json, dist/models.json and website written');
