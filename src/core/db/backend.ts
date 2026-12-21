// Storage behind the repository. The app uses IndexedDB; tests use the in-memory one.
import type { AnyRecord } from '../model/types';

export interface Snapshot {
  /** 'YYYY-MM-DD' for daily snapshots, 'before-<what>-<time>' for safety copies */
  id: string;
  createdAt: string;
  reason: 'daily' | 'before-import' | 'before-restore' | 'before-erase';
  count: number;
  checksum: string;
  schemaVersion: number;
  records: AnyRecord[];
}
export type SnapshotInfo = Omit<Snapshot, 'records'>;

export interface Backend {
  loadAll(): Promise<AnyRecord[]>;
  /** Store records and queue them for sync, in one transaction. */
  putMany(records: AnyRecord[]): Promise<void>;
  /** Remove every record (and the outbox). */
  clearRecords(): Promise<void>;
  getMeta<T = unknown>(key: string): Promise<T | undefined>;
  setMeta(key: string, value: unknown): Promise<void>;
  /** Record ids changed since the last successful sync push (used from M2). */
  outbox(): Promise<string[]>;
  listSnapshots(): Promise<SnapshotInfo[]>;
  getSnapshot(id: string): Promise<Snapshot | undefined>;
  putSnapshot(s: Snapshot): Promise<void>;
  deleteSnapshot(id: string): Promise<void>;
  /** Wipe everything on this device. */
  destroy(): Promise<void>;
}

const clone = <T>(x: T): T => structuredClone(x);

export class MemoryBackend implements Backend {
  records = new Map<string, AnyRecord>();
  meta = new Map<string, unknown>();
  out = new Set<string>();
  snaps = new Map<string, Snapshot>();
  async loadAll() { return [...this.records.values()].map(clone); }
  async putMany(rs: AnyRecord[]) { for (const r of rs) { this.records.set(r.id, clone(r)); this.out.add(r.id); } }
  async clearRecords() { this.records.clear(); this.out.clear(); }
  async getMeta<T>(k: string) { return clone(this.meta.get(k)) as T | undefined; }
  async setMeta(k: string, v: unknown) { this.meta.set(k, clone(v)); }
  async outbox() { return [...this.out]; }
  async listSnapshots() { return [...this.snaps.values()].map(({ records: _r, ...info }) => info).sort((a, b) => b.createdAt.localeCompare(a.createdAt)); }
  async getSnapshot(id: string) { const s = this.snaps.get(id); return s ? clone(s) : undefined; }
  async putSnapshot(s: Snapshot) { this.snaps.set(s.id, clone(s)); }
  async deleteSnapshot(id: string) { this.snaps.delete(id); }
  async destroy() { this.records.clear(); this.meta.clear(); this.out.clear(); this.snaps.clear(); }
}
