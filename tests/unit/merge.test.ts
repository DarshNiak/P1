import { describe, expect, it } from 'vitest';
import { mergeRecords, clashLabel } from '../../src/core/sync/merge';

const r = (over: any) => ({ id: 'x', type: 'goal', createdAt: '2027-01-01T00:00:00Z', updatedAt: '2027-01-01T00:00:00Z', rev: 1, dev: 'A', ...over });
const NOW = '2027-02-01T10:00:00.000Z';

describe('field-level merge', () => {
  it('takes each side\'s own changes; nested objects key by key', () => {
    const base = r({ title: 'T', status: 'active', owner: { kind: 'me' }, scores: { a: 1, b: 2 } });
    const mine = r({ title: 'T2', status: 'active', owner: { kind: 'me' }, scores: { a: 3, b: 2 }, updatedAt: '2027-01-05T00:00:00Z', rev: 2 });
    const theirs = r({ title: 'T', status: 'done', owner: { kind: 'me' }, scores: { a: 1, b: 5 }, updatedAt: '2027-01-06T00:00:00Z', rev: 3, dev: 'B' });
    const m = mergeRecords(base as any, mine as any, theirs as any, NOW);
    expect(m.ok).toBe(true);
    expect(m.merged).toMatchObject({ title: 'T2', status: 'done', scores: { a: 3, b: 5 }, rev: 4, dev: 'A', updatedAt: NOW, createdAt: base.createdAt });
  });
  it('same field to different values is a clash; to the same value is not', () => {
    const base = r({ title: 'T', due: '2027-03-01' });
    expect(mergeRecords(base as any, r({ title: 'A', due: '2027-03-01' }) as any, r({ title: 'B', due: '2027-03-01' }) as any, NOW).clashes).toEqual(['title']);
    expect(mergeRecords(base as any, r({ title: 'A', due: '2027-03-01' }) as any, r({ title: 'A', due: '2027-04-01' }) as any, NOW).merged).toMatchObject({ title: 'A', due: '2027-04-01' });
  });
  it('lists: values and logs combined, objects with ids merged item by item', () => {
    const base = r({ memberIds: ['a', 'b'], log: [{ on: '1', text: 'x' }], keyResults: [{ id: 'k1', current: 1, target: 5 }, { id: 'k2', current: 0, target: 3 }] });
    const mine = r({ memberIds: ['a', 'b', 'c'], log: [{ on: '1', text: 'x' }, { on: '2', text: 'mine' }], keyResults: [{ id: 'k1', current: 2, target: 5 }, { id: 'k2', current: 0, target: 3 }] });
    const theirs = r({ memberIds: ['b'], log: [{ on: '1', text: 'x' }, { on: '3', text: 'theirs' }], keyResults: [{ id: 'k1', current: 1, target: 6 }, { id: 'k2', current: 0, target: 3 }, { id: 'k3', current: 0, target: 1 }] });
    const m = mergeRecords(base as any, mine as any, theirs as any, NOW);
    expect(m.ok).toBe(true);
    expect(m.merged).toMatchObject({
      memberIds: ['b', 'c'],
      log: [{ on: '1', text: 'x' }, { on: '3', text: 'theirs' }, { on: '2', text: 'mine' }],
      keyResults: [{ id: 'k1', current: 2, target: 6 }, { id: 'k2', current: 0, target: 3 }, { id: 'k3', current: 0, target: 1 }],
    });
    // an item removed on one side but changed on the other is a clash
    const c = mergeRecords(base as any, r({ ...base, keyResults: [base.keyResults[1]] }) as any, r({ ...base, keyResults: [{ id: 'k1', current: 4, target: 5 }, base.keyResults[1]] }) as any, NOW);
    expect(c.ok).toBe(false);
    expect(clashLabel(c.clashes[0])).toBe('keyResults');
  });
  it('delete against an edit needs you; delete against nothing is fine', () => {
    const base = r({ title: 'T' });
    expect(mergeRecords(base as any, r({ title: 'T', deletedAt: NOW }) as any, r({ title: 'B' }) as any, NOW).clashes).toEqual(['deleted']);
    const ok = mergeRecords(base as any, r({ title: 'T', deletedAt: NOW, rev: 2 }) as any, r({ title: 'T', rev: 2, dev: 'B' }) as any, NOW);
    expect(ok.ok).toBe(true);
    expect(ok.merged!.deletedAt).toBe(NOW);
    expect(clashLabel('personal.hobbies[h1].text')).toBe('personal → hobbies → text');
  });
});
