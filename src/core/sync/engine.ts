// The sync engine (PRD §8.3): local first, the cloud holds one encrypted document per record.
//   cloud layout  users/{uid}/r/{id}   { c, iv, rev, del, dev, sv, u }   (u = server time of the write)
//                 users/{uid}/meta/crypto  { salt, iter, check, checkIv }
//   push   outbox → commit (≤ 500, atomic), each write with a precondition on the last cloud updateTime we saw;
//          if one fails the commit is refused: pull (which settles conflicts) and retry, then one by one
//   pull   runQuery ordered by (u, name) from a saved cursor (with a 30 s overlap), decrypt, apply
//   conflicts  a record changed here (still in the outbox) and in the cloud: merged field by field over the last
//              version both had (merge.ts); only when the same field changed on both sides does the cloud version
//              win, with ours kept as a conflicted copy for the Sync center (keep mine / keep theirs).
import { SCHEMA_VERSION } from '../../config';
import type { Backend } from '../db/backend';
import type { Repo } from '../db/repo';
import { migrateRecords } from '../model/migrate';
import type { AnyRecord } from '../model/types';
import { checkRecord, isRecordShape } from '../model/validate';
import { CloudError, fs, read, type FirestoreClient, type FsDoc, type FsWrite } from './firestore';
import { openRecord, sealRecord, type CryptoMeta } from './keys';
import { mergeRecords } from './merge';

export const BATCH = 500;
const OVERLAP_MS = 30_000;

export interface Conflict { id: string; type: string; at: string; mine: AnyRecord; theirs: AnyRecord; /** fields changed on both sides */ fields?: string[] }
export interface Usage { day: string; reads: number; writes: number }
export interface Cursor { u: string; name: string }

export interface SyncResult { pulled: number; pushed: number; conflicts: number; skipped: number; merged: number }

/** How to treat records that exist both here and in the cloud on the first pull after joining. */
export type JoinMode = 'normal' | 'merge-newer';

export class NewerAppError extends Error {
  constructor() { super('Another device saved data with a newer version of the app. Reload this page to update, then sync again.'); this.name = 'NewerAppError'; }
}

export const META = {
  cursor: 'sync.cursor', conflicts: 'sync.conflicts', usage: 'sync.usage', lastSync: 'sync.lastSyncAt', merged: 'sync.merged',
} as const;

export function recordDocFields(sealed: { c: string; iv: string }, r: AnyRecord) {
  return { c: fs.str(sealed.c), iv: fs.str(sealed.iv), rev: fs.int(r.rev), del: fs.bool(!!r.deletedAt), dev: fs.str(r.dev ?? ''), sv: fs.int(SCHEMA_VERSION) };
}

