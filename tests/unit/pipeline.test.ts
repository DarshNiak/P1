import { describe, expect, it } from 'vitest';
import type { AllocCtx } from '../../src/core/calc/alloc';
import type { GrowthCtx } from '../../src/core/calc/goals';
import { activeNudges } from '../../src/core/calc/nudges';
import type { TeamData } from '../../src/core/calc/people';
import { availability, benchBoard, demandSupply, matches, needCandidates, readiness, skillFit, type StaffingCtx } from '../../src/core/calc/pipeline';
import { checkRecord } from '../../src/core/model/validate';

const base = (id: string, created = '2026-09-01') => ({ id, createdAt: `${created}T09:00:00.000Z`, updatedAt: `${created}T09:00:00.000Z`, rev: 1, dev: 'D' });
const rec = (r: any, created?: string) => { const { record, errors } = checkRecord({ ...base(r.id, created), ...r }); if (errors.length) throw new Error(errors.join(' ')); return record as any; };
const settings = rec({ id: 'settings', type: 'settings', setupDone: true });
const team = ['Asha Rao', 'Ben Thomas', 'Chen Li'].map((name, i) => rec({ id: `m${i + 1}`, type: 'member', name }));
const [asha, ben] = team;
const skills = ['CAP', 'Fiori', 'RAP'].map((name, i) => rec({ id: `s${i + 1}`, type: 'skill', name, category: 'SAP' }));
const lvl = (memberId: string, skillId: string, level: number) => rec({ id: `sk-${memberId}-${skillId}`, type: 'skillAssessment', memberId, skillId, level, assessedOn: '2027-01-10' });
const opp = (id: string, extra: any = {}) => rec({ id, type: 'opportunity', name: 'Opp ' + id, status: 'likely', probability: 50,
  roles: [{ id: 'r1', skillIds: ['s1', 's2'], level: 3, count: 1 }], ...extra });
const growth = (over: Partial<GrowthCtx> = {}): GrowthCtx => ({ goals: [], assessments: [], items: [], logs: [], wins: [], ...over });
const sctx = (over: Partial<StaffingCtx> = {}): StaffingCtx => ({ growth: growth(), points: [], managers: new Set(), ...over });
const proj = rec({ id: 'p1', type: 'project', name: 'Client X', kind: 'billable' });
const alloc = (id: string, memberId: string, start: string, end: string, percent = 100) =>
  rec({ id, type: 'allocation', memberId, projectId: 'p1', start, end, percent, layer: 'smartsheet' });
const actx = (allocations: any[] = []): AllocCtx => ({ settings, calendars: [], projects: [proj], allocations, workloads: [] });
const TODAY = '2027-02-15'; // Monday

describe('opportunity records', () => {
  it('normalises roles, probability and the log', () => {
    const o = opp('o', { probability: 140, roles: [{ skillIds: ['s1'], level: 9, count: 0 }], log: [{ on: '2027-02-02', text: ' b ' }, { on: '2027-01-02', text: 'a' }, { on: 'x', text: 'bad' }] });
    expect(o.probability).toBe(100);
    expect(o.roles[0]).toMatchObject({ id: 'r1', level: 4, count: 1 });
    expect(o.log.map((l: any) => l.text)).toEqual(['a', 'b']);
    expect(checkRecord({ ...base('o'), type: 'opportunity' } as any).errors).toEqual(['Name the opportunity.']);
  });
});

describe('readiness (§11.10)', () => {
  it('adds weights of ticked items and fills some from the data', () => {
    const m = { ...asha, readiness: { profile: { done: true, on: '2027-01-01' }, demo: { done: true } } };
    const g = growth({
      assessments: [lvl('m1', 's1', 2), lvl('m1', 's2', 1), lvl('m1', 's3', 1)],
      items: [rec({ id: 'c1', type: 'learningItem', memberId: 'm1', title: 'CAP cert', kind: 'certification', cert: { examDate: '2027-03-01' } })],
    });
    const r = readiness(m, TODAY, sctx({ growth: g }));
    // profile 10 + skills 10 (auto) + demo 15 + cert booked 8
    expect(r.score).toBe(43);
    expect(r.lines.find(l => l.id === 'skills')).toMatchObject({ done: true, auto: true });
    expect(r.lines.find(l => l.id === 'cert')).toMatchObject({ done: false, points: 8 });
    expect(r.missing[0].id).toBe('path');
  });
  it('raised with manager: from a recent manager point, and a tick older than 14 days expires', () => {
    const mgr = rec({ id: 'st1', type: 'stakeholder', name: 'Mona', relation: 'manager' });
    const pt = rec({ id: 'pt', type: 'openPoint', title: 'Staff Asha', owner: { kind: 'stakeholder', id: 'st1' }, audience: 'manager', memberIds: ['m1'], status: 'open', source: 'self' }, '2027-02-10');
    expect(readiness(asha, TODAY, sctx({ points: [pt], managers: new Set([mgr.id]) })).lines.find(l => l.id === 'raised')).toMatchObject({ done: true, auto: true, on: '2027-02-10' });
    const old = { ...asha, readiness: { raised: { done: true, on: '2027-01-20' } } };
    expect(readiness(old, TODAY, sctx()).lines.find(l => l.id === 'raised')!.done).toBe(false);
  });
});

