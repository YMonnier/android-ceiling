/**
 * Builds the static website into dist/, next to the JSON files.
 *
 * No bundler: TypeScript files are type-stripped with Node's built-in
 * `stripTypeScriptTypes`, and the browser loads them as ES modules.
 *   site/app.ts             -> dist/app.js
 *   src/{impact,models,csv} -> dist/lib/*.js   (same code as the CLI)
 *   csv-parse (browser ESM) -> dist/vendor/csv-parse-sync.js (via an import map)
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const root = new URL('../', import.meta.url);

/** Modules shared with the CLI. They must not import Node built-ins. */
export const SHARED_MODULES = ['impact', 'models', 'csv'];

function transpile(from: URL, to: URL, rewrite: (code: string) => string): void {
  const code = stripTypeScriptTypes(readFileSync(from, 'utf8'), { mode: 'strip' });
  writeFileSync(to, rewrite(code));
}

export function buildSite(dist: URL): void {
  mkdirSync(new URL('lib/', dist), { recursive: true });
  mkdirSync(new URL('vendor/', dist), { recursive: true });

  for (const file of ['index.html', 'style.css']) {
    copyFileSync(new URL(`site/${file}`, root), new URL(file, dist));
  }
  copyFileSync(new URL('test/fixtures/usage.csv', root), new URL('sample.csv', dist));
  copyFileSync(
    new URL('node_modules/csv-parse/dist/esm/sync.js', root),
    new URL('vendor/csv-parse-sync.js', dist),
  );

  transpile(new URL('site/app.ts', root), new URL('app.js', dist), (code) =>
    code.replace(/(['"])\.\.\/src\/([\w-]+)\.ts\1/g, '$1./lib/$2.js$1'),
  );
  for (const name of SHARED_MODULES) {
    transpile(new URL(`src/${name}.ts`, root), new URL(`lib/${name}.js`, dist), (code) =>
      code.replace(/(['"])\.\/([\w-]+)\.ts\1/g, '$1./$2.js$1'),
    );
  }
}
