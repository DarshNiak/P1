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
export interface SyncAck { id: string; updatedAt: string; ut: string; /** the version pushed: the new base if a newer change stays queued */ record?: AnyRecord }
export type SnapshotInfo = Omit<Snapshot, 'records'>;

export interface Backend {
  loadAll(): Promise<AnyRecord[]>;
  /** Store records and queue them for sync, in one transaction. `prev`: the versions they replace; for a record known
   *  to the cloud that is not queued yet, the previous version is kept as the merge base (field-level merge). */
  putMany(records: AnyRecord[], prev?: Map<string, AnyRecord>): Promise<void>;
  /** Merge bases: record id → the last version both this device and the cloud had. */
  syncBases(): Promise<Map<string, AnyRecord>>;
  /** Remove every record (and the outbox). */
  clearRecords(): Promise<void>;
  getMeta<T = unknown>(key: string): Promise<T | undefined>;
  setMeta(key: string, value: unknown): Promise<void>;
  /** Record ids changed since the last successful sync push. */
  outbox(): Promise<string[]>;
  /** Outbox entries: record id → the updatedAt it had when queued. */
  outboxEntries(): Promise<[string, string][]>;
  /** Queue every stored record for the next push (first device to turn sync on). */
  markAllPending(): Promise<void>;
  /** After a push: remember each record's cloud updateTime and drop it from the outbox if it did not change since. */
  ackOutbox(acks: SyncAck[]): Promise<void>;
  /** Store records that came from the cloud (not queued for push), remember their cloud updateTime, drop ids from the outbox. */
  applyRemote(records: AnyRecord[], known: [string, string][], dropOutbox: string[]): Promise<void>;
  /** Record id → cloud updateTime last seen for it. */
  syncKnown(): Promise<Map<string, string>>;
  /** Forget all cloud bookkeeping (sign out, different account). */
  clearSyncState(): Promise<void>;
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
  out = new Map<string, string>();
  known = new Map<string, string>();
  bases = new Map<string, AnyRecord>();
  snaps = new Map<string, Snapshot>();
  async loadAll() { return [...this.records.values()].map(clone); }
  async putMany(rs: AnyRecord[], prev?: Map<string, AnyRecord>) {
    for (const r of rs) {
      const p = prev?.get(r.id);
      if (p && !this.out.has(r.id) && this.known.has(r.id)) this.bases.set(r.id, clone(p));
      this.records.set(r.id, clone(r)); this.out.set(r.id, r.updatedAt);
    }
  }
  async syncBases() { return new Map([...this.bases].map(([k, v]) => [k, clone(v)])); }
  async clearRecords() { this.records.clear(); this.out.clear(); this.bases.clear(); }
  async getMeta<T>(k: string) { return clone(this.meta.get(k)) as T | undefined; }
  async setMeta(k: string, v: unknown) { this.meta.set(k, clone(v)); }
  async outbox() { return [...this.out.keys()]; }
  async outboxEntries() { return [...this.out.entries()]; }
  async markAllPending() { for (const r of this.records.values()) this.out.set(r.id, r.updatedAt); }
  async ackOutbox(acks: SyncAck[]) {
    for (const a of acks) {
      this.known.set(a.id, a.ut);
      if (this.out.get(a.id) === a.updatedAt) { this.out.delete(a.id); this.bases.delete(a.id); } else if (a.record) this.bases.set(a.id, clone(a.record));
    }
  }
  async applyRemote(rs: AnyRecord[], known: [string, string][], drop: string[]) {
    for (const r of rs) this.records.set(r.id, clone(r));
    for (const [id, ut] of known) this.known.set(id, ut);
    for (const id of drop) { this.out.delete(id); this.bases.delete(id); }
  }
  async syncKnown() { return new Map(this.known); }
  async clearSyncState() { this.known.clear(); this.bases.clear(); }
  async listSnapshots() { return [...this.snaps.values()].map(({ records: _r, ...info }) => info).sort((a, b) => b.createdAt.localeCompare(a.createdAt)); }
  async getSnapshot(id: string) { const s = this.snaps.get(id); return s ? clone(s) : undefined; }
  async putSnapshot(s: Snapshot) { this.snaps.set(s.id, clone(s)); }
  async deleteSnapshot(id: string) { this.snaps.delete(id); }
  async destroy() { this.records.clear(); this.meta.clear(); this.out.clear(); this.known.clear(); this.bases.clear(); this.snaps.clear(); }
}
