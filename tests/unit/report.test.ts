import { describe, expect, it } from 'vitest';
import type { AllocCtx } from '../../src/core/calc/alloc';
import type { GrowthCtx } from '../../src/core/calc/goals';
import { activeNudges } from '../../src/core/calc/nudges';
import type { TeamData } from '../../src/core/calc/people';
import { addMonths, isoWeek, monthEnd, monthlySnapshot, startNarrative, weekLabel, weeklySnapshot, yearSnapshot } from '../../src/core/calc/report';
import { checkRecord } from '../../src/core/model/validate';

const base = (id: string, created = '2026-09-01') => ({ id, createdAt: `${created}T09:00:00.000Z`, updatedAt: `${created}T09:00:00.000Z`, rev: 1, dev: 'D' });
const rec = (r: any, created?: string) => { const { record, errors } = checkRecord({ ...base(r.id, created), ...r }); if (errors.length) throw new Error(errors.join(' ')); return record as any; };
const settings = rec({ id: 'settings', type: 'settings', setupDone: true, teamName: 'CAP Team' });
const team = ['Asha Rao', 'Ben Thomas', 'Chen Li'].map((name, i) => rec({ id: `m${i + 1}`, type: 'member', name }));
const me = rec({ id: 'me', type: 'member', name: 'Lead Person', isMe: true });
const proj = rec({ id: 'p1', type: 'project', name: 'Client X', kind: 'billable' });
const alloc = (id: string, memberId: string, start: string, end: string, percent = 100) =>
  rec({ id, type: 'allocation', memberId, projectId: 'p1', start, end, percent, layer: 'smartsheet' });
const win = (id: string, date: string, size: string, memberIds = ['m1'], extra: any = {}) => rec({ id, type: 'win', memberIds, date, title: 'Win ' + id, size, category: 'delivery', ...extra });
const growth = (over: Partial<GrowthCtx> = {}): GrowthCtx => ({ goals: [], assessments: [], items: [], logs: [], wins: [], ...over });
const actx = (allocations: any[]): AllocCtx => ({ settings, calendars: [], projects: [proj], allocations, workloads: [], leaves: [] });
const TODAY = '2027-02-19'; // Friday
const td = (over: Partial<TeamData> = {}): TeamData => ({
  today: TODAY, hour: 10, settings, members: team, me, stakeholders: [], oneOnOnes: [], wins: [], points: [], notes: [], reflections: [],
  nudgeStates: [], lastExportAt: '2027-02-18T10:00:00Z', syncOn: true, alloc: actx([alloc('a1', 'm1', '2027-01-04', '2027-06-30'), alloc('a2', 'm2', '2027-01-04', '2027-06-30', 50)]),
  batches: [], growth: growth(), pipeline: { opportunities: [], skills: [] }, reports: [], timesheetChecks: [], ...over,
});

describe('periods', () => {
  it('ISO weeks, month ends and month steps', () => {
    expect(isoWeek('2027-01-04')).toBe(1);
    expect(isoWeek('2026-12-31')).toBe(53);
    expect(monthEnd('2027-02-10')).toBe('2027-02-28');
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-01');
    expect(weekLabel('2027-02-15')).toBe('Week 7 · 15 Feb – 21 Feb 2027');
  });
});

