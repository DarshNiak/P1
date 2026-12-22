import { describe, expect, it } from 'vitest';
import type { AllocCtx } from '../../src/core/calc/alloc';
import type { GrowthCtx } from '../../src/core/calc/goals';
import type { TeamData } from '../../src/core/calc/people';
import { benchForecast, goalProjection, objectivePack, objectiveView, roadmap, staffingForecast } from '../../src/core/calc/plan';
import { activeNudges } from '../../src/core/calc/nudges';
import { buildPack, DEFAULT_OPTIONS, makeScrubber } from '../../src/core/ai/pack';
import { extractJson, parseInsights, planAccept, planBatchUndo, type Lookup } from '../../src/core/ai/insights';
import { checkRecord } from '../../src/core/model/validate';
import type { AnyRecord } from '../../src/core/model/types';

const base = (id: string, created = '2027-01-01') => ({ id, createdAt: `${created}T09:00:00.000Z`, updatedAt: `${created}T09:00:00.000Z`, rev: 1, dev: 'D' });
const rec = (r: any, created?: string) => { const { record, errors } = checkRecord({ ...base(r.id, created), ...r }); if (errors.length) throw new Error(errors.join(' ')); return record as any; };
const settings = rec({ id: 'settings', type: 'settings', setupDone: true, teamName: 'Falcon CAP' });
const team = ['Asha Rao', 'Ben Thomas', 'Chen Li'].map((name, i) => rec({ id: `m${i + 1}`, type: 'member', name }));
const me = rec({ id: 'me', type: 'member', name: 'Lead Person', isMe: true });
const mona = rec({ id: 'st1', type: 'stakeholder', name: 'Mona Manager', relation: 'manager' });
const proj = rec({ id: 'p1', type: 'project', name: 'Client Run', kind: 'billable' });
const cap = rec({ id: 's1', type: 'skill', name: 'CAP (Node.js)', category: 'SAP' });
const alloc = (id: string, memberId: string, start: string, end: string, extra: any = {}) => rec({ id, type: 'allocation', memberId, projectId: 'p1', start, end, percent: 100, layer: 'smartsheet', ...extra });
const opp = rec({ id: 'o1', type: 'opportunity', name: 'ACME extension for Contoso', client: 'Contoso', status: 'likely', probability: 50, expectedStart: '2027-03-01', roles: [{ id: 'r1', skillIds: ['s1'], level: 3, count: 1 }], candidateIds: ['m1'], log: [] });
const goal = rec({ id: 'g1', type: 'goal', memberId: 'm1', title: 'CAP level 3 for Asha', category: 'skill', start: '2027-01-04', due: '2027-06-30', status: 'active',
  keyResults: [{ id: 'kr1', metric: 'Bookshop exercises', unit: 'count', baseline: 0, target: 10, current: 2, direction: 'up' }], checkIns: [], skillIds: [] });
const growth = (over: Partial<GrowthCtx> = {}): GrowthCtx => ({ goals: [goal], assessments: [], items: [], logs: [], wins: [], ...over });
const actx = (allocations: any[]): AllocCtx => ({ settings, calendars: [], projects: [proj], allocations, workloads: [], leaves: [] });
const TODAY = '2027-02-17';
const td = (over: Partial<TeamData> = {}): TeamData => ({
  today: TODAY, hour: 10, settings, members: team, me, stakeholders: [mona], oneOnOnes: [], wins: [], points: [], notes: [], reflections: [],
  nudgeStates: [], lastExportAt: '2027-02-16T10:00:00Z', syncOn: true, alloc: actx([alloc('a1', 'm2', '2027-01-04', '2027-04-30'), alloc('a3', 'm3', '2027-03-01', '2027-05-31', { confidence: 'tentative' })]),
  batches: [], growth: growth(), pipeline: { opportunities: [opp], skills: [cap] }, reports: [], timesheetChecks: [], objectives: [], reminders: [], ...over,
});
const lookup = (records: AnyRecord[]): Lookup => ({
  find: (type: any, id: string) => records.find(r => r.type === type && r.id === id && !r.deletedAt) as any,
  list: (type: any) => records.filter(r => r.type === type && !r.deletedAt) as any,
});
/** apply changes the way the command layer would (for tests) */
const applyTo = (records: AnyRecord[], changes: any[]) => {
  for (const c of changes) {
    const i = records.findIndex(r => r.id === c.id);
    if (c.next === 'delete') { if (i >= 0) records[i] = { ...records[i], deletedAt: 'now' } as AnyRecord; continue; }
    const r = rec({ ...c.next, id: c.id, type: c.type });
    if (i >= 0) records[i] = r; else records.push(r);
  }
};

