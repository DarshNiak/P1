import { describe, expect, it } from 'vitest';
import { applyCheckIn, goalView, krProgress, smartHints, type GrowthCtx } from '../../src/core/calc/goals';
import { assess, etaFor, gaps, itemEta, pace, paths, stalled, strength } from '../../src/core/calc/learning';
import { activeNudges } from '../../src/core/calc/nudges';
import type { TeamData } from '../../src/core/calc/people';
import { PATH_TEMPLATES, SAP_SKILLS, stepDue } from '../../src/core/content/growth';
import { checkRecord } from '../../src/core/model/validate';

const base = (id: string, created = '2026-09-01') => ({ id, createdAt: `${created}T09:00:00.000Z`, updatedAt: `${created}T09:00:00.000Z`, rev: 1, dev: 'D' });
const rec = (r: any, created?: string) => { const { record, errors } = checkRecord({ ...base(r.id, created), ...r }); if (errors.length) throw new Error(errors.join(' ')); return record as any; };
const settings = rec({ id: 'settings', type: 'settings', setupDone: true });
const team = ['Asha Rao', 'Ben Thomas', 'Chen Li'].map((name, i) => rec({ id: `m${i + 1}`, type: 'member', name }));
const kr = (id: string, extra: any = {}) => ({ id, metric: id, unit: 'hours', baseline: 0, target: 40, current: 0, direction: 'up', ...extra });
const goal = (id: string, extra: any = {}) => rec({ id, type: 'goal', memberId: 'm1', title: 'Be project-ready on CAP', category: 'skill',
  start: '2027-01-01', due: '2027-03-31', status: 'active', keyResults: [kr('k1')], ...extra });
const log = (id: string, on: string, hours: number, extra: any = {}) => rec({ id, type: 'learningLog', memberId: 'm1', on, hours, ...extra });
const item = (id: string, extra: any = {}) => rec({ id, type: 'learningItem', memberId: 'm1', title: id, ...extra });
const ctx = (over: Partial<GrowthCtx> = {}): GrowthCtx => ({ goals: [], assessments: [], items: [], logs: [], wins: [], ...over });

describe('goal records', () => {
  it('needs a key result to be active, but not as a draft', () => {
    expect(checkRecord({ ...base('g'), type: 'goal', memberId: 'm1', title: 'X', start: '2027-01-01', due: '2027-03-31', status: 'active', keyResults: [] } as any).errors)
      .toEqual(['Add at least one key result: a goal must be measurable.']);
    expect(checkRecord({ ...base('g'), type: 'goal', memberId: 'm1', title: 'X', start: '2027-01-01', due: '2027-03-31', status: 'draft' } as any).errors).toEqual([]);
  });
  it('keeps at most 4 key results, fixes yes/no to 0→1 and sorts check-ins', () => {
    const g = goal('g', { keyResults: [1, 2, 3, 4, 5].map(i => kr(`k${i}`)).concat(), checkIns: [{ on: '2027-02-01', values: { k1: 5 } }, { on: '2027-01-15', values: { k1: 2 }, confidence: 9 }] });
    expect(g.keyResults).toHaveLength(4);
    expect(g.checkIns.map((c: any) => [c.on, c.confidence])).toEqual([['2027-01-15', undefined], ['2027-02-01', undefined]]);
    const b = goal('b', { keyResults: [kr('x', { unit: 'bool', baseline: 3, target: 7, current: 1 })] });
    expect([b.keyResults[0].baseline, b.keyResults[0].target, b.keyResults[0].current]).toEqual([0, 1, 1]);
  });
  it('rejects a due date before the start and a target equal to the start value', () => {
    const r = checkRecord({ ...base('g'), type: 'goal', memberId: 'm1', title: 'X', start: '2027-03-01', due: '2027-02-01', status: 'active', keyResults: [kr('k', { target: 0 })] } as any);
    expect(r.errors).toEqual(['The due date must be after the start.', '"k": the target must differ from the starting value.']);
  });
});

