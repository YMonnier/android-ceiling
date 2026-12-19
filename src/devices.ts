import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { Ajv } from 'ajv';
import { parse } from 'yaml';
import schema from '../schema/device.schema.json' with { type: 'json' };
import type { Device, DeviceFile } from './types.ts';

export const DEVICES_DIR = new URL('../data/devices/', import.meta.url).pathname;

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const validate = new Ajv({ allErrors: true }).compile<DeviceFile>(schema);

export interface LoadResult {
  devices: Device[];
  errors: string[];
}

function yamlFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && e.name.endsWith('.yaml'))
    .map((e) => join(e.parentPath, e.name))
    .sort();
}

/** Normalizes a Build.MODEL value for lookups. */
export function normalizeModel(model: string): string {
  return model.trim().toUpperCase();
}

/** Reads, validates and cross-checks every device file. */
export function loadDevices(dir: string = DEVICES_DIR): LoadResult {
  const devices: Device[] = [];
  const errors: string[] = [];
  const owners = new Map<string, string>();

  for (const file of yamlFiles(dir)) {
    const id = relative(dir, file).slice(0, -'.yaml'.length).split(sep).join('/');
    const fail = (msg: string) => errors.push(`${id}: ${msg}`);

    if (id.split('/').length !== 2 || !id.split('/').every((s) => SLUG.test(s))) {
      fail('path must be data/devices/<manufacturer>/<slug>.yaml in kebab-case');
    }

    let data: unknown;
    try {
      data = parse(readFileSync(file, 'utf8'));
    } catch (e) {
      fail(`invalid YAML: ${(e as Error).message}`);
      continue;
    }

    if (!validate(data)) {
      for (const err of validate.errors ?? []) fail(`${err.instancePath || '/'} ${err.message}`);
      continue;
    }

    if (data.launch_os != null && data.max_os != null && data.max_os < data.launch_os) {
      fail(`max_os (${data.max_os}) is lower than launch_os (${data.launch_os})`);
    }

    for (const code of data.model_codes) {
      const key = normalizeModel(code);
      const owner = owners.get(key);
      if (owner) fail(`model code "${code}" already used by ${owner}`);
      else owners.set(key, id);
    }

    devices.push({ id, ...data });
  }

  return { devices, errors };
}
