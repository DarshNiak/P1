// A tiny IndexedDB wrapper (no library). Stores:
//   records   — every record, keyed by id
//   outbox    — ids changed since the last sync push (consumed by cloud sync, M2)
//   sync      — record id → cloud updateTime last seen (v2, cloud sync)
//   base      — record id → the last version both this device and the cloud had, while a change is queued (v3, merge)
//   meta      — small device values (last export, last pull, …)
//   snapshots — daily local copies of all records (kept 14) and safety copies before imports
import type { AnyRecord } from '../model/types';
import type { Backend, Snapshot, SnapshotInfo, SyncAck } from './backend';

const DB_VERSION = 3;

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}
function done(tx: IDBTransaction): Promise<void> {
  return new Promise((res, rej) => {
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
    tx.onabort = () => rej(tx.error ?? new Error('Transaction aborted'));
  });
}

export function openDB(name: string, factory: IDBFactory = indexedDB): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = factory.open(name, DB_VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('records')) db.createObjectStore('records', { keyPath: 'id' }).createIndex('type', 'type');
      if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox');
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
      if (!db.objectStoreNames.contains('sync')) db.createObjectStore('sync');
      if (!db.objectStoreNames.contains('base')) db.createObjectStore('base');
      if (!db.objectStoreNames.contains('snapshots')) db.createObjectStore('snapshots', { keyPath: 'id' });
    };
    // a newer version opened in another tab: let it upgrade (this tab reloads on its next use)
    r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); res(r.result); };
    r.onerror = () => rej(r.error);
    r.onblocked = () => rej(new Error('The database is open in another tab with an older version. Close other tabs and reload.'));
  });
}

export class IdbBackend implements Backend {
  constructor(private db: IDBDatabase, private factory: IDBFactory = indexedDB) {}

  static async open(name: string, factory: IDBFactory = indexedDB) { return new IdbBackend(await openDB(name, factory), factory); }

  async loadAll(): Promise<AnyRecord[]> {
    return req(this.db.transaction('records').objectStore('records').getAll());
  }
  async putMany(records: AnyRecord[], prev?: Map<string, AnyRecord>): Promise<void> {
    if (!records.length) return;
    const tx = this.db.transaction(['records', 'outbox', 'sync', 'base'], 'readwrite');
    const rs = tx.objectStore('records'), ob = tx.objectStore('outbox'), sy = tx.objectStore('sync'), bs = tx.objectStore('base');
    for (const r of records) {
      const p = prev?.get(r.id);
      if (p) {
        // first local change since the last sync of a record the cloud knows: keep that version as the merge base
        const q = ob.getKey(r.id), k = sy.getKey(r.id);
        q.onsuccess = () => { k.onsuccess = () => { if (q.result === undefined && k.result !== undefined) bs.put(p, r.id); ob.put(r.updatedAt, r.id); }; };
      } else ob.put(r.updatedAt, r.id);
      rs.put(r);
    }
    await done(tx);
  }
  async syncBases(): Promise<Map<string, AnyRecord>> {
    const st = this.db.transaction('base').objectStore('base');
    const [keys, vals] = await Promise.all([req(st.getAllKeys()), req(st.getAll())]);
    return new Map(keys.map((k, i) => [String(k), vals[i] as AnyRecord]));
  }
  async clearRecords(): Promise<void> {
    const tx = this.db.transaction(['records', 'outbox', 'base'], 'readwrite');
    tx.objectStore('records').clear(); tx.objectStore('outbox').clear(); tx.objectStore('base').clear();
    await done(tx);
  }
  async getMeta<T>(key: string): Promise<T | undefined> {
    return req(this.db.transaction('meta').objectStore('meta').get(key));
  }
  async setMeta(key: string, value: unknown): Promise<void> {
    const tx = this.db.transaction('meta', 'readwrite');
    tx.objectStore('meta').put(value, key);
    await done(tx);
  }
  async outbox(): Promise<string[]> {
    return (await req(this.db.transaction('outbox').objectStore('outbox').getAllKeys())) as string[];
  }
  async outboxEntries(): Promise<[string, string][]> {
    const tx = this.db.transaction('outbox'), st = tx.objectStore('outbox');
    const [keys, vals] = await Promise.all([req(st.getAllKeys()), req(st.getAll())]);
    return keys.map((k, i) => [String(k), String(vals[i])]);
  }
  async markAllPending(): Promise<void> {
    const all = await this.loadAll();
    const tx = this.db.transaction('outbox', 'readwrite'), ob = tx.objectStore('outbox');
    for (const r of all) ob.put(r.updatedAt, r.id);
    await done(tx);
  }
  async ackOutbox(acks: SyncAck[]): Promise<void> {
    if (!acks.length) return;
    const tx = this.db.transaction(['outbox', 'sync', 'base'], 'readwrite');
    const ob = tx.objectStore('outbox'), sy = tx.objectStore('sync'), bs = tx.objectStore('base');
    for (const a of acks) {
      sy.put(a.ut, a.id);
      const g = ob.get(a.id);
      g.onsuccess = () => { if (g.result === a.updatedAt) { ob.delete(a.id); bs.delete(a.id); } else if (a.record) bs.put(a.record, a.id); };
    }
    await done(tx);
  }
  async applyRemote(records: AnyRecord[], known: [string, string][], dropOutbox: string[]): Promise<void> {
    const tx = this.db.transaction(['records', 'outbox', 'sync', 'base'], 'readwrite');
    const rs = tx.objectStore('records'), ob = tx.objectStore('outbox'), sy = tx.objectStore('sync'), bs = tx.objectStore('base');
    for (const r of records) rs.put(r);
    for (const [id, ut] of known) sy.put(ut, id);
    for (const id of dropOutbox) { ob.delete(id); bs.delete(id); }
    await done(tx);
  }
  async syncKnown(): Promise<Map<string, string>> {
    const st = this.db.transaction('sync').objectStore('sync');
    const [keys, vals] = await Promise.all([req(st.getAllKeys()), req(st.getAll())]);
    return new Map(keys.map((k, i) => [String(k), String(vals[i])]));
  }
  async clearSyncState(): Promise<void> {
    const tx = this.db.transaction(['sync', 'base'], 'readwrite');
    tx.objectStore('sync').clear(); tx.objectStore('base').clear();
    await done(tx);
  }
  async listSnapshots(): Promise<SnapshotInfo[]> {
    const all: Snapshot[] = await req(this.db.transaction('snapshots').objectStore('snapshots').getAll());
    return all.map(({ records: _r, ...info }) => info).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  async getSnapshot(id: string): Promise<Snapshot | undefined> {
    return req(this.db.transaction('snapshots').objectStore('snapshots').get(id));
  }
  async putSnapshot(s: Snapshot): Promise<void> {
    const tx = this.db.transaction('snapshots', 'readwrite');
    tx.objectStore('snapshots').put(s);
    await done(tx);
  }
  async deleteSnapshot(id: string): Promise<void> {
    const tx = this.db.transaction('snapshots', 'readwrite');
    tx.objectStore('snapshots').delete(id);
    await done(tx);
  }
  async destroy(): Promise<void> {
    const name = this.db.name;
    this.db.close();
    await new Promise<void>((res, rej) => {
      const r = this.factory.deleteDatabase(name);
      r.onsuccess = () => res(); r.onerror = () => rej(r.error); r.onblocked = () => res();
    });
  }
}
