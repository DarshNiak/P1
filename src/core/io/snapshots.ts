// Local snapshots (PRD EXP-04): one copy of all records per day when data changed (kept 14),
// plus safety copies before an import, restore or erase. They live only on this device.
import { DEFAULTS, SCHEMA_VERSION } from '../../config';
import { sha256Hex } from '../crypto/crypto';
import { todayISO } from '../dates';
import type { Backend, Snapshot } from '../db/backend';
import type { AnyRecord } from '../model/types';

async function checksum(records: AnyRecord[]) {
  return sha256Hex(JSON.stringify([...records].sort((a, b) => a.id.localeCompare(b.id))));
}

/** Take today's snapshot if there is none yet and data changed since the newest one. Returns the id or null. */
export async function dailySnapshot(backend: Backend, records: AnyRecord[], now = new Date(), keep = DEFAULTS.snapshotsKept): Promise<string | null> {
  if (!records.some(r => !r.deletedAt)) return null;
  const id = todayISO(now);
  const list = await backend.listSnapshots();
  if (list.some(s => s.id === id)) return null;
  const sum = await checksum(records);
  if (list[0]?.checksum === sum) return null;
  await backend.putSnapshot({ id, createdAt: now.toISOString(), reason: 'daily', count: records.filter(r => !r.deletedAt).length, checksum: sum, schemaVersion: SCHEMA_VERSION, records });
  await prune(backend, keep);
  return id;
}

/** A safety copy before something that replaces data. */
export async function safetySnapshot(backend: Backend, records: AnyRecord[], reason: Snapshot['reason'], now = new Date(), keep = DEFAULTS.snapshotsKept): Promise<string | null> {
  if (!records.some(r => !r.deletedAt)) return null;
  const id = `${reason}-${now.toISOString()}`;
  await backend.putSnapshot({ id, createdAt: now.toISOString(), reason, count: records.filter(r => !r.deletedAt).length, checksum: await checksum(records), schemaVersion: SCHEMA_VERSION, records });
  await prune(backend, keep);
  return id;
}

async function prune(backend: Backend, keep: number) {
  const list = await backend.listSnapshots(); // newest first
  for (const s of list.slice(keep)) await backend.deleteSnapshot(s.id);
}
