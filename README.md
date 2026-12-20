# android-ceiling

Open, community-maintained database of Android devices with their launch and max supported OS versions.
Find out which users get stuck when you drop an Android version.

## Why

Before raising your app's `minSdk`, you need to know more than "how many users run Android 11".
You need to know **how many of them can update**, and how many are stuck because the manufacturer stopped updating their phone.

Analytics give you `Build.MODEL` (`SM-G991B`) and the OS version.
android-ceiling maps each model code to the device's **ceiling**: the last major Android version it gets.

## Data

One YAML file per device in `data/devices/<manufacturer>/<slug>.yaml`:

```yaml
manufacturer: Samsung
name: Galaxy S21
model_codes: [SM-G991B]   # Build.MODEL values
release_date: 2021-01
launch_os: 11             # min: Android version at launch
max_os: 15                # max: last major Android version
max_os_status: final      # final | promised | unknown
os_updates_until:         # YYYY-MM, empty when unknown
security_updates_until:
sources:
  - url: https://en.wikipedia.org/wiki/Samsung_Galaxy_S21
    fields: [launch_os, max_os]
    checked: 2026-12-19
```

Rules:

- **Every value has a source.** Unknown? Leave it empty, never guess.
- `max_os_status: final` means updates are over. `promised` means the manufacturer committed to it but has not shipped it yet.
  `unknown` means `max_os` is the latest version known so far: the device gets **at least** that version.
  In the impact report such a device counts as "can update" above `max_os`, and as "unknown" (never "stuck") at or below it.
- The schema is in [`schema/device.schema.json`](schema/device.schema.json). VS Code with the YAML extension validates as you type.

`npm run build` generates:

| File                | Content                                       |
| ------------------- | --------------------------------------------- |
| `dist/devices.json` | Every device, sorted by id                    |
| `dist/models.json`  | `BUILD.MODEL` (uppercase) → device id, for lookups |

Everything is published on GitHub Pages on every push to `main`:
the website **https://ymonnier.github.io/android-ceiling/** (device search, ceiling chart, in-browser impact report),
[`devices.json`](https://ymonnier.github.io/android-ceiling/devices.json),
[`models.json`](https://ymonnier.github.io/android-ceiling/models.json).

## Impact report

Export your users per model and OS version as CSV (Firebase, Play Console, Mixpanel…):

```csv
model,os_version,users
SM-G991B,11,120
Pixel 5,12,40
```

```sh
npm run report -- export.csv --drop 11
```

```
Dropping Android <= 11

Total users                           547  100.00%
Affected (Android <= 11)              127   23.22%
  🟢 can update                       120   21.94%
  🔴 stuck (device ceiling)             0    0.00%
  ⚪ unknown device                      7    1.28%
```

Options: `--model-col`, `--os-col`, `--users-col` for other column names (no users column = 1 per row), `--top <n>`, `--json`.
Comma, semicolon and tab separators are supported. Everything runs locally: your data never leaves your machine.

## Development

Requires Node.js ≥ 22.18 (runs TypeScript natively, no build step).

```sh
npm install
npm run validate   # check data/devices
npm test
npm run typecheck
npm run build      # write dist/ (JSON + website)
npm run serve      # preview dist/ on http://localhost:4321
```

The website lives in `site/`: plain HTML, CSS and TypeScript, no framework, no bundler.
`npm run build` type-strips `site/app.ts` and the browser-safe modules it shares with the CLI (`src/impact.ts`, `src/csv.ts`, `src/models.ts`).

## Roadmap

- [ ] Seed data: Google Play device catalog (model codes) + endoflife.date (Pixel, Samsung)
- [ ] Top 50 most common devices
- [x] Static website: device search + in-browser impact report
- [x] Publish `dist/*.json` on GitHub Pages
- [ ] Publish the CLI on npm
- [ ] Scrapers that open pull requests (official manufacturer sources only)

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Adding a device is one YAML file, no code needed.

## License

Code: [MIT](LICENSE). Data (`data/`): [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
