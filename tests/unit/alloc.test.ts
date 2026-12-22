import { describe, expect, it } from 'vitest';
import { band, basisText, benchWeeks, weekBasis, capacity, dataFrom, rollOff, utilization, weekAlloc, weekLoad, type AllocCtx } from '../../src/core/calc/alloc';
import { activeNudges } from '../../src/core/calc/nudges';
import type { TeamData } from '../../src/core/calc/people';
import { checkRecord } from '../../src/core/model/validate';

const base = (id: string, created = '2026-11-01') => ({ id, createdAt: `${created}T09:00:00.000Z`, updatedAt: `${created}T09:00:00.000Z`, rev: 1, dev: 'D' });
const rec = (r: any) => { const { record, errors } = checkRecord({ ...base(r.id), ...r }); if (errors.length) throw new Error(errors.join(' ')); return record as any; };
const settings = rec({ id: 'settings', type: 'settings', setupDone: true, defaultCalendarId: 'cal' });
const cal = rec({ id: 'cal', type: 'holidayCalendar', name: 'Office', holidays: [{ date: '2027-01-26', name: 'Republic Day' }, { date: '2027-01-27', name: 'Optional', optional: true }] });
const asha = rec({ id: 'm1', type: 'member', name: 'Asha Rao' });
const ben = rec({ id: 'm2', type: 'member', name: 'Ben Thomas', hoursPerDay: 9 });
const proj = (id: string, kind = 'billable') => rec({ id, type: 'project', name: 'Project ' + id, kind });
const alloc = (id: string, memberId: string, projectId: string, start: string, end: string, extra: any = {}) =>
  rec({ id, type: 'allocation', memberId, projectId, start, end, percent: 100, layer: 'smartsheet', ...extra });
const ctx = (over: Partial<AllocCtx> = {}): AllocCtx => ({ settings, calendars: [cal], projects: [proj('p1'), proj('b', 'bench')], allocations: [], workloads: [], ...over });

describe('records', () => {
  it('validates allocations', () => {
    expect(checkRecord({ ...base('a'), type: 'allocation', memberId: 'm1', projectId: 'p', start: '2027-02-01', end: '2027-01-01' } as any).errors)
      .toEqual(['The end date cannot be before the start.', 'Give a % of time or hours per week.']);
    expect(checkRecord({ ...base('w'), type: 'workload', memberId: 'm1', weekStart: '2027-01-04' } as any).errors).toEqual(['Enter hours, load or stress.']);
  });
});

describe('capacity and weekly allocation', () => {
  it('takes public holidays off capacity, not optional ones', () => {
    expect(capacity(asha, '2027-01-04', ctx())).toBe(40);
    expect(capacity(asha, '2027-01-25', ctx())).toBe(32); // Tue 26 Jan holiday; Wed optional counts
    expect(capacity(ben, '2027-01-04', ctx())).toBe(45);
  });
  it('counts a part-week allocation for the working days it covers', () => {
    const c = ctx({ allocations: [alloc('a1', 'm1', 'p1', '2027-01-06', '2027-03-31', { percent: 50 }), alloc('a2', 'm1', 'b', '2027-01-04', '2027-01-08', { percent: 50, confidence: 'tentative' })] });
    const w = weekAlloc(asha, '2027-01-04', c);
    expect(w.confirmed).toBe(30); // 50% × 3 of 5 days
    expect(w.tentative).toBe(50);
    expect(w.billable).toBe(30);
    expect(weekAlloc(asha, '2027-01-11', c).confirmed).toBe(50);
  });
  it('turns hours per week into %', () => {
    const c = ctx({ allocations: [alloc('a1', 'm2', 'p1', '2027-01-04', '2027-01-31', { percent: undefined, hoursPerWeek: 22.5 })] });
    expect(weekAlloc(ben, '2027-01-11', c).confirmed).toBe(50);
  });
  it('45 h a week is 100% with 9 h days, from the team setting or the person', () => {
    const nine = rec({ id: 'settings', type: 'settings', setupDone: true, defaultCalendarId: 'cal', hoursPerDay: 9 });
    const c = ctx({ settings: nine, allocations: [alloc('a1', 'm1', 'p1', '2027-01-04', '2027-01-31', { percent: undefined, hoursPerWeek: 45 })] });
    expect(weekAlloc(asha, '2027-01-11', c).confirmed).toBe(100);
    expect(basisText(weekBasis(asha, nine))).toBe('5 days × 9 h = 45 h (team setting)');
    expect(basisText(weekBasis(ben, settings))).toBe('5 days × 9 h = 45 h (own hours per day)');
    // with the team at 8 h, 45 h is 112.5%
    expect(weekAlloc(asha, '2027-01-11', { ...c, settings }).confirmed).toBe(112.5);
  });
  it('bands', () => {
    expect([0, 19, 20, 79, 80, 100, 101].map(band)).toEqual(['bench', 'bench', 'partial', 'partial', 'full', 'full', 'over']);
  });
});

