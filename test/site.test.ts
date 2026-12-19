import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { buildSite } from '../scripts/site.ts';

test('buildSite emits browser JavaScript that runs the shared impact code', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'android-ceiling-site-'));
  try {
    const dist = pathToFileURL(`${dir}/`);
    buildSite(dist);

    for (const file of ['index.html', 'style.css', 'app.js', 'sample.csv', 'vendor/csv-parse-sync.js']) {
      assert.ok(readFileSync(new URL(file, dist)).length > 0, `${file} is written`);
    }
    for (const file of ['app.js', 'lib/impact.js', 'lib/csv.js', 'lib/models.js']) {
      assert.doesNotMatch(readFileSync(new URL(file, dist), 'utf8'), /\.ts['"]/, `${file} has no .ts imports`);
    }

    const { analyzeImpact } = await import(new URL('lib/impact.js', dist).href);
    const report = analyzeImpact([{ model: 'x-1', os: '10', users: 3 }], [], 11);
    assert.equal(report.unknown.users, 3);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