describe('skill fit and matching (§11.11)', () => {
  const all = [lvl('m1', 's1', 3), lvl('m1', 's2', 1), lvl('m2', 's1', 4), lvl('m2', 's2', 4)];
  it('fit is the mean of min(level / required, 1)', () => {
    const o = opp('o');
    expect(skillFit('m1', o.roles[0], all)).toEqual({ fit: 67, gaps: [{ skillId: 's2', level: 1, need: 3 }] });
    expect(skillFit('m2', o.roles[0], all).fit).toBe(100);
    expect(skillFit('m3', o.roles[0], all).fit).toBe(0);
  });
  it('available = at most 50% allocated in the start weeks; available people rank first', () => {
    const o = opp('o', { expectedStart: '2027-03-03', weeks: 8 });
    const c = actx([alloc('a1', 'm2', '2027-01-01', '2027-03-12')]);
    expect(availability(ben, o, c)).toMatchObject({ maxPct: 100, available: false, known: true });
    expect(availability(asha, o, c)).toMatchObject({ maxPct: 0, available: true });
    expect(matches(o, o.roles[0], team, c, all).map(x => [x.member.id, x.fit, x.available])).toEqual([['m1', 67, true], ['m3', 0, true], ['m2', 100, false]]);
  });
});

describe('demand vs supply', () => {
  it('weights by probability and counts people at level 3+', () => {
    const lines = demandSupply([opp('a'), opp('b', { probability: 80, roles: [{ skillIds: ['s1'], level: 3, count: 2 }] }), opp('lost', { status: 'lost' })],
      skills, team, [lvl('m1', 's1', 3), lvl('m2', 's2', 4)]);
    expect(lines.map(l => [l.skill.name, l.demand, l.supply, l.gap, l.likely])).toEqual([['CAP', 2.1, 1, 1.1, 2], ['Fiori', 0.5, 1, -0.5, 1]]);
  });
});

describe('bench board and nudges', () => {
  const c = actx([alloc('a1', 'm2', '2026-10-01', '2027-06-30'), alloc('a0', 'm1', '2026-10-01', '2026-12-31')]);
  it('lists people on bench now, longest first, with matching opportunities', () => {
    const rows = benchBoard(team, TODAY, c, '2026-10-01', [opp('o', { candidateIds: ['m3'] })], sctx({ growth: growth({ assessments: [lvl('m1', 's1', 3), lvl('m1', 's2', 3)] }) }));
    expect(rows.map(r => [r.member.id, r.opportunities.map(o => o.opp.id)])).toEqual([['m3', ['o']], ['m1', ['o']]]);
    expect(rows[0].weeks!).toBeGreaterThan(rows[1].weeks!);
  });
  const td = (over: Partial<TeamData> = {}): TeamData => ({
    today: TODAY, hour: 10, settings, members: team, stakeholders: [], oneOnOnes: [], wins: [], points: [], notes: [], reflections: [],
    nudgeStates: [], lastExportAt: '2027-02-14T10:00:00Z', syncOn: true, alloc: c, batches: [], growth: growth(),
    pipeline: { opportunities: [], skills }, ...over,
  });
  const of = (d: TeamData, rule: string) => activeNudges(d).filter(n => n.rule === rule);
  it('R03: bench 4+ weeks and not raised in 14 days', () => {
    expect(of(td(), 'R03').map(n => n.memberIds[0])).toEqual(['m3', 'm1']); // longest bench (now) first
    const pt = rec({ id: 'pt', type: 'openPoint', title: 'Staff Asha', owner: { kind: 'me' }, audience: 'manager', memberIds: ['m1'], status: 'open', source: 'self' }, '2027-02-08');
    expect(of(td({ points: [pt] }), 'R03').map(n => n.memberIds[0])).toEqual(['m3']);
  });
  it('R11: starting within 4 weeks with no candidate', () => {
    const d = td({ pipeline: { skills, opportunities: [opp('soon', { expectedStart: '2027-03-01' }), opp('later', { expectedStart: '2027-05-01' }), opp('staffed', { expectedStart: '2027-03-01', candidateIds: ['m1'] })] } });
    expect(of(d, 'R11').map(n => n.title)).toEqual(['Propose candidates for Opp soon']);
    expect(needCandidates(d.pipeline!.opportunities, TODAY).map(o => o.id)).toEqual(['soon']);
  });
  it('R13: a skill needed by 2+ likely opportunities with fewer than 2 people at level 3+', () => {
    const d = td({ pipeline: { skills, opportunities: [opp('a'), opp('b'), opp('h', { status: 'heard' })] }, growth: growth({ assessments: [lvl('m1', 's1', 3), lvl('m2', 's1', 3)] }) });
    expect(of(d, 'R13').map(n => n.title)).toEqual(['Plan learning for Fiori']);
  });
});
