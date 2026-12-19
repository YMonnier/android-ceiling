import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { DEFAULT_COLUMNS, parseUsageCsv } from './csv.ts';
import { loadDevices } from './devices.ts';
import { analyzeImpact, type Bucket } from './impact.ts';

const USAGE = `Usage: android-ceiling report <export.csv> --drop <version> [options]

Shows which users are affected if you drop support for Android <= <version>,
and whether their device can update or is stuck.

Options:
  --drop <n>          Highest Android major version you stop supporting (required)
  --model-col <name>  Column holding Build.MODEL      (default: ${DEFAULT_COLUMNS.model})
  --os-col <name>     Column holding the OS version   (default: ${DEFAULT_COLUMNS.os})
  --users-col <name>  Column holding the user count   (default: ${DEFAULT_COLUMNS.users}; 1 per row if missing)
  --top <n>           Models listed per section       (default: 15)
  --json              Print the full report as JSON
  -h, --help          Show this help`;

function fail(message: string): never {
  console.error(`${message}\n\n${USAGE}`);
  process.exit(1);
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    drop: { type: 'string' },
    'model-col': { type: 'string', default: DEFAULT_COLUMNS.model },
    'os-col': { type: 'string', default: DEFAULT_COLUMNS.os },
    'users-col': { type: 'string', default: DEFAULT_COLUMNS.users },
    top: { type: 'string', default: '15' },
    json: { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h', default: false },
  },
});

if (values.help) {
  console.log(USAGE);
  process.exit(0);
}

const [command, file] = positionals;
if (command !== 'report' || !file) fail('Missing command or file.');
const dropUpTo = Number(values.drop);
if (!values.drop || !Number.isInteger(dropUpTo)) fail('--drop must be an Android major version, e.g. --drop 11');

const { devices, errors } = loadDevices();
if (errors.length) fail(`Device database is invalid:\n${errors.join('\n')}`);

const rows = parseUsageCsv(readFileSync(file, 'utf8'), {
  model: values['model-col'],
  os: values['os-col'],
  users: values['users-col'],
});
const report = analyzeImpact(rows, devices, dropUpTo);

if (values.json) {
  console.log(JSON.stringify(report, null, 2));
  process.exit(0);
}

const top = Number(values.top);
const pct = (n: number) => (report.totalUsers ? `${((n / report.totalUsers) * 100).toFixed(2)}%` : '-');
const line = (label: string, n: number) => `${label.padEnd(30)} ${String(n).padStart(10)}  ${pct(n).padStart(7)}`;

function section(title: string, bucket: Bucket) {
  console.log(`\n${title}`);
  if (bucket.models.length === 0) return console.log('  (none)');
  for (const m of bucket.models.slice(0, top)) {
    const device = m.device ? `${m.device.name}, max Android ${m.device.max_os ?? '?'} (${m.device.max_os_status})` : 'not in database';
    console.log(`  ${m.model.padEnd(20)} ${String(m.users).padStart(8)}  ${device}`);
  }
  if (bucket.models.length > top) console.log(`  … and ${bucket.models.length - top} more`);
}

console.log(`Dropping Android <= ${dropUpTo}\n`);
console.log(line('Total users', report.totalUsers));
console.log(line('Affected (Android <= ' + dropUpTo + ')', report.affectedUsers));
console.log(line('  🟢 can update', report.upgradable.users));
console.log(line('  🔴 stuck (device ceiling)', report.stuck.users));
console.log(line('  ⚪ unknown device', report.unknown.users));
if (report.ignoredRows) console.log(`\n${report.ignoredRows} row(s) ignored: unreadable OS version.`);

section('🔴 Stuck: top models', report.stuck);
section('⚪ Unknown: top models (contributions welcome!)', report.unknown);
