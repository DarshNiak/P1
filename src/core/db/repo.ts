// The repository: every record in memory (fast, synchronous reads for the UI) backed by storage.
// Writes go to storage first and only then to memory, so nothing the UI shows is unsaved.
// `rev` is a signal: components that read lists re-render when any record changes.
import { signal } from '@preact/signals';
import { SCHEMA_VERSION } from '../../config';
import { migrateRecords } from '../model/migrate';
import type { AnyRecord, RecordOf, RecordType } from '../model/types';
import type { Backend } from './backend';

export class Repo {
  private map = new Map<string, AnyRecord>();
  private cache = new Map<string, { rev: number; list: AnyRecord[] }>();
  readonly rev = signal(0);
  /** Called after every local write (commands, imports): the sync engine schedules a push. */
  onLocalWrite: (() => void) | null = null;

  constructor(readonly backend: Backend) {}

  /** Load from storage, migrating stored records to the current schema if needed. */
  async load(): Promise<void> {
    let records = await this.backend.loadAll();
    const stored = (await this.backend.getMeta<number>('schemaVersion')) ?? (records.length ? 1 : SCHEMA_VERSION);
    if (stored !== SCHEMA_VERSION) {
      records = migrateRecords(records, stored); // throws for data from a newer app
      await this.backend.putMany(records);
    }
    await this.backend.setMeta('schemaVersion', SCHEMA_VERSION);
    this.map = new Map(records.map(r => [r.id, r]));
    this.bump();
  }

  private bump() { this.cache.clear(); this.rev.value++; }

  /** Any record by id, tombstones included. Reading it subscribes the caller to changes. */
  get(id: string): AnyRecord | undefined { void this.rev.value; return this.map.get(id); }

  /** A live (not deleted) record of the given type. */
  find<T extends RecordType>(type: T, id: string | undefined): RecordOf<T> | undefined {
    if (!id) return undefined;
    const r = this.get(id);
    return r && r.type === type && !r.deletedAt ? (r as RecordOf<T>) : undefined;
  }

  /** All live records of a type (cached until the next change). */
  list<T extends RecordType>(type: T): RecordOf<T>[] {
    const rev = this.rev.value;
    const hit = this.cache.get(type);
    if (hit && hit.rev === rev) return hit.list as RecordOf<T>[];
    const list = [...this.map.values()].filter(r => r.type === type && !r.deletedAt);
    this.cache.set(type, { rev, list });
    return list as RecordOf<T>[];
  }

  /** Every record, tombstones included (exports, snapshots, sync). */
  all(): AnyRecord[] { void this.rev.value; return [...this.map.values()]; }

  /** Number of live records. */
  liveCount(): number { return this.all().filter(r => !r.deletedAt).length; }

  async write(records: AnyRecord[]): Promise<void> {
    if (!records.length) return;
    const prev = new Map(records.flatMap(r => { const p = this.map.get(r.id); return p ? [[r.id, p] as [string, AnyRecord]] : []; }));
    await this.backend.putMany(records, prev);
    for (const r of records) this.map.set(r.id, r);
    this.bump();
    this.onLocalWrite?.();
  }

  /** Store records that came from the cloud: not queued for push. */
  async applyRemote(records: AnyRecord[], known: [string, string][], dropOutbox: string[]): Promise<void> {
    await this.backend.applyRemote(records, known, dropOutbox);
    for (const r of records) this.map.set(r.id, r);
    if (records.length) this.bump();
  }

  /** Replace everything (restore). Storage is cleared and refilled first. */
  async replaceAll(records: AnyRecord[]): Promise<void> {
    await this.backend.clearRecords();
    await this.backend.putMany(records);
    this.map = new Map(records.map(r => [r.id, r]));
    this.bump();
    this.onLocalWrite?.();
  }
}