describe('bench and roll-off', () => {
  it('counts consecutive bench weeks back to the first data', () => {
    const c = ctx({ allocations: [alloc('a1', 'm1', 'p1', '2026-11-02', '2026-12-04')] });
    const from = dataFrom(c, ['2026-11-02']);
    expect(benchWeeks(asha, '2027-01-06', c, from)).toEqual({ weeks: 5, since: '2026-12-07' });
    expect(benchWeeks(ben, '2027-01-06', c, from)).toEqual({ weeks: 10, since: '2026-11-02' });
    expect(benchWeeks(ben, '2027-01-06', ctx(), undefined)).toBeNull();
  });
  it('finds a roll-off without anything confirmed after', () => {
    const c = ctx({ allocations: [alloc('a1', 'm1', 'p1', '2026-11-02', '2027-01-22')] });
    expect(rollOff(asha, '2027-01-06', c)?.allocation.id).toBe('a1');
    const next = ctx({ allocations: [...c.allocations, alloc('a2', 'm1', 'p1', '2027-01-25', '2027-06-30')] });
    expect(rollOff(asha, '2027-01-06', next)).toBeNull();
    const tentative = ctx({ allocations: [...c.allocations, alloc('a2', 'm1', 'p1', '2027-01-25', '2027-06-30', { confidence: 'tentative' })] });
    expect(rollOff(asha, '2027-01-06', tentative)?.allocation.id).toBe('a1');
  });
  it('team utilization counts billable only', () => {
    const c = ctx({ allocations: [alloc('a1', 'm1', 'p1', '2027-01-04', '2027-01-08'), alloc('a2', 'm2', 'b', '2027-01-04', '2027-01-08')] });
    expect(utilization([asha, ben], '2027-01-04', c)).toMatchObject({ billable: 47, allocated: 100 });
  });
});

describe('workload rules', () => {
  const wl = (memberId: string, weekStart: string, extra: any) => rec({ id: `workload-${memberId}-${weekStart}`, type: 'workload', memberId, weekStart, ...extra });
  const team = (c: AllocCtx, over: Partial<TeamData> = {}): TeamData => ({
    today: '2027-01-20', hour: 10, settings, members: [asha, ben], stakeholders: [], oneOnOnes: [], wins: [], points: [], notes: [], reflections: [],
    nudgeStates: [], lastExportAt: '2027-01-19T10:00:00Z', syncOn: true, alloc: c, batches: [], ...over,
  });
  const rules = (d: TeamData) => activeNudges(d).filter(n => ['R04', 'R12', 'R18', 'R20', 'R21', 'R23'].includes(n.rule)).map(n => `${n.rule}:${n.memberIds.join(',')}`);

  it('load and gap from actual hours', () => {
    const c = ctx({ allocations: [alloc('a1', 'm1', 'p1', '2027-01-04', '2027-03-31', { percent: 50 })], workloads: [wl('m1', '2027-01-11', { actualHours: 44 })] });
    expect(weekLoad(asha, '2027-01-11', c)).toMatchObject({ capacity: 40, allocatedHours: 20, actualHours: 44, load: 110, gap: 24 });
  });
  it('R04 overload, R20 hidden work and R21 rebalance', () => {
    const c = ctx({
      allocations: [alloc('a1', 'm1', 'p1', '2027-01-04', '2027-03-31', { percent: 50 })],
      workloads: [wl('m1', '2027-01-04', { actualHours: 46 }), wl('m1', '2027-01-11', { actualHours: 48 })],
    });
    expect(rules(team(c))).toEqual(['R04:m1', 'R20:m1', 'R21:m1,m2']);
  });
  it('R04 on stress twice in a row, R23 idle', () => {
    const c = ctx({
      allocations: [alloc('a1', 'm2', 'p1', '2027-01-04', '2027-03-31')],
      workloads: [wl('m1', '2027-01-11', { stress: 4 }), wl('m1', '2027-01-18', { stress: 5 }), wl('m2', '2027-01-11', { actualHours: 20 })],
    });
    expect(rules(team(c))).toContain('R04:m1');
    expect(rules(team(c))).toContain('R23:m2');
  });
  it('R12 roll-off and R18 old import', () => {
    const c = ctx({ allocations: [alloc('a1', 'm1', 'p1', '2026-11-02', '2027-02-05')] });
    const b = rec({ id: 'b1', type: 'importBatch', connector: 'smartsheet-file', at: '2027-01-05T10:00:00Z', rows: 1 });
    expect(rules(team(c, { batches: [b] }))).toEqual(['R12:m1', 'R18:']);
    expect(rules(team(c, { batches: [{ ...b, undoneAt: 'x' }] }))).toEqual(['R12:m1']);
  });
});
