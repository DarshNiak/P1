// Schema migrations: one pure function per step (vN → vN+1), run on load, on import and (from M2) on sync pull.
// To change the stored format: bump SCHEMA_VERSION in src/config.ts and add MIGRATIONS[newVersion].
import { SCHEMA_VERSION } from '../../config';
import type { AnyRecord } from './types';

type Migration = (r: any) => any;

/** MIGRATIONS[n] turns a record of version n−1 into version n. */
export const MIGRATIONS: Record<number, Migration> = {
  // 2: r => ({ ...r, newField: r.newField ?? 'default' }),
};

export function migrateRecords(records: any[], from: number, to = SCHEMA_VERSION): AnyRecord[] {
  if (from > to) throw new Error(`This data was made by a newer version of the app (format ${from}). Update the app first.`);
  let out = records;
  for (let v = from + 1; v <= to; v++) {
    const m = MIGRATIONS[v];
    if (m) out = out.map(m);
  }
  return out as AnyRecord[];
}