describe('year plan', () => {
  it('objectives from the pack, values and monthly trend', () => {
    const pack = objectivePack(2027, 's1', 3);
    expect(pack.map(o => o.code)).toEqual(['O1', 'O2', 'O3', 'O4', 'O5', 'O6', 'O7', 'O8']);
    const o1 = rec({ id: 'ob1', type: 'objective', ...pack[0] });
    const v = objectiveView(o1, td());
    expect(v.krs[0].value).toBe(2);           // A and C on the bench this week
    expect(v.krs[0].trend.map(t => t.month)).toEqual(['2027-01-01', '2027-02-01']);
    expect(v.krs[0].met).toBe(false);
    const o3 = rec({ id: 'ob3', type: 'objective', ...pack[2] });
    const w = (id: string, date: string, who: string[]) => rec({ id, type: 'win', memberIds: who, date, title: 'w', size: 'small', category: 'delivery' });
    const v3 = objectiveView(o3, td({ wins: [w('w1', '2027-01-10', ['m1', 'm2']), w('w2', '2027-02-02', ['m3'])] }));
    expect(v3.krs[0].value).toBe(0.5);        // 3 wins ÷ (3 people × 2 months)
    expect(checkRecord({ ...base('x'), type: 'objective', title: 'No KR', keyResults: [] } as any).errors).toContain('Add at least one key result.');
  });
});

describe('forecasts', () => {
  it('bench for 12 weeks counts tentative work separately', () => {
    const f = benchForecast(team, '2027-02-15', actx([alloc('a1', 'm2', '2027-01-04', '2027-04-30'), alloc('a3', 'm3', '2027-03-01', '2027-05-31', { confidence: 'tentative' })]));
    expect(f).toHaveLength(12);
    expect(f[0].bench).toEqual(['m1', 'm3']);
    expect(f[3].bench).toEqual(['m1', 'm3']);
    expect(f[3].likelyBench).toEqual(['m1']);   // C has tentative work from March
    expect(f[11].bench).toEqual(['m1', 'm2', 'm3']);
  });
  it('goal finish from its pace, staffing from the pipeline, roadmap by quarter', () => {
    const p = goalProjection(goal, growth(), TODAY); // 20% in 44 days
    expect(p.on).toBe('2027-08-12');
    expect(p.late).toBe(true);
    expect(staffingForecast(['m1', 'm3'], td()).map(s => [s.memberId, s.confidence, s.opportunity?.name])).toEqual([['m1', 'medium', 'ACME extension for Contoso'], ['m3', 'none', undefined]]);
    const r = roadmap(team[0], 2027, td());
    expect(r[1].map(i => i.title)).toEqual(['ACME extension for Contoso may start (50%)']);
    expect(r[2].map(i => i.title)).toEqual(['Goal: CAP level 3 for Asha']);
  });
  it('reminders show on Today from their date (R26)', () => {
    const r = rec({ id: 'rm1', type: 'reminder', title: 'Book the CAP exam', on: '2027-02-17', memberIds: ['m1'] });
    expect(activeNudges(td({ reminders: [r] })).filter(n => n.rule === 'R26').map(n => n.title)).toEqual(['Book the CAP exam']);
    expect(activeNudges(td({ reminders: [{ ...r, on: '2027-02-20' }] })).filter(n => n.rule === 'R26')).toHaveLength(0);
  });
});