const sameRecord = (a: AnyRecord, b: AnyRecord) => JSON.stringify(a) === JSON.stringify(b);
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export class SyncEngine {
  joinMode: JoinMode = 'normal';

  constructor(
    private repo: Repo,
    private backend: Backend,
    private client: FirestoreClient,
    private key: CryptoKey,
    private uid: string,
    private now: () => number = () => Date.now(),
  ) {}

  private get parent() { return `users/${this.uid}`; }
  private recPath(id: string) { return `${this.parent}/r/${id}`; }

  /** Pull, then push; a rejected precondition means someone else wrote first, so pull and push again (max 3 rounds). */
  async syncOnce(): Promise<SyncResult> {
    const res: SyncResult = { pulled: 0, pushed: 0, conflicts: 0, skipped: 0, merged: 0 };
    for (let round = 0; round < 3; round++) {
      const p = await this.pull();
      res.pulled += p.pulled; res.conflicts += p.conflicts; res.skipped += p.skipped; res.merged += p.merged;
      const q = await this.push(round === 2);
      res.pushed += q.pushed;
      if (!q.retry) break;
    }
    this.joinMode = 'normal';
    await this.backend.setMeta(META.lastSync, new Date(this.now()).toISOString());
    return res;
  }

  // ---------------- pull
  async pull(): Promise<{ pulled: number; conflicts: number; skipped: number; merged: number }> {
    const out = { pulled: 0, conflicts: 0, skipped: 0, merged: 0 };
    let cursor = await this.backend.getMeta<Cursor>(META.cursor);
    let first = true;
    for (let page = 0; page < 200; page++) {
      const q: Record<string, unknown> = {
        from: [{ collectionId: 'r' }],
        orderBy: [{ field: { fieldPath: 'u' }, direction: 'ASCENDING' }, { field: { fieldPath: '__name__' }, direction: 'ASCENDING' }],
        limit: BATCH,
      };
      if (cursor && first) {
        // start a little before the last seen time: a write stamped slightly earlier may have become visible late
        q.startAt = { values: [{ timestampValue: new Date(Date.parse(cursor.u) - OVERLAP_MS).toISOString() }], before: true };
      } else if (cursor) {
        q.startAt = { values: [{ timestampValue: cursor.u }, { referenceValue: cursor.name }], before: false };
      }
      first = false;
      const docs = await this.client.runQuery(this.parent, q);
      await this.count(Math.max(1, docs.length), 0);
      if (docs.length) {
        const r = await this.applyDocs(docs);
        out.pulled += r.applied; out.conflicts += r.conflicts; out.skipped += r.skipped; out.merged += r.merged;
        const last = docs[docs.length - 1];
        const lastU = read.time(last.fields.u);
        if (lastU && (!cursor || lastU > cursor.u || (lastU === cursor.u && last.name > cursor.name))) cursor = { u: lastU, name: last.name };
        await this.backend.setMeta(META.cursor, cursor);
      }
      if (docs.length < BATCH) break;
    }
    return out;
  }

  private async applyDocs(docs: FsDoc[]): Promise<{ applied: number; conflicts: number; skipped: number; merged: number }> {
    const known = await this.backend.syncKnown();
    const pending = new Map(await this.backend.outboxEntries());
    const bases = await this.backend.syncBases();
    const write: AnyRecord[] = [], seen: [string, string][] = [], drop: string[] = [], merged: AnyRecord[] = [];
    const conflicts: Conflict[] = [];
    let skipped = 0;
    for (const d of docs) {
      const id = d.name.split('/').pop()!;
      if (known.get(id) === d.updateTime) continue; // already have exactly this version (often our own write)
      const sv = read.int(d.fields.sv) || 1;
      if (sv > SCHEMA_VERSION) throw new NewerAppError();
      let rec: AnyRecord;
      try {
        rec = await openRecord(this.key, id, read.str(d.fields.c), read.str(d.fields.iv));
        if (sv < SCHEMA_VERSION) rec = migrateRecords([rec], sv)[0];
        if (!isRecordShape(rec) || checkRecord(rec).errors.length) throw new Error('invalid');
      } catch { skipped++; continue; }
      const local = this.repo.get(id);
      seen.push([id, d.updateTime]);
      if (local && sameRecord(local, rec)) { if (pending.has(id)) drop.push(id); continue; }
      if (local && pending.has(id)) {
        if (this.joinMode === 'merge-newer') {
          // first sync of a device that already had data: newer change wins, no conflict copies
          if (local.updatedAt >= rec.updatedAt) continue; // ours stays queued and is pushed over the cloud copy
        } else {
          const base = bases.get(id);
          const m = base ? mergeRecords(base, local, rec, new Date(this.now()).toISOString()) : undefined;
          if (m?.ok && m.merged && !checkRecord(m.merged).errors.length) merged.push(checkRecord(m.merged).record);
          else conflicts.push({ id, type: rec.type, at: new Date(this.now()).toISOString(), mine: local, theirs: rec, fields: m?.clashes });
        }
        drop.push(id);
      }
      write.push(rec);
    }
    await this.repo.applyRemote(write, seen, drop);
    // the merged versions are local changes on top of the cloud's: queued, pushed with its updateTime as precondition
    if (merged.length) { await this.repo.write(merged); await this.noteMerged(merged); }
    if (conflicts.length) await this.addConflicts(conflicts);
    return { applied: write.length, conflicts: conflicts.length, skipped, merged: merged.length };
  }

  // ---------------- push
  /** Push the outbox. `oneByOne`: commit each write alone, to get past a write that keeps failing its precondition. */
  async push(oneByOne = false): Promise<{ pushed: number; retry: boolean }> {
    const entries = await this.backend.outboxEntries();
    if (!entries.length) return { pushed: 0, retry: false };
    const known = await this.backend.syncKnown();
    let pushed = 0, retry = false;
    for (let i = 0; i < entries.length; i += BATCH) {
      const recs: AnyRecord[] = [], writes: FsWrite[] = [];
      for (const [id] of entries.slice(i, i + BATCH)) {
        const r = this.repo.get(id);
        if (!r) continue;
        const ut = known.get(id);
        recs.push(r);
        writes.push({
          update: { name: this.client.docName(this.recPath(id)), fields: recordDocFields(await sealRecord(this.key, r), r) },
          updateTransforms: [{ fieldPath: 'u', setToServerValue: 'REQUEST_TIME' }],
          currentDocument: ut ? { updateTime: ut } : { exists: false },
        });
      }
      if (!writes.length) continue;
      const groups = oneByOne ? writes.map((w, k) => [k]) : [writes.map((_, k) => k)];
      for (const g of groups) {
        const res = await this.client.commit(g.map(k => writes[k]));
        await this.count(0, res.ok ? g.length : 0);
        if (res.ok) {
          await this.backend.ackOutbox(g.map((k, j) => ({ id: recs[k].id, updatedAt: recs[k].updatedAt, ut: res.updateTimes[j], record: recs[k] })));
          pushed += g.length;
        } else if (g.length === 1 && (res.code === 5 || (res.code === 9 && !(await this.client.getDoc(this.recPath(recs[g[0]].id)))))) {
          // gone from the cloud (Firestore reports a missing document as a failed precondition): create it again
          await this.backend.applyRemote([], [[recs[g[0]].id, '']], []);
          retry = true;
        } else {
          retry = true; // someone wrote first: pull settles it, then push again
          if (!oneByOne) return { pushed, retry };
        }
      }
    }
    return { pushed, retry };
  }

  // ---------------- bookkeeping
  private async count(reads: number, writes: number) {
    const day = dayOf(this.now());
    const u = (await this.backend.getMeta<Usage>(META.usage)) ?? { day, reads: 0, writes: 0 };
    const cur = u.day === day ? u : { day, reads: 0, writes: 0 };
    await this.backend.setMeta(META.usage, { day, reads: cur.reads + reads, writes: cur.writes + writes });
  }

  /** The last merges, for the Sync center ("merged automatically"). */
  private async noteMerged(list: AnyRecord[]) {
    const at = new Date(this.now()).toISOString();
    const cur = (await this.backend.getMeta<{ id: string; type: string; at: string }[]>(META.merged)) ?? [];
    await this.backend.setMeta(META.merged, [...list.map(r => ({ id: r.id, type: r.type, at })), ...cur].slice(0, 30));
  }

  private async addConflicts(list: Conflict[]) {
    const cur = (await this.backend.getMeta<Conflict[]>(META.conflicts)) ?? [];
    await this.backend.setMeta(META.conflicts, [...list, ...cur.filter(c => !list.some(n => n.id === c.id))].slice(0, 100));
  }
}