describe('weekly report (REP-03)', () => {
  it('KPIs, staffing, top 3 wins in report, flagged points', () => {
    const wins = [win('w1', '2027-02-16', 'small'), win('w2', '2027-02-17', 'big'), win('w3', '2027-02-15', 'medium'), win('w4', '2027-02-18', 'medium'), win('w5', '2027-02-18', 'medium', ['m2'], { inReport: false }), win('old', '2027-02-01', 'big')];
    const mgr = rec({ id: 'st', type: 'stakeholder', name: 'Mona', relation: 'manager' });
    const points = [
      rec({ id: 'p1', type: 'openPoint', title: 'Need a CAP trainer', owner: { kind: 'me' }, audience: 'manager', memberIds: [], status: 'open', source: 'self', inReport: true }),
      rec({ id: 'p2', type: 'openPoint', title: 'Build server slow', owner: { kind: 'me' }, audience: 'team', memberIds: [], status: 'open', source: 'self', inReport: true }),
      rec({ id: 'p3', type: 'openPoint', title: 'Not flagged', owner: { kind: 'me' }, audience: 'team', memberIds: [], status: 'open', source: 'self' }),
    ];
    const s = weeklySnapshot(td({ wins, points, stakeholders: [mgr] }), '2027-02-15', { nudges: [{ title: 'Do X', rule: 'R01', priority: 'now' }, { title: 'Reflect', rule: 'R16', priority: 'now' }] });
    expect(s.team).toBe('CAP Team');
    expect(s.preparedBy).toBe('Lead Person');
    expect(s.kpis.map(k => [k.label, k.value])).toEqual([['Billable utilization', '50%'], ['On bench', '1'], ['Timesheets on time', '—'], ['Wins this week', '5']]);
    expect(s.staffing.map(r => [r.name, r.status, r.pct, r.projects.map(p => p.name).join()])).toEqual([
      ['Asha', 'on project', 100, 'Client X'], ['Ben', 'partial', 50, 'Client X'], ['Chen', 'bench', 0, ''],
    ]);
    expect(s.suggest.highlights).toEqual(['Asha: Win w2', 'Asha: Win w4', 'Asha: Win w3']);
    expect(s.suggest.asks).toEqual(['Need a CAP trainer']);
    expect(s.suggest.risks[0]).toBe('Build server slow');
    expect(s.suggest.nextFocus).toEqual(['Do X']);
    expect(s.staffing.every(r => r.load === undefined)).toBe(true); // load bands only on request
    const n = startNarrative(s);
    expect(n.highlights).toHaveLength(3);
  });
  it('report records keep at most 3 lines per list', () => {
    const r = checkRecord({ ...base('r'), type: 'report', kind: 'weekly', periodStart: '2027-02-15', periodEnd: '2027-02-21', snapshot: {}, narrative: { highlights: ['a', 'b', 'c', 'd'], risks: [' ', 'x'] } } as any);
    expect(r.errors).toEqual([]);
    expect((r.record as any).narrative.highlights).toEqual(['a', 'b', 'c']);
    expect((r.record as any).narrative.risks).toEqual(['x']);
  });
});

describe('monthly report (REP-04)', () => {
  it('change vs last month and a 6-month line', () => {
    const wins = [win('a', '2027-02-03', 'big'), win('b', '2027-02-10', 'small'), win('c', '2027-01-20', 'medium')];
    const s = monthlySnapshot(td({ wins }), '2027-02-01');
    expect(s.periodLabel).toBe('February 2027');
    const w = s.kpis.find(k => k.label === 'Wins this month')!;
    expect([w.value, w.delta, w.spark]).toEqual(['2', 1, [0, 0, 0, 0, 1, 2]]);
    expect(s.pipeline!.benchLabels).toEqual(['Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb']);
    expect(s.goals!.map(g => g.name)).toEqual(['Asha', 'Ben', 'Chen']);
  });
});

describe('year in review (MEM-07)', () => {
  it('wins, skills grown, learning and projects in the range', () => {
    const g = growth({
      assessments: [rec({ id: 'sk-m1-s1', type: 'skillAssessment', memberId: 'm1', skillId: 's1', level: 3, assessedOn: '2027-02-01',
        history: [{ on: '2026-10-01', level: 1, source: 'lead' }, { on: '2027-02-01', level: 3, source: 'lead' }] })],
      logs: [rec({ id: 'l1', type: 'learningLog', memberId: 'm1', on: '2027-01-10', hours: 6 })],
    });
    const s = yearSnapshot(td({ growth: g, wins: [win('w', '2027-01-15', 'big')], pipeline: { opportunities: [], skills: [rec({ id: 's1', type: 'skill', name: 'CAP', category: 'SAP' })] } }), team[0], '2027-01-01', '2027-12-31');
    expect(s.year!.wins).toEqual(['15 Jan: Win w']);
    expect(s.year!.skills).toEqual(['CAP: Aware → Independent']);
    expect(s.year!.learningHours).toBe(6);
    expect(s.year!.projects).toEqual(['Client X (4 Jan – 30 Jun)']);
  });
});

describe('R17', () => {
  const of = (d: TeamData) => activeNudges(d).filter(n => n.rule === 'R17');
  it('weekly: Friday from 16:00 until a report for the week exists', () => {
    expect(of(td({ hour: 15 })).length).toBe(0);
    expect(of(td({ hour: 16 })).map(n => n.title)).toEqual(['Generate and send the weekly report']);
    const r = rec({ id: 'r', type: 'report', kind: 'weekly', periodStart: '2027-02-15', periodEnd: '2027-02-21', snapshot: {}, narrative: {} });
    expect(of(td({ hour: 16, reports: [r] })).length).toBe(0);
  });
  it('monthly: on the last working day from 16:00, and early next month for the month before', () => {
    expect(of(td({ today: '2027-02-26', hour: 17 })).map(n => n.actions[0].href)).toEqual(['#/reports/new/weekly', '#/reports/new/monthly/2027-02-01']);
    expect(of(td({ today: '2027-03-02', hour: 9 })).map(n => n.actions[0].href)).toEqual(['#/reports/new/monthly/2027-02-01']);
    expect(of(td({ today: '2027-03-10', hour: 9 })).length).toBe(0);
  });
});