describe('AI pack (AIX-01/02)', () => {
  it('pseudonymises people, stakeholders, projects, clients, also inside texts', () => {
    const point = rec({ id: 'pt1', type: 'openPoint', title: "Ask Mona about Asha's CAP project at Contoso", owner: { kind: 'me' }, audience: 'manager', memberIds: ['m1'], status: 'open', source: 'self', detail: 'secret detail' });
    const { pack, pseudonyms } = buildPack(td({ points: [point] }), DEFAULT_OPTIONS, 'EXP1', new Date('2027-02-17T10:00:00Z'));
    const json = JSON.stringify(pack);
    for (const secret of ['Asha', 'Ben Thomas', 'Mona', 'Client Run', 'Contoso', 'Falcon', 'secret detail', 'Lead Person']) expect(json).not.toContain(secret);
    expect((pack.openPoints as any[])[0].title).toBe("Ask S1 about P1's CAP project at a client");
    expect((pack.people as any[]).map(p => p.ref)).toEqual(['P1', 'P2', 'P3']);
    expect((pack.pipeline as any[])[0]).toMatchObject({ ref: 'OP1', candidates: ['P1'], roles: [{ skills: ['CAP (Node.js)'], level: 3, count: 1 }] });
    expect((pack.people as any[])[0].goals[0]).toMatchObject({ ref: 'G1', title: 'CAP level 3 for P1', progress: 20 });
    expect(pseudonyms).toMatchObject({ P1: 'm1', ME: 'me', S1: 'st1', J1: 'p1', OP1: 'o1', G1: 'g1' });
    expect(pack.instructions).toContain('basedOnExportId');
    const plain = buildPack(td(), { ...DEFAULT_OPTIONS, pseudonymise: false }, 'EXP2').pack;
    expect((plain.people as any[])[0].name).toBe('Asha Rao');
  });
  it('the scrubber matches whole words only', () => {
    const t = makeScrubber([['Ben', 'P2']]);
    expect(t('Ben and Benjamin, ben.')).toBe('P2 and Benjamin, P2.');
  });
});