// ---------------- account crypto document
export function cryptoMetaPath(uid: string) { return `users/${uid}/meta/crypto`; }

export async function readCryptoMeta(client: FirestoreClient, uid: string): Promise<CryptoMeta | null> {
  const d = await client.getDoc(cryptoMetaPath(uid));
  if (!d) return null;
  const f = d.fields ?? {};
  return { v: 1, salt: read.str(f.salt), iter: read.int(f.iter), check: read.str(f.check), checkIv: read.str(f.checkIv) };
}

/** Create the crypto document; returns false if another device created it first. */
export async function createCryptoMeta(client: FirestoreClient, uid: string, m: CryptoMeta): Promise<boolean> {
  const r = await client.commit([{
    update: { name: client.docName(cryptoMetaPath(uid)), fields: { v: fs.int(1), salt: fs.str(m.salt), iter: fs.int(m.iter), check: fs.str(m.check), checkIv: fs.str(m.checkIv) } },
    currentDocument: { exists: false },
  }]);
  if (r.ok) return true;
  if (r.code === 6 || r.code === 9) return false;
  throw new CloudError('server', `Could not set up the cloud (${r.message}).`);
}

/** Does the cloud hold any records yet? (1 read) */
export async function cloudHasRecords(client: FirestoreClient, uid: string): Promise<boolean> {
  const docs = await client.runQuery(`users/${uid}`, { from: [{ collectionId: 'r' }], limit: 1 });
  return docs.length > 0;
}
