// A tiny IndexedDB wrapper (no library). Stores:
//   records   — every record, keyed by id
//   outbox    — ids changed since the last sync push (consumed by cloud sync, M2)
//   meta      — small device values (last export, last pull, …)
//   snapshots — daily local copies of all records (kept 14) and safety copies before imports
import type { AnyRecord } from '../model/types';
import type { Backend, Snapshot, SnapshotInfo } from './backend';

const DB_VERSION = 1;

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
      if (!db.objectStoreNames.contains('snapshots')) db.createObjectStore('snapshots', { keyPath: 'id' });
    };
    r.onsuccess = () => res(r.result);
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
  async putMany(records: AnyRecord[]): Promise<void> {
    if (!records.length) return;
    const tx = this.db.transaction(['records', 'outbox'], 'readwrite');
    const rs = tx.objectStore('records'), ob = tx.objectStore('outbox');
    for (const r of records) { rs.put(r); ob.put(r.updatedAt, r.id); }
    await done(tx);
  }
  async clearRecords(): Promise<void> {
    const tx = this.db.transaction(['records', 'outbox'], 'readwrite');
    tx.objectStore('records').clear(); tx.objectStore('outbox').clear();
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
