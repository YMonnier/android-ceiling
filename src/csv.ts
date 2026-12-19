import { parse } from 'csv-parse/sync';
import type { UsageRow } from './impact.ts';

export interface CsvColumns {
  model: string;
  os: string;
  /** When absent from the file, each row counts as one user. */
  users: string;
}

export const DEFAULT_COLUMNS: CsvColumns = { model: 'model', os: 'os_version', users: 'users' };

const DELIMITERS = [',', ';', '\t'];

/**
 * Picks the separator used in the header row: the one that splits it into the most columns.
 * A file uses a single separator, so values like `35;36;37` stay intact in a comma-separated file.
 */
export function detectDelimiter(content: string): string {
  const header = content.replace(/^\uFEFF/, '').split(/\r?\n/).find((line) => line.trim()) ?? '';
  return DELIMITERS.reduce((best, d) => (header.split(d).length > header.split(best).length ? d : best));
}

/** Parses an analytics export (comma, semicolon or tab separated, with a header row). */
export function parseUsageCsv(content: string, columns: CsvColumns = DEFAULT_COLUMNS): UsageRow[] {
  const records: Record<string, string>[] = parse(content, {
    columns: true,
    bom: true,
    trim: true,
    skip_empty_lines: true,
    delimiter: detectDelimiter(content),
  });
  if (records.length === 0) return [];

  const header = Object.keys(records[0]);
  for (const col of [columns.model, columns.os]) {
    if (!header.includes(col)) {
      throw new Error(`Column "${col}" not found. Available columns: ${header.join(', ')}`);
    }
  }
  const hasUsers = header.includes(columns.users);

  return records.map((r, i) => {
    const users = hasUsers ? Number(r[columns.users].replace(/[\s']/g, '')) : 1;
    if (!Number.isFinite(users)) throw new Error(`Line ${i + 2}: invalid users value "${r[columns.users]}"`);
    return { model: r[columns.model], os: r[columns.os], users };
  });
}
