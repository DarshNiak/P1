import { describe, expect, it } from 'vitest';
import type { AllocCtx } from '../../src/core/calc/alloc';
import { compare, planApply, planDelete, scenarioChanges, scenarioCtx } from '../../src/core/calc/scenario';
import { checkRecord } from '../../src/core/model/validate';

const base = (id: string) => ({ id, createdAt: '2027-01-01T09:00:00.000Z', updatedAt: '2027-01-01T09:00:00.000Z', rev: 1, dev: 'D' });
const rec = (r: any) => { const { record, errors } = checkRecord({ ...base(r.id), ...r }); if (errors.length) throw new Error(errors.join(' ')); return record as any; };
const settings = rec({ id: 'settings', type: 'settings', setupDone: true });
const A = rec({ id: 'm1', type: 'member', name: 'Asha' }), B = rec({ id: 'm2', type: 'member', name: 'Ben' });
const proj = rec({ id: 'p1', type: 'project', name: 'Run', kind: 'billable' });
const al = (id: string, memberId: string, start: string, end: string, extra: any = {}) => rec({ id, type: 'allocation', memberId, projectId: 'p1', start, end, percent: 100, layer: 'manual', ...extra });
const real = [al('a1', 'm1', '2027-01-04', '2027-06-30')];
const ctx: AllocCtx = { settings, calendars: [], projects: [proj], allocations: real, workloads: [], leaves: [] };
const FROM = '2027-02-15';

describe('scenarios (ALC-10)', () => {
  it('moves Asha off and puts Ben on from March: bench and utilization per week', () => {
    const s = rec({ id: 's1', type: 'scenario', name: 'If Ben takes over in March', hiddenIds: ['a1'], status: 'open' });
    const own = [al('x1', 'm1', '2027-01-04', '2027-02-28', { scenarioId: 's1' }), al('x2', 'm2', '2027-03-01', '2027-06-30', { scenarioId: 's1' })];
    const what = scenarioCtx(ctx, s, [...real, ...own]);
    expect(what.allocations.map(a => a.id)).toEqual(['x1', 'x2']);
    const c = compare([A, B], FROM, ctx, what, 4);
    expect(c.weeks.map(w => [w.now.bench, w.what.bench])).toEqual([[1, 1], [1, 1], [1, 1], [1, 1]]);
    expect(c.people.map(p => [p.member.id, p.now, p.what, p.benchNow, p.benchWhat])).toEqual([['m1', 100, 50, 0, 2], ['m2', 0, 50, 4, 2]]);
    // both on the project: bench goes down, nobody over 110 %
    const both = scenarioCtx(ctx, { ...s, hiddenIds: [] }, own.slice(1));
    const c2 = compare([A, B], FROM, ctx, both, 4);
    expect([c2.now.bench, c2.what.bench, c2.what.allocated]).toEqual([1, 0.5, 75]);
    expect(c2.what.over).toBe(0);
  });
  it('apply makes it real; delete takes its assignments with it', () => {
    const s = rec({ id: 's1', type: 'scenario', name: 'X', hiddenIds: ['a1'], status: 'open' });
    const own = al('x2', 'm2', '2027-03-01', '2027-06-30', { scenarioId: 's1' });
    expect(scenarioChanges(s, [...real, own])).toEqual({ added: [own], hidden: real });
    const ch = planApply(s, [...real, own], '2027-02-17');
    expect(ch.map(c => [c.id, c.next === 'delete' ? 'delete' : (c.next as any).scenarioId ?? (c.next as any).status])).toEqual([['a1', 'delete'], ['x2', undefined], ['s1', 'applied']]);
    for (const c of ch) if (c.next !== 'delete') expect(checkRecord({ ...base(c.id), type: c.type, ...(c.next as any) } as any).errors).toEqual([]);
    expect(planDelete(s, [...real, own]).map(c => c.id)).toEqual(['x2', 's1']);
    expect(checkRecord({ ...base('z'), type: 'scenario', hiddenIds: [] } as any).errors).toEqual(['Name the scenario.']);
  });
});