describe('goal progress and health (§11.8)', () => {
  it('key result progress, up and down', () => {
    expect(krProgress(kr('a'), 10)).toBe(0.25);
    expect(krProgress(kr('a'), 60)).toBe(1);
    expect(krProgress(kr('a', { direction: 'down', baseline: 10, target: 2 }), 6)).toBe(0.5);
    expect(krProgress(kr('a', { unit: 'bool', target: 1 }), 1)).toBe(1);
  });
  it('on track, at risk (also from low confidence), off track and past due', () => {
    // 1 Jan → 31 Mar is 89 days; on 15 Feb 45 days are gone: expected 51%
    const at = (current: number, extra: any = {}) => goalView(goal('g', { keyResults: [kr('k1', { current })], ...extra }), ctx(), '2027-02-15');
    expect(at(18)).toMatchObject({ progress: 45, expected: 51, health: 'on-track' });
    expect(at(12).health).toBe('at-risk');                // 30% vs 51%
    expect(at(8).health).toBe('off-track');               // 20% vs 51%
    expect(at(20, { checkIns: [{ on: '2027-02-10', values: {}, confidence: 2 }] }).health).toBe('at-risk');
    expect(goalView(goal('g', { keyResults: [kr('k1', { current: 39 })] }), ctx(), '2027-04-02').health).toBe('off-track');
    expect(at(40).health).toBe('complete');
    expect(at(0, { status: 'draft' }).health).toBe('draft');
    expect(goalView(goal('g', { start: '2027-03-01', due: '2027-05-01' }), ctx(), '2027-02-15').health).toBe('not-started');
  });
  it('auto key results read learning hours, skill level, certifications, items and wins', () => {
    const g = goal('g', { keyResults: [
      kr('h', { auto: { metric: 'learning-hours' } }),
      kr('s', { unit: 'level', baseline: 1, target: 3, auto: { metric: 'skill-level', skillId: 'cap' } }),
      kr('c', { unit: 'bool', auto: { metric: 'cert-passed' } }),
      kr('w', { unit: 'count', target: 4, auto: { metric: 'wins' } }),
    ] });
    const c = ctx({
      logs: [log('l0', '2026-12-30', 9), log('l1', '2027-01-05', 6), log('l2', '2027-02-01', 4)],
      assessments: [rec({ id: 'sk-m1-cap', type: 'skillAssessment', memberId: 'm1', skillId: 'cap', level: 2, assessedOn: '2027-02-01' })],
      items: [item('cert', { kind: 'certification', status: 'done', doneOn: '2027-02-10', cert: { result: 'pass', resultOn: '2027-02-10' } }), item('old', { status: 'done', doneOn: '2026-12-01' })],
      wins: [rec({ id: 'w1', type: 'win', memberIds: ['m1', 'm2'], date: '2027-01-20', title: 'Demo' })],
    });
    const v = goalView(g, c, '2027-02-15');
    expect(v.values).toEqual({ h: 10, s: 2, c: 1, w: 1 });
    expect(v.krPct).toEqual({ h: 25, s: 50, c: 100, w: 25 });
    expect(v.progress).toBe(50);
    const g2 = goal('g2', { keyResults: [kr('i', { unit: 'count', target: 2, auto: { metric: 'items-done' } })] });
    expect(goalView(g2, c, '2027-02-15').values).toEqual({ i: 1 }); // the item done before the start does not count
  });
  it('a check-in updates typed-in key results only', () => {
    const g = goal('g', { keyResults: [kr('k1'), kr('k2', { auto: { metric: 'wins' } })] });
    expect(applyCheckIn(g, { k1: 12, k2: 99 }).map(k => k.current)).toEqual([12, 0]);
  });
  it('SMART hints', () => {
    expect(smartHints({ title: 'CAP', keyResults: [] })).toEqual([
      'Say exactly what: "Deliver a CAP service on BTP" says more than "CAP".',
      'Add a key result with a number (hours, a level, a count or yes/no).', 'Add a due date.',
      'Why does it matter? Link it to getting on a project or to their career.',
    ]);
    expect(smartHints({ title: 'Deliver a CAP service on BTP', why: 'Next project', start: '2027-01-01', due: '2027-03-31', keyResults: [{ metric: 'Hours', unit: 'hours', baseline: 0, target: 40 }] })).toEqual([]);
    expect(smartHints({ title: 'Deliver a CAP service', why: 'x', start: '2027-01-01', due: '2027-12-31', keyResults: [{ metric: 'L', unit: 'level', baseline: 1, target: 5 }] }))
      .toEqual(['More than 6 months away: split it into a goal for this quarter.', '"L": levels go from 0 to 4.']);
  });
});