describe('AI insights import (AIX-04/05/06)', () => {
  const exp = rec({ id: 'x1', type: 'aiExchange', direction: 'export', exportId: 'EXP1', counts: {}, pseudonyms: { P1: 'm1', P2: 'm2', P3: 'm3', ME: 'me', S1: 'st1', OP1: 'o1', G1: 'g1' } }, '2027-02-16');
  const records = (): AnyRecord[] => [...team, me, mona, cap, opp, goal, exp];
  const answer = {
    format: 'team-compass.ai-insights', version: 1, basedOnExportId: 'EXP1', summary: 'P1 and P3 need projects; S1 can help.',
    suggestions: [
      { kind: 'learning.create', personRef: 'P3', priority: 'high', title: 'CAP bookshop demo for P3', rationale: 'P3 bench 6 wk', payload: { title: 'Build a CAP demo and show it to S1', kind: 'hands-on project', plannedHours: 20, due: '2027-03-12', skills: ['CAP (Node.js)'] } },
      { kind: 'pipeline.candidate', personRef: 'P3', title: 'Propose P3 for OP1', payload: { opportunityRef: 'OP1' } },
      { kind: 'goal.keyResult.update', title: 'Update G1', payload: { goalRef: 'G1', keyResultId: 'kr1', value: 4 } },
      { kind: 'skill.target', personRef: 'P1', title: 'CAP target 3', payload: { skill: 'CAP (Node.js)', target: 3, by: '2027-06-30' } },
      { kind: 'member.delete', personRef: 'P2', title: 'Remove P2', payload: {} },
      { kind: 'learning.create', personRef: 'P9', title: 'Unknown person', payload: { title: 'x' } },
      { kind: 'skill.target', personRef: 'P1', title: 'Unknown skill', payload: { skill: 'COBOL', target: 2 } },
      { kind: 'lead.tip', title: 'Ask before you solve', rationale: 'You answered 8 of 10 questions yourself', payload: { tryThisWeek: 'Ask P2 first' } },
    ],
    forecasts: [{ kind: 'staffing', items: [{ personRef: 'P1', expected: '2027-03', confidence: 'medium', why: 'OP1 likely' }] }],
    leadCoaching: [{ title: 'Delegate the demo prep to P1', tryThisWeek: 'Hand it over on Monday' }],
  };
  it('validates, maps codes back to names, rejects what is not allowed', () => {
    const p = parseInsights(extractJson('Here you go:\n```json\n' + JSON.stringify(answer) + '\n```'), [exp], lookup(records()), TODAY);
    expect(p.suggestions.map(s => s.kind)).toEqual(['learning.create', 'pipeline.candidate', 'goal.keyResult.update', 'skill.target', 'lead.tip']);
    expect(p.rejected.map(r => r.why)).toEqual(['"member.delete" is not an allowed kind.', 'Unknown person "P9".', 'Unknown skill "COBOL". Add it to your skill list first.']);
    expect(p.suggestions[0]).toMatchObject({ subjectRef: 'm3', title: 'CAP bookshop demo for Chen', rationale: 'Chen bench 6 wk', priority: 'high' });
    expect((p.suggestions[0].payload as any).title).toBe('Build a CAP demo and show it to Mona Manager');
    expect((p.suggestions[1].payload as any).opportunityRef).toBe('OP1');
    expect(p.exchange.summary).toBe('Asha and Chen need projects; Mona Manager can help.');
    expect(p.exchange.forecasts![0].items[0].memberId).toBe('m1');
    expect(p.exchange.leadCoaching![0].title).toBe('Delegate the demo prep to Asha');
    expect(() => parseInsights({ format: 'team-compass.ai-pack' }, [exp], lookup(records()), TODAY)).toThrow(/pack you exported/);
    expect(() => parseInsights({ ...answer, basedOnExportId: 'NOPE' }, [exp], lookup(records()), TODAY)).toThrow(/did not make/);
    expect(parseInsights(answer, [exp], lookup(records()), '2027-03-20').exchange.warnings![0]).toMatch(/32 days old/);
  });
  it('accepting runs normal changes; a batch undo puts everything back', () => {
    const recs = records();
    const imp = rec({ id: 'x2', type: 'aiExchange', direction: 'import', exportId: 'EXP1', counts: {} });
    recs.push(imp);
    const p = parseInsights(answer, [exp], lookup(recs), TODAY);
    const sugg = p.suggestions.map((s, i) => rec({ id: `sg${i}`, type: 'aiSuggestion', exchangeId: 'x2', ...s }));
    recs.push(...sugg);
    for (const s of sugg.slice(0, 4)) applyTo(recs, planAccept(lookup(recs).find('aiSuggestion', s.id)!, imp, lookup(recs), TODAY, s.kind === 'learning.create' ? { hours: 16 } : {}).changes);
    const L = lookup(recs);
    const item = L.list('learningItem')[0];
    expect(item).toMatchObject({ memberId: 'm3', title: 'Build a CAP demo and show it to Mona Manager', kind: 'hands-on', plannedHours: 16, skillIds: ['s1'], status: 'planned' });
    expect(L.find('opportunity', 'o1')!.candidateIds).toEqual(['m1', 'm3']);
    expect(L.find('goal', 'g1')!.keyResults[0].current).toBe(4);
    expect(L.find('skillAssessment', 'sk-m1-s1')).toMatchObject({ target: 3, level: 0 });
    expect(L.find('aiSuggestion', 'sg0')!.status).toBe('edited');
    expect(L.find('aiSuggestion', 'sg1')!.status).toBe('accepted');

    applyTo(recs, planBatchUndo('x2', L));
    const U = lookup(recs);
    expect(U.list('learningItem')).toHaveLength(0);
    expect(U.find('opportunity', 'o1')!.candidateIds).toEqual(['m1']);
    expect(U.find('goal', 'g1')!.keyResults[0].current).toBe(2);
    expect(U.find('skillAssessment', 'sk-m1-s1')).toBeUndefined();
    expect(U.list('aiSuggestion').every(s => s.status === 'new')).toBe(true);
  });
  it('report text needs a draft report', () => {
    const recs = records();
    const s = rec({ id: 'sgr', type: 'aiSuggestion', exchangeId: 'x2', kind: 'report.narrative', title: 'Report text', payload: { headline: 'Two placed', highlights: ['a', 'b', 'c', 'd'] } });
    expect(() => planAccept(s, undefined, lookup(recs), TODAY)).toThrow(/Generate this week/);
    recs.push(rec({ id: 'rp', type: 'report', kind: 'weekly', periodStart: '2027-02-15', periodEnd: '2027-02-21', snapshot: {}, narrative: { highlights: ['old'] } }));
    const plan = planAccept(s, undefined, lookup(recs), TODAY);
    applyTo(recs, plan.changes);
    expect(lookup(recs).find('report', 'rp')!.narrative).toMatchObject({ headline: 'Two placed', highlights: ['a', 'b', 'c'] });
  });
});
