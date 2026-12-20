import { detectDelimiter, parseUsageCsv } from '../src/csv.ts';
import { analyzeImpact, type Bucket, type ImpactReport, type UsageRow } from '../src/impact.ts';
import { normalizeModel } from '../src/models.ts';
import type { Device } from '../src/types.ts';

const REPO = 'https://github.com/YMonnier/android-ceiling';
const DEFAULT_DROP = 11;
const TOP_MODELS = 10;
/** Rows rendered at once: the database has thousands of devices. Search narrows it down. */
const MAX_ROWS = 200;

// ---------------------------------------------------------------------------
// DOM helpers (no innerHTML: device data and CSV content are never parsed as HTML)

type Child = Node | string | null | undefined | false;

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === 'style') el.style.cssText = value;
    else el.setAttribute(key, value);
  }
  for (const child of children) if (child) el.append(child);
  return el;
}

function $<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} not found`);
  return el as T;
}

const fmt = new Intl.NumberFormat('en');
const pct = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1 });
const share = (part: number, total: number) => (total ? pct.format(part / total) : '–');

// ---------------------------------------------------------------------------
// Tooltip

const tooltip = $<HTMLDivElement>('tooltip');

function attachTooltip(target: HTMLElement, content: () => Node[]): void {
  const move = (e: MouseEvent) => {
    const pad = 14;
    const { width, height } = tooltip.getBoundingClientRect();
    const x = e.clientX + pad + width > innerWidth ? e.clientX - pad - width : e.clientX + pad;
    const y = e.clientY + pad + height > innerHeight ? e.clientY - pad - height : e.clientY + pad;
    tooltip.style.left = `${Math.max(4, x)}px`;
    tooltip.style.top = `${Math.max(4, y)}px`;
  };
  target.addEventListener('mouseenter', (e) => {
    tooltip.replaceChildren(...content());
    tooltip.hidden = false;
    move(e);
  });
  target.addEventListener('mousemove', move);
  target.addEventListener('mouseleave', () => {
    tooltip.hidden = true;
  });
}

function details(rows: [string, string][]): HTMLDListElement {
  return h('dl', {}, ...rows.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]));
}

// ---------------------------------------------------------------------------
// State

let devices: Device[] = [];
let dropUpTo = DEFAULT_DROP;
let usage: { name: string; text: string; headers: string[] } | null = null;

/** Android version scale shared by the axis and every row. */
let scale = { lo: 0, hi: 0 };

const slots = () => scale.hi - scale.lo + 1;
/** Left edge of an Android version's slot, in %. */
const left = (version: number) => ((version - scale.lo) / slots()) * 100;
/** Width of `count` version slots, in %. */
const width = (count: number) => (count / slots()) * 100;

type Verdict = { kind: 'good' | 'critical' | 'unknown' | 'none'; label: string };

function verdict(d: Device): Verdict {
  if (d.launch_os != null && d.launch_os > dropUpTo) return { kind: 'none', label: 'Not affected' };
  if (d.max_os == null) return { kind: 'unknown', label: 'Ceiling unknown' };
  if (d.max_os > dropUpTo) {
    return { kind: 'good', label: d.max_os_status === 'unknown' ? `Can update to ${d.max_os}+` : `Can update to ${d.max_os}` };
  }
  if (d.max_os_status === 'unknown') return { kind: 'unknown', label: `${d.max_os} so far, ceiling unknown` };
  return { kind: 'critical', label: `Stuck on ${d.max_os}` };
}

// ---------------------------------------------------------------------------
// Database overview

function renderStats(): void {
  const manufacturers = new Set(devices.map((d) => d.manufacturer)).size;
  const codes = devices.reduce((n, d) => n + d.model_codes.length, 0);
  const checked = devices.flatMap((d) => d.sources.map((s) => s.checked)).sort().at(-1) ?? '–';
  const tile = (label: string, value: string) => h('div', { class: 'tile' }, h('dt', {}, label), h('dd', {}, value));
  $('db-stats').replaceChildren(
    tile('Devices', fmt.format(devices.length)),
    tile('Manufacturers', fmt.format(manufacturers)),
    tile('Model codes', fmt.format(codes)),
    tile('Last source check', checked),
  );
}

function renderDropSelect(): void {
  const select = $<HTMLSelectElement>('drop');
  const options: HTMLOptionElement[] = [];
  for (let v = scale.lo; v < scale.hi; v++) {
    const option = h('option', { value: String(v) }, `Android ${v}`);
    option.selected = v === dropUpTo;
    options.push(option);
  }
  select.replaceChildren(...options);
}

function renderAxis(): void {
  const labels: HTMLSpanElement[] = [];
  for (let v = scale.lo; v <= scale.hi; v++) {
    labels.push(
      h('span', { class: v === dropUpTo ? 'cut' : '', style: `left:${left(v) + width(0.5)}%` }, String(v)),
    );
  }
  $('axis').replaceChildren(...labels);
}

function ceilingCell(d: Device): HTMLDivElement {
  const cell = h('div', { class: 'ceiling' });
  cell.append(h('div', { class: 'dropped', style: `width:${width(dropUpTo - scale.lo + 1)}%` }));
  for (let v = scale.lo + 1; v <= scale.hi; v++) cell.append(h('div', { class: 'tick', style: `left:${left(v)}%` }));

  const clamp = (v: number | null | undefined) => (v == null ? v : Math.max(scale.lo, v));
  const from = clamp(d.launch_os ?? d.max_os);
  const to = clamp(d.max_os ?? d.launch_os);
  if (from != null && to != null) {
    if (d.max_os != null) {
      const cls = d.max_os_status === 'promised' ? 'range promised' : 'range';
      cell.append(h('div', { class: cls, style: `left:${left(from)}%;width:${width(to - from + 1)}%` }));
    } else {
      cell.append(h('div', { class: 'dot', style: `left:${left(from) + width(0.5)}%` }));
    }
    const label =
      d.max_os == null
        ? 'max ?'
        : d.max_os_status === 'promised'
          ? `${d.max_os} promised`
          : d.max_os_status === 'unknown'
            ? `${d.max_os}+`
            : String(d.max_os);
    cell.append(h('span', { class: 'end-label', style: `left:${left(to + 1)}%` }, label));
  } else {
    cell.append(h('span', { class: 'end-label', style: 'left:0' }, 'No data yet'));
  }
  cell.append(h('div', { class: 'cutline', style: `left:${left(dropUpTo + 1)}%` }));

  const hit = h('div', { class: 'hit' });
  attachTooltip(hit, () => [
    h('strong', {}, `${d.manufacturer} ${d.name}`),
    details([
      ['Model codes', d.model_codes.join(', ')],
      ['Released', d.release_date ?? 'unknown'],
      ['Launched with', d.launch_os != null ? `Android ${d.launch_os}` : 'unknown'],
      [
        'Ceiling',
        d.max_os == null
          ? 'unknown'
          : d.max_os_status === 'unknown'
            ? `at least Android ${d.max_os}`
            : `Android ${d.max_os} (${d.max_os_status})`,
      ],
      ['OS updates until', d.os_updates_until ?? 'unknown'],
      ['Security until', d.security_updates_until ?? 'unknown'],
      ['Sources', String(d.sources.length)],
    ]),
  ]);
  cell.append(hit);
  return cell;
}

function renderDevices(): void {
  const query = normalizeModel($<HTMLInputElement>('search').value);
  const matches = devices.filter(
    (d) =>
      !query ||
      normalizeModel(`${d.manufacturer} ${d.name}`).includes(query) ||
      d.model_codes.some((code) => normalizeModel(code).includes(query)),
  );

  $('device-rows').replaceChildren(
    ...matches.slice(0, MAX_ROWS).map((d) => {
      const v = verdict(d);
      return h(
        'tr',
        {},
        h('td', {}, h('span', { class: 'device-name' }, d.name, h('span', { class: 'device-mfr' }, d.manufacturer))),
        h('td', {}, h('div', { class: 'codes' }, ...d.model_codes.map((code) => h('code', {}, code)))),
        h('td', { class: 'num' }, d.release_date ?? '–'),
        h('td', {}, ceilingCell(d)),
        h('td', {}, h('span', { class: `status ${v.kind}` }, v.label)),
        h(
          'td',
          {},
          h('a', { class: 'edit', href: `${REPO}/edit/main/data/devices/${d.id}.yaml`, title: 'Edit on GitHub' }, 'Edit'),
        ),
      );
    }),
  );
  $('no-match').hidden = matches.length > 0;
  const more = $('more-rows');
  more.hidden = matches.length <= MAX_ROWS;
  more.textContent = `Showing ${MAX_ROWS} of ${fmt.format(matches.length)} devices. Search a name or model code to find others.`;

  const counts = { good: 0, critical: 0, unknown: 0, none: 0 };
  for (const d of devices) counts[verdict(d).kind]++;
  $('drop-hint').textContent =
    `${counts.good} device(s) can update, ${counts.critical} stuck, ${counts.unknown} unknown, ` +
    `${counts.none} not affected.`;
}

// ---------------------------------------------------------------------------
// Impact report

/** Reads the header row with the same separator as parseUsageCsv. */
function readHeaders(text: string): string[] {
  const line = text.replace(/^\uFEFF/, '').split(/\r?\n/).find((l) => l.trim()) ?? '';
  return line.split(detectDelimiter(text)).map((c) => c.trim().replace(/^"(.*)"$/, '$1'));
}

function fillColumn(id: string, headers: string[], pattern: RegExp, allowNone: boolean): void {
  const select = $<HTMLSelectElement>(id);
  const options = headers.map((name) => h('option', { value: name }, name));
  if (allowNone) options.unshift(h('option', { value: '' }, 'None: 1 user per row'));
  select.replaceChildren(...options);
  const guess = headers.find((name) => pattern.test(name));
  select.value = guess ?? (allowNone ? '' : (headers[0] ?? ''));
}

function loadUsage(name: string, text: string): void {
  const headers = readHeaders(text);
  usage = { name, text, headers };
  $('file-name').textContent = name;
  fillColumn('col-model', headers, /model/i, false);
  fillColumn('col-os', headers, /(os|android|version)/i, false);
  fillColumn('col-users', headers, /(users?|count|sessions|devices)$/i, true);
  $('columns').hidden = false;
  renderReport();
}

function bucketTable(title: string, explain: string, kind: string, bucket: Bucket, affected: number): HTMLElement {
  const rows = bucket.models.slice(0, TOP_MODELS).map((m) =>
    h(
      'tr',
      {},
      h('td', {}, h('code', {}, m.model), m.device && h('span', { class: 'device-mfr' }, m.device.name)),
      h('td', { class: 'num' }, m.device?.max_os != null ? String(m.device.max_os) : '–'),
      h('td', { class: 'num' }, fmt.format(m.users)),
    ),
  );
  const rest = bucket.models.length - TOP_MODELS;
  return h(
    'div',
    { class: 'bucket' },
    h('h3', {}, h('span', { class: `status ${kind}` }, `${title} · ${fmt.format(bucket.users)} (${share(bucket.users, affected)})`)),
    h('p', { class: 'explain' }, explain),
    bucket.models.length
      ? h(
          'table',
          {},
          h(
            'thead',
            {},
            h('tr', {}, h('th', {}, 'Model'), h('th', { class: 'num' }, 'Ceiling'), h('th', { class: 'num' }, 'Users')),
          ),
          h('tbody', {}, ...rows),
        )
      : h('p', { class: 'more' }, 'Nobody.'),
    rest > 0 && h('p', { class: 'more' }, `+ ${rest} more model(s)`),
  );
}

function splitBar(report: ImpactReport): HTMLElement {
  const parts = [
    { kind: 'good', name: 'Can update', bucket: report.upgradable },
    { kind: 'critical', name: 'Stuck', bucket: report.stuck },
    { kind: 'unknown', name: 'Unknown', bucket: report.unknown },
  ];
  const bar = h('div', { class: 'split', role: 'img' });
  bar.setAttribute(
    'aria-label',
    parts.map((p) => `${p.name}: ${fmt.format(p.bucket.users)} (${share(p.bucket.users, report.affectedUsers)})`).join(', '),
  );
  for (const p of parts) {
    if (!p.bucket.users) continue;
    const ratio = p.bucket.users / report.affectedUsers;
    // Print the share inside the block only when it fits (~48px for "99.9%").
    const block = h('div', { class: p.kind, style: `flex:${ratio} 1 0` }, ratio >= 0.08 ? pct.format(ratio) : '');
    attachTooltip(block, () => [
      h('strong', {}, p.name),
      details([
        ['Users', fmt.format(p.bucket.users)],
        ['Share of affected', share(p.bucket.users, report.affectedUsers)],
        ['Models', String(p.bucket.models.length)],
      ]),
    ]);
    bar.append(block);
  }
  return bar;
}

function renderReport(): void {
  const error = $('error');
  const out = $('report');
  if (!usage) return;

  let rows: UsageRow[];
  try {
    rows = parseUsageCsv(usage.text, {
      model: $<HTMLSelectElement>('col-model').value,
      os: $<HTMLSelectElement>('col-os').value,
      users: $<HTMLSelectElement>('col-users').value,
    });
  } catch (e) {
    error.textContent = (e as Error).message;
    error.hidden = false;
    out.hidden = true;
    return;
  }
  error.hidden = true;

  const r = analyzeImpact(rows, devices, dropUpTo);
  const tile = (kind: string, label: string, users: number) =>
    h(
      'div',
      { class: 'tile' },
      h('dt', {}, h('span', { class: `status ${kind}` }, label)),
      h('dd', {}, fmt.format(users), h('span', { class: 'sub' }, `${share(users, r.affectedUsers)} of affected users`)),
    );

  out.replaceChildren(
    h(
      'p',
      { class: 'headline' },
      h('strong', {}, fmt.format(r.affectedUsers)),
      ` of ${fmt.format(r.totalUsers)} users (${share(r.affectedUsers, r.totalUsers)}) are on Android ${dropUpTo} or lower.`,
    ),
    r.affectedUsers
      ? h(
          'div',
          {},
          h(
            'dl',
            { class: 'tiles' },
            tile('good', 'Can update', r.upgradable.users),
            tile('critical', 'Stuck', r.stuck.users),
            tile('unknown', 'Unknown', r.unknown.users),
          ),
          splitBar(r),
          h(
            'ul',
            { class: 'legend' },
            h('li', {}, h('span', { class: 'key key-good' }), 'Can update'),
            h('li', {}, h('span', { class: 'key key-critical' }), 'Stuck'),
            h('li', {}, h('span', { class: 'key key-unknown' }), 'Unknown'),
          ),
          h(
            'div',
            { class: 'buckets' },
            bucketTable('Can update', `Their device gets Android ${dropUpTo + 1} or later.`, 'good', r.upgradable, r.affectedUsers),
            bucketTable('Stuck', `Their device never gets past Android ${dropUpTo}.`, 'critical', r.stuck, r.affectedUsers),
            bucketTable('Unknown', 'Model missing from the database, or ceiling unknown.', 'unknown', r.unknown, r.affectedUsers),
          ),
        )
      : h('p', { class: 'muted' }, 'Nobody is affected.'),
    r.ignoredRows > 0 ? h('p', { class: 'muted' }, `${r.ignoredRows} row(s) ignored: OS version not readable.`) : '',
  );
  out.hidden = false;
}

// ---------------------------------------------------------------------------
// Wiring

function render(): void {
  renderAxis();
  renderDevices();
  renderReport();
}

async function readFile(file: File): Promise<void> {
  loadUsage(file.name, await file.text());
}

async function main(): Promise<void> {
  const response = await fetch('devices.json');
  // Most useful first: devices with a known max OS, newest releases first.
  devices = ((await response.json()) as Device[]).sort(
    (a, b) =>
      Number(b.max_os != null) - Number(a.max_os != null) ||
      (b.release_date ?? '').localeCompare(a.release_date ?? '') ||
      a.id.localeCompare(b.id),
  );

  const versions = devices.flatMap((d) => [d.launch_os, d.max_os]).filter((v): v is number => v != null);
  // Start at Android 4: older devices are rare and would squeeze the axis (their bars start at the edge).
  scale = { lo: Math.max(4, Math.min(DEFAULT_DROP, ...versions) - 2), hi: Math.max(DEFAULT_DROP, ...versions) + 1 };

  renderStats();
  renderDropSelect();
  render();

  $<HTMLSelectElement>('drop').addEventListener('change', (e) => {
    dropUpTo = Number((e.target as HTMLSelectElement).value);
    render();
  });
  $('search').addEventListener('input', renderDevices);
  $('columns').addEventListener('change', renderReport);

  $<HTMLInputElement>('file').addEventListener('change', (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (file) void readFile(file);
  });
  $('sample').addEventListener('click', async () => {
    loadUsage('sample.csv', await (await fetch('sample.csv')).text());
  });

  const zone = $('dropzone');
  zone.addEventListener('dragover', (e) => {
    e.preventDefault();
    zone.classList.add('over');
  });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    zone.classList.remove('over');
    const file = e.dataTransfer?.files[0];
    if (file) void readFile(file);
  });
}

main().catch((e: unknown) => {
  const error = $('error');
  error.textContent = `Could not load devices.json: ${(e as Error).message}`;
  error.hidden = false;
});