describe('skills', () => {
  const skills = [rec({ id: 'cap', type: 'skill', name: 'CAP (Node.js)', category: 'BTP' }), rec({ id: 'rap', type: 'skill', name: 'RAP', category: 'ABAP' }), rec({ id: 'git', type: 'skill', name: 'Git', category: 'Foundations' })];
  const a = (memberId: string, skillId: string, level: number, extra: any = {}) => rec({ id: `sk-${memberId}-${skillId}`, type: 'skillAssessment', memberId, skillId, level, assessedOn: '2027-01-10', ...extra });
  it('gaps: nearest target date first, then the biggest gap', () => {
    const all = [a('m1', 'cap', 1, { target: 3 }), a('m1', 'rap', 0, { target: 2, targetBy: '2027-03-31' }), a('m1', 'git', 3, { target: 3 }), a('m2', 'cap', 0, { target: 4 })];
    expect(gaps('m1', skills, all).map(g => g.skill.id)).toEqual(['rap', 'cap']);
  });
  it('strength counts members at level 3 or more', () => {
    expect(strength('cap', ['m1', 'm2', 'm3'], [a('m1', 'cap', 3), a('m2', 'cap', 4), a('m3', 'cap', 2)])).toBe(2);
  });
  it('an assessment keeps one history entry per day', () => {
    const r1 = assess(undefined, { level: 1, source: 'self', on: '2027-01-10' });
    const r2 = assess({ ...a('m1', 'cap', 1), history: r1.history }, { level: 2, target: 3, source: 'lead', on: '2027-01-10' });
    const r3 = assess({ ...a('m1', 'cap', 2), history: r2.history }, { level: 3, source: 'evidence', on: '2027-02-01' });
    expect(r3.history).toEqual([{ on: '2027-01-10', level: 2, source: 'lead' }, { on: '2027-02-01', level: 3, source: 'evidence' }]);
  });
  it('the SAP pack has unique names', () => {
    const names = SAP_SKILLS.flatMap(c => c.names);
    expect(new Set(names).size).toBe(names.length);
    // every skill a path template links to is in the pack
    for (const t of PATH_TEMPLATES) for (const s of t.steps) for (const n of s.skills ?? []) expect(names).toContain(n);
    expect(stepDue('2027-01-04', 1)).toBe('2027-04-04');
  });
});

