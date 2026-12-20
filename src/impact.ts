import { normalizeModel } from './models.ts';
import type { Device } from './types.ts';

/** One line of an analytics export: N users on model M running Android V. */
export interface UsageRow {
  model: string;
  os: string;
  users: number;
}

export interface ModelImpact {
  model: string;
  users: number;
  device?: Pick<Device, 'id' | 'name' | 'max_os' | 'max_os_status'>;
}

export interface Bucket {
  users: number;
  /** Sorted by users, descending. */
  models: ModelImpact[];
}

export interface ImpactReport {
  /** Support is dropped for Android <= dropUpTo. */
  dropUpTo: number;
  totalUsers: number;
  affectedUsers: number;
  /** Device can reach Android > dropUpTo: users can update. */
  upgradable: Bucket;
  /** Device ceiling (final or promised max OS) is <= dropUpTo: users are stuck. */
  stuck: Bucket;
  /** Model missing from the database, max OS unknown, or only known to be <= dropUpTo so far. */
  unknown: Bucket;
  /** Rows whose OS version could not be parsed. */
  ignoredRows: number;
}

/** "11", "11.0.1", "Android 11" -> 11. */
export function parseMajor(os: string): number | null {
  const match = /(\d+)/.exec(os);
  return match ? Number(match[1]) : null;
}

function toBucket(byModel: Map<string, ModelImpact>): Bucket {
  const models = [...byModel.values()].sort((a, b) => b.users - a.users);
  return { users: models.reduce((sum, m) => sum + m.users, 0), models };
}

export function analyzeImpact(rows: UsageRow[], devices: Device[], dropUpTo: number): ImpactReport {
  const index = new Map<string, Device>();
  for (const d of devices) for (const code of d.model_codes) index.set(normalizeModel(code), d);

  const buckets = { upgradable: new Map(), stuck: new Map(), unknown: new Map() } satisfies Record<
    string,
    Map<string, ModelImpact>
  >;
  let totalUsers = 0;
  let ignoredRows = 0;

  for (const row of rows) {
    const os = parseMajor(row.os);
    if (os === null) {
      ignoredRows++;
      continue;
    }
    totalUsers += row.users;
    if (os > dropUpTo) continue;

    const key = normalizeModel(row.model);
    const device = index.get(key);
    // With status `unknown`, max_os is only a lower bound (latest version known so far):
    // above X the user can update, at or below X we can't tell.
    const bucket =
      device?.max_os == null
        ? buckets.unknown
        : device.max_os > dropUpTo
          ? buckets.upgradable
          : device.max_os_status === 'unknown'
            ? buckets.unknown
            : buckets.stuck;

    const entry = bucket.get(key) ?? {
      model: row.model.trim(),
      users: 0,
      ...(device && {
        device: { id: device.id, name: device.name, max_os: device.max_os, max_os_status: device.max_os_status },
      }),
    };
    entry.users += row.users;
    bucket.set(key, entry);
  }

  const upgradable = toBucket(buckets.upgradable);
  const stuck = toBucket(buckets.stuck);
  const unknown = toBucket(buckets.unknown);

  return {
    dropUpTo,
    totalUsers,
    affectedUsers: upgradable.users + stuck.users + unknown.users,
    upgradable,
    stuck,
    unknown,
    ignoredRows,
  };
}
