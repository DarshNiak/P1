import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { IdbBackend } from '../../src/core/db/idb';
import { MemoryBackend } from '../../src/core/db/backend';
import { dailySnapshot, safetySnapshot } from '../../src/core/io/snapshots';
import type { AnyRecord } from '../../src/core/model/types';

const r = (id: string, name = id) => ({ id, type: 'stakeholder', name, relation: 'manager', status: 'active', createdAt: 'x', updatedAt: 'x', rev: 1, dev: 'D' }) as unknown as AnyRecord;

describe('IndexedDB backend', () => {
  it('stores records, outbox, meta and snapshots, and can be destroyed', async () => {
    const b = await IdbBackend.open('tc-test-1');
    await b.putMany([r('A'), r('B')]);
    await b.putMany([r('A', 'A2')]);
    expect((await b.loadAll()).map(x => (x as any).name).sort()).toEqual(['A2', 'B']);
    expect((await b.outbox()).sort()).toEqual(['A', 'B']);
    await b.setMeta('lastExportAt', '2027-01-04');
    expect(await b.getMeta('lastExportAt')).toBe('2027-01-04');
    await b.putSnapshot({ id: 's1', createdAt: '2027-01-04T00:00:00Z', reason: 'daily', count: 2, checksum: 'c', schemaVersion: 1, records: [r('A')] });
    expect(await b.listSnapshots()).toEqual([{ id: 's1', createdAt: '2027-01-04T00:00:00Z', reason: 'daily', count: 2, checksum: 'c', schemaVersion: 1 }]);
    expect((await b.getSnapshot('s1'))?.records).toHaveLength(1);
    await b.clearRecords();
    expect(await b.loadAll()).toEqual([]);
    await b.destroy();
    const fresh = await IdbBackend.open('tc-test-1');
    expect(await fresh.getMeta('lastExportAt')).toBeUndefined();
  });
});

describe('merge base', () => {
  for (const [label, make] of [['IndexedDB', () => IdbBackend.open('tc-test-base')], ['memory', async () => new MemoryBackend()]] as const) {
    it(`${label}: kept for the first local change of a synced record, cleared when pushed or settled`, async () => {
      const b = await make();
      const v1 = r('A', 'v1'), v2 = r('A', 'v2'), v3 = r('A', 'v3');
      await b.putMany([v1]);
      await b.putMany([v2], new Map([['A', v1]]));
      expect((await b.syncBases()).size).toBe(0); // not known to the cloud yet: no base
      await b.ackOutbox([{ id: 'A', updatedAt: 'x', ut: 't1', record: v2 }]);
      expect(await b.outbox()).toEqual([]);
      await b.putMany([{ ...v3, updatedAt: 'y' } as AnyRecord], new Map([['A', v2]]));
      await b.putMany([{ ...v3, name: 'v4', updatedAt: 'z' } as AnyRecord], new Map([['A', v3]]));
      expect(((await b.syncBases()).get('A') as any).name).toBe('v2'); // the first one stays
      // pushed while a newer change waits: the pushed version becomes the base
      await b.ackOutbox([{ id: 'A', updatedAt: 'y', ut: 't2', record: { ...v3, updatedAt: 'y' } as AnyRecord }]);
      expect(((await b.syncBases()).get('A') as any).name).toBe('v3');
      await b.applyRemote([], [['A', 't3']], ['A']);
      expect((await b.syncBases()).size).toBe(0);
      await b.destroy();
    });
  }
});

describe('snapshots', () => {
  it('takes one daily snapshot when data changed and keeps the newest N', async () => {
    const b = new MemoryBackend();
    expect(await dailySnapshot(b, [], new Date('2027-01-04T09:00:00'))).toBeNull(); // nothing to keep
    expect(await dailySnapshot(b, [r('A')], new Date('2027-01-04T09:00:00'))).toBe('2027-01-04');
    expect(await dailySnapshot(b, [r('A'), r('B')], new Date('2027-01-04T18:00:00'))).toBeNull(); // one per day
    expect(await dailySnapshot(b, [r('A')], new Date('2027-01-05T09:00:00'))).toBeNull(); // unchanged since the last one
    expect(await dailySnapshot(b, [r('A'), r('B')], new Date('2027-01-05T09:00:00'))).toBe('2027-01-05');
    for (let d = 6; d <= 9; d++) await safetySnapshot(b, [r('A'), r(String(d))], 'before-import', new Date(`2027-01-0${d}T09:00:00`), 3);
    expect((await b.listSnapshots()).map(s => s.reason)).toEqual(['before-import', 'before-import', 'before-import']);
  });
});
