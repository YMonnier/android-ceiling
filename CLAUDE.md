# android-ceiling

Open, community-maintained database of Android devices with their launch (min) and max supported OS versions,
plus an impact report: "if we drop Android <= X, how many users can update vs. are stuck by their device?"

## Principles

- **Simple.** Data in git, no server, no database. Node ≥ 22.18 runs TypeScript natively: no build step, no bundler.
  Few dependencies (`yaml`, `ajv`, `csv-parse`). Don't add frameworks (NestJS, etc.) without a clear need.
- **No source, no value.** Never invent device data. Unknown fields stay empty (`null`). Every value is backed by `sources`.
- **Privacy.** The impact report runs locally (CLI, later in-browser). User analytics never leave the user's machine.
- Contributions happen through GitHub PRs on YAML files. Scrapers (later) must open PRs, never write directly.

## Layout

| Path                         | Role                                                                    |
| ---------------------------- | ----------------------------------------------------------------------- |
| `data/devices/<mfr>/<slug>.yaml` | One file per marketing name; regional variants in `model_codes`     |
| `schema/device.schema.json`  | Source of truth for device fields (draft-07, used by Ajv and VS Code)   |
| `src/types.ts`               | `DeviceFile` (YAML shape), `Device` (+ `id` = `<mfr>/<slug>`)           |
| `src/devices.ts`             | `loadDevices()`: parse + schema + cross-checks (slug, duplicate model codes, max ≥ launch); `normalizeModel()` (trim + uppercase) |
| `src/impact.ts`              | `analyzeImpact(rows, devices, dropUpTo)` → upgradable / stuck / unknown buckets; `parseMajor()` |
| `src/csv.ts`                 | `parseUsageCsv()`: `,` `;` or tab, configurable columns, 1 user/row if no users column |
| `src/cli.ts`                 | `report <csv> --drop <n>` (+ `--model-col --os-col --users-col --top --json`) |
| `scripts/build.ts`           | Validates, writes `dist/devices.json` + `dist/models.json` (`--check` = validate only) |
| `test/`                      | `node:test` tests + `fixtures/usage.csv`                                |

## Domain rules

- `model_codes` = `Build.MODEL` values (e.g. `SM-G991B`, `Pixel 5`), matched case-insensitively.
- OS versions are **major** Android versions (integers), not API levels.
- `--drop X` means support is dropped for Android ≤ X. Affected user on device D:
  `max_os > X` → can update, `max_os ≤ X` with status `final`/`promised` → stuck,
  `max_os ≤ X` with status `unknown`, model missing or `max_os` null → unknown.
- `max_os_status`: `final` (no more major updates) · `promised` (official policy, not shipped yet) · `unknown`
  (`max_os` is only the latest version known so far: a lower bound of the ceiling).
  `final`/`promised` require `max_os`.

## Commands

```sh
npm run validate    # check data/devices
npm test            # node --test test/*.test.ts
npm run typecheck   # tsc --noEmit (TypeScript 7)
npm run build       # write dist/
npm run report -- test/fixtures/usage.csv --drop 11
```

Run `validate`, `test` and `typecheck` before considering a change done. CI (`.github/workflows/ci.yml`) runs all of them.

## Conventions

- Code, comments, docs, commit messages: English. Talk to the maintainer in French.
- ESM, `.ts` extensions in imports, erasable TypeScript only (no enums, no namespaces, no parameter properties).
- 2-space indent, LF (`.editorconfig`).
- Licenses: code MIT, data CC BY 4.0.