describe('learning pace, ETA, paths and stalled (§11.9)', () => {
  const logs = [log('a', '2027-01-20', 3), log('b', '2027-01-27', 5, { itemId: 'i1' }), log('c', '2027-02-08', 4, { itemId: 'i1' }), log('d', '2026-12-01', 20)];
  it('pace is the last 28 days ÷ 4', () => {
    expect(pace(logs, 'm1', '2027-02-10')).toBe(3); // 12 h in 28 days
    expect(pace(logs, 'm2', '2027-02-10')).toBe(0);
  });
  it('ETA: remaining planned hours at the pace, late against the due date; no pace or no hours → no ETA', () => {
    expect(itemEta(item('i1', { status: 'in-progress', plannedHours: 30, due: '2027-03-01' }), logs, '2027-02-10')).toEqual({ kind: 'date', on: '2027-03-31', late: true }); // 21 h ÷ 3 h/wk = 7 weeks
    expect(itemEta(item('i2', { status: 'planned' }), logs, '2027-02-10')).toEqual({ kind: 'none', why: 'no-hours' });
    expect(etaFor(5, 0, '2027-02-10')).toEqual({ kind: 'none', why: 'no-pace' });
    expect(itemEta(item('i3', { status: 'done', doneOn: '2027-01-30' }), logs, '2027-02-10')).toEqual({ kind: 'done', on: '2027-01-30' });
  });
  it('paths group by name, in order, with progress by hours', () => {
    const items = [
      item('i1', { path: 'CAP', order: 2, plannedHours: 30, status: 'in-progress' }),
      item('i0', { path: 'CAP', order: 1, plannedHours: 10, status: 'done', doneOn: '2027-01-10' }),
      item('x', { plannedHours: 2 }),
      item('dropped', { path: 'CAP', order: 3, plannedHours: 50, status: 'dropped' }),
    ];
    const [cap, other] = paths(items, logs, 'm1', '2027-02-10');
    expect(cap.items.map(i => i.id)).toEqual(['i0', 'i1']);
    expect([cap.name, cap.done, cap.total, cap.pct, cap.hoursLeft]).toEqual(['CAP', 1, 2, 48, 21]); // (40 − 21) ÷ 40
    expect(other.name).toBe('Other learning');
  });
  it('stalled: in progress for 3 weeks and no hours in the last 3 weeks', () => {
    const going = [item('i1', { status: 'in-progress', start: '2027-01-01' })];
    expect(stalled('m1', going, logs, '2027-02-20')).toBeNull();           // last log 8 Feb
    expect(stalled('m1', going, logs, '2027-03-02')).toEqual({ since: '2027-02-08', days: 22 });
    expect(stalled('m1', [item('i1', { status: 'in-progress', start: '2027-02-20' })], [], '2027-03-02')).toBeNull(); // started 10 days ago
    expect(stalled('m1', [item('i1', { status: 'planned', start: '2027-01-01' })], [], '2027-03-02')).toBeNull();
  });
});

describe('nudges R08, R09, R19', () => {
  const td = (growth: GrowthCtx, over: Partial<TeamData> = {}): TeamData => ({
    today: '2027-02-15', hour: 10, settings, members: team, stakeholders: [], oneOnOnes: [], wins: [], points: [], notes: [], reflections: [],
    nudgeStates: [], lastExportAt: '2027-02-14T10:00:00Z', syncOn: true, growth, ...over,
  });
  const of = (d: TeamData, rule: string) => activeNudges(d).filter(n => n.rule === rule);

  it('R08 when a goal is off track; R19 for members without an active goal (a draft is named)', () => {
    const d = td(ctx({ goals: [goal('g1', { keyResults: [kr('k1', { current: 4 })] }), goal('g2', { memberId: 'm2', status: 'draft', title: 'Learn RAP' })] }));
    expect(of(d, 'R08').map(n => [n.title, n.why])).toEqual([["Asha's goal is off track: Be project-ready on CAP", '10% done, 51% of the time gone. Talk about it in the next 1:1; adjust the plan or the target.']]);
    expect(of(d, 'R19').map(n => [n.memberIds[0], n.actions[0].href])).toEqual([['m2', '#/goals/g2'], ['m3', '#/goals/new/m3']]);
  });
  it('R19 waits 14 days after a member joins', () => {
    const fresh = rec({ id: 'm9', type: 'member', name: 'New Person' }, '2027-02-10');
    expect(of(td(ctx(), { members: [fresh] }), 'R19')).toEqual([]);
  });
  it('R09 when learning stalls', () => {
    const d = td(ctx({ items: [item('i1', { status: 'in-progress', start: '2027-01-01' })], logs: [log('a', '2027-01-10', 2)] }));
    expect(of(d, 'R09').map(n => n.key)).toEqual(['R09:m1:2027-01-10']);
  });
});
