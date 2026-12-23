import { describe, expect, it } from 'vitest';
import { BackupError, buildBackup, encryptBackup, planImport, readBackup, sniff } from '../../src/core/io/backup';
import type { AnyRecord } from '../../src/core/model/types';

const rec = (id: string, name: string, updatedAt = '2027-01-04T09:00:00.000Z', rev = 1, extra: object = {}) => ({
  id, type: 'member', name, shortName: name, aliases: [], track: 'new-to-sap', oneOnOneCadenceDays: 14, colour: '#4F46E5', tags: [],
  status: 'active', readiness: {}, personal: { hobbies: [], goals: [] },
  createdAt: '2027-01-01T09:00:00.000Z', updatedAt, rev, dev: 'D1', ...extra,
}) as unknown as AnyRecord;

describe('backup files', () => {
  it('round-trips a plain backup', async () => {
    const f = await buildBackup([rec('B', 'Two'), rec('A', 'One')], 'D1');
    expect(f.counts).toEqual({ member: 2 });
    const text = JSON.stringify(f);
    expect(sniff(text)).toBe('plain');
    const back = await readBackup(text);
    expect(back.records.map(r => r.id)).toEqual(['A', 'B']);
  });

  it('round-trips an encrypted backup and rejects a wrong passphrase', async () => {
    const f = await buildBackup([rec('A', 'Secret member name')], 'D1');
    const e = await encryptBackup(f, 'correct horse battery', 1000);
    const text = JSON.stringify(e);
    expect(sniff(text)).toBe('encrypted');
    expect(text).not.toContain('Secret member name');
    await expect(readBackup(text)).rejects.toMatchObject({ code: 'passphrase' });
    await expect(readBackup(text, 'wrong passphrase')).rejects.toMatchObject({ code: 'passphrase' });
    expect((await readBackup(text, 'correct horse battery')).records[0]).toMatchObject({ id: 'A', name: 'Secret member name' });
  });

  it('detects tampering, foreign files and newer formats', async () => {
    const f = await buildBackup([rec('A', 'One')], 'D1');
    const tampered = JSON.parse(JSON.stringify(f));
    tampered.records[0].name = 'Changed';
    await expect(readBackup(JSON.stringify(tampered))).rejects.toMatchObject({ code: 'damaged' });
    await expect(readBackup('{"hello":1}')).rejects.toBeInstanceOf(BackupError);
    await expect(readBackup('not json')).rejects.toMatchObject({ code: 'not-backup' });
    await expect(readBackup(JSON.stringify({ ...f, schemaVersion: 99 }))).rejects.toMatchObject({ code: 'newer' });
  });
});

describe('planImport', () => {
  const now = '2027-02-01T10:00:00.000Z';
  it('merge: adds new, takes newer, keeps ours when ours is newer, never deletes', () => {
    const current = [rec('A', 'Ours A', '2027-01-10T00:00:00.000Z', 3), rec('B', 'Ours B', '2027-01-01T00:00:00.000Z', 1), rec('L', 'Local only')];
    const incoming = [rec('A', 'Theirs A', '2027-01-05T00:00:00.000Z', 2), rec('B', 'Theirs B', '2027-01-20T00:00:00.000Z', 2), rec('N', 'New')];
    const p = planImport(current, incoming, 'merge', now, 'D2');
    expect(p).toMatchObject({ added: 1, updated: 1, unchanged: 1, removed: 0 });
    expect(p.write.map(r => [r.id, (r as any).name])).toEqual([['B', 'Theirs B'], ['N', 'New']]);
  });
  it('replace: result equals the backup and local-only records become tombstones', () => {
    const current = [rec('A', 'Ours A', '2027-01-10T00:00:00.000Z', 5), rec('L', 'Local only')];
    const incoming = [rec('A', 'Theirs A', '2027-01-05T00:00:00.000Z', 2), rec('N', 'New')];
    const p = planImport(current, incoming, 'replace', now, 'D2');
    expect(p).toMatchObject({ added: 1, updated: 1, removed: 1 });
    const byId = new Map(p.write.map(r => [r.id, r as any]));
    expect(byId.get('A')).toMatchObject({ name: 'Theirs A', rev: 6, updatedAt: now });
    expect(byId.get('L')).toMatchObject({ deletedAt: now, rev: 2 });
    expect(byId.get('N')?.deletedAt).toBeUndefined();
  });
});
