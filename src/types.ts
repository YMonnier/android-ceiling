export type MaxOsStatus = 'final' | 'promised' | 'unknown';

export interface Source {
  url: string;
  fields?: string[];
  /** YYYY-MM-DD */
  checked: string;
}

/** Shape of a `data/devices/<manufacturer>/<slug>.yaml` file. */
export interface DeviceFile {
  manufacturer: string;
  name: string;
  /** Build.MODEL values, e.g. SM-G991B */
  model_codes: string[];
  /** YYYY-MM */
  release_date?: string | null;
  launch_os?: number | null;
  max_os?: number | null;
  max_os_status: MaxOsStatus;
  os_updates_until?: string | null;
  security_updates_until?: string | null;
  notes?: string | null;
  sources: Source[];
}

export interface Device extends DeviceFile {
  /** `<manufacturer>/<slug>`, derived from the file path. */
  id: string;
}
