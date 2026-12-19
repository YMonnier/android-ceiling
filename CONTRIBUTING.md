# Contributing

Thanks for helping! The most useful contribution is **device data**.

## Add or fix a device

1. Create or edit `data/devices/<manufacturer>/<slug>.yaml` (kebab-case, e.g. `samsung/galaxy-a52.yaml`).
   You can do it directly in the GitHub web editor.
2. Copy an existing file as a starting point. Fields are described in [`schema/device.schema.json`](schema/device.schema.json).
3. Add a `sources` entry for every value, with the date you checked it.
4. Open a pull request. CI validates the file.

No time for a PR? [Open an issue](../../issues/new?template=device.yml) with the data and its sources.

### Data rules

- **No source, no value.** Leave unknown fields empty.
- `model_codes` are `Build.MODEL` values (what `adb shell getprop ro.product.model` prints), not marketing names.
  One file per marketing name; regional variants go in the same `model_codes` list.
- `max_os` is the last **major** Android version (14, not 14 QPR2).
- `max_os_status`:
  - `final`: the device will not get another major update.
  - `promised`: the manufacturer's official policy covers `max_os`, but it has not shipped yet.
  - `unknown`: no reliable information.
- Preferred sources: manufacturer pages, [endoflife.date](https://endoflife.date), Wikipedia, the Google Play device catalog.
  Do not copy data from sites whose terms forbid it.

## Code

```sh
npm install
npm run validate && npm test && npm run typecheck
```

Keep it simple: no build step, few dependencies.
