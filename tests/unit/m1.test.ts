import { describe, expect, it } from 'vitest';
import { activeNudges, RULES } from '../../src/core/calc/nudges';
import { byOneOnOneUrgency, oneOnOneTiming, pointFlag, promptTopics, weekStartOf, type TeamData } from '../../src/core/calc/people';
import { followUpMessage, habitsForWeek, thanksMessage } from '../../src/core/calc/lead';
import { checkRecord } from '../../src/core/model/validate';
import { mindsetOfWeek, MINDSET } from '../../src/core/content/coach';

const base = (id: string, created = '2026-11-01') => ({ id, createdAt: `${created}T09:00:00.000Z`, updatedAt: `${created}T09:00:00.000Z`, rev: 1, dev: 'D' });
const member = (id: string, name: string, extra: any = {}) => checkRecord({ ...base(id), type: 'member', name, ...extra } as any).record as any;
const settings = checkRecord({ ...base('settings'), type: 'settings', setupDone: true } as any).record as any;

function data(over: Partial<TeamData> = {}): TeamData {
  return {
    today: '2027-01-06', hour: 10, settings, members: [member('m1', 'Asha Rao'), member('m2', 'Ben Thomas')], stakeholders: [],
    oneOnOnes: [], wins: [], points: [], notes: [], reflections: [], nudgeStates: [], lastExportAt: '2027-01-05T10:00:00Z', syncOn: true, ...over,
  };
}
const one = (id: string, memberId: string, date: string, extra: any = {}) => checkRecord({ ...base(id), type: 'oneOnOne', withMemberId: memberId, date, status: 'done', ...extra } as any).record as any;
const win = (id: string, memberIds: string[], date: string) => checkRecord({ ...base(id), type: 'win', memberIds, date, title: 'Did a thing' } as any).record as any;
const point = (id: string, extra: any, created = '2026-12-20') => checkRecord({ ...base(id, created), type: 'openPoint', title: 'Point ' + id, ...extra } as any).record as any;

describe('M1 records', () => {
  it('validates wins, points, notes and 1:1s', () => {
    expect(checkRecord({ ...base('w'), type: 'win', memberIds: [], date: '2027-01-01', title: '' } as any).errors).toEqual(['What was the win?', 'Pick who it is for.']);
    expect((checkRecord({ ...base('w'), type: 'win', memberIds: ['m1'], date: '2027-01-01', title: 'x', size: 'big' } as any).record as any).inReport).toBe(true);
    expect((checkRecord({ ...base('p'), type: 'openPoint', title: 'x', status: 'done' } as any).record as any).owner).toEqual({ kind: 'me' });
    expect(checkRecord({ ...base('n'), type: 'note', date: '2027-01-01', text: 'x', forOneOnOne: true, memberIds: [] } as any).errors).toContain('Pick whose 1:1 it is for.');
    expect(checkRecord({ ...base('o'), type: 'oneOnOne', date: '2027-01-01' } as any).errors).toContain('A 1:1 needs a person.');
    const o = checkRecord({ ...base('o'), type: 'oneOnOne', withMemberId: 'm1', date: '2027-01-01', pulse: { mood: 9, stress: 2 } } as any).record as any;
    expect(o.pulse).toEqual({ mood: undefined, workload: undefined, stress: 2, actualHours: undefined });
  });
});

describe('1:1 timing', () => {
  it('uses the agreed next date, else the cadence', () => {
    const m = member('m1', 'Asha', { oneOnOneCadenceDays: 14 });
    expect(oneOnOneTiming(m, [one('o1', 'm1', '2026-12-20')], '2027-01-06')).toMatchObject({ last: '2026-12-20', daysSince: 17, dueOn: '2027-01-03', overdueBy: 3 });
    expect(oneOnOneTiming(m, [one('o1', 'm1', '2026-12-20', { nextDate: '2027-01-10' })], '2027-01-06').overdueBy).toBe(-4);
    expect(oneOnOneTiming(m, [one('o1', 'm1', '2026-12-20', { status: 'draft' })], '2027-01-06').last).toBeUndefined();
  });
  it('a missed 1:1 is not held, and moves the due date to its new date', () => {
    const m = member('m1', 'Asha', { oneOnOneCadenceDays: 14 });
    const held = one('o1', 'm1', '2026-12-10');
    const missed = one('x1', 'm1', '2026-12-24', { status: 'missed', missedBy: 'member', nextDate: '2027-01-08', summary: 'On leave' });
    expect(missed.status).toBe('missed');
    expect(missed.missedBy).toBe('member');
    const t = oneOnOneTiming(m, [held, missed], '2027-01-06');
    expect(t).toMatchObject({ last: '2026-12-10', dueOn: '2027-01-08', overdueBy: -2 });
    expect(t.missed?.id).toBe('x1');
    // without a new date: cadence from the planned day
    expect(oneOnOneTiming(m, [held, { ...missed, nextDate: undefined }], '2027-01-06').dueOn).toBe('2027-01-07');
    // a 1:1 held after the missed one takes over
    expect(oneOnOneTiming(m, [held, missed, one('o2', 'm1', '2027-01-05')], '2027-01-06')).toMatchObject({ last: '2027-01-05', dueOn: '2027-01-19' });
    expect(oneOnOneTiming(m, [held, missed, one('o2', 'm1', '2027-01-05')], '2027-01-06').missed).toBeUndefined();
    // never held, but missed: not a "first 1:1" any more, due on the new date
    const t2 = oneOnOneTiming(m, [missed], '2027-01-06');
    expect(t2.last).toBeUndefined();
    expect(t2.dueOn).toBe('2027-01-08');
    // the reason is kept only for missed ones
    expect(one('o3', 'm1', '2027-01-05', { missedBy: 'me' }).missedBy).toBeUndefined();
  });
  it('puts never-met then most overdue first', () => {
    const d = data({ members: [member('a', 'A'), member('b', 'B'), member('c', 'C')], oneOnOnes: [one('1', 'a', '2026-12-01'), one('2', 'b', '2026-12-30')] });
    expect(byOneOnOneUrgency(d.members, d.oneOnOnes, d.today).map(x => x.member.id)).toEqual(['c', 'a', 'b']);
  });
});

describe('weeks, points, prompts', () => {
  it('finds the week start', () => {
    expect(weekStartOf('2027-01-06', 1)).toBe('2027-01-04'); // Wed → Mon
    expect(weekStartOf('2027-01-04', 1)).toBe('2027-01-04');
    expect(weekStartOf('2027-01-06', 0)).toBe('2027-01-03');
  });
  it('flags overdue and old points', () => {
    expect(pointFlag(point('a', { due: '2027-01-01' }), '2027-01-06')).toBe('overdue');
    expect(pointFlag(point('b', {}, '2026-12-01'), '2027-01-06')).toBe('old');
    expect(pointFlag(point('c', {}, '2027-01-01'), '2027-01-06')).toBe(null);
    expect(pointFlag(point('d', { due: '2027-01-01', status: 'done' }), '2027-01-06')).toBe(null);
  });
  it('picks workload questions after a heavy pulse', () => {
    expect(promptTopics({ daysSinceWin: 3, lastPulse: { workload: 5 }, newToSap: false })[0]).toBe('workload');
    expect(promptTopics({ newToSap: true })[0]).toBe('wins');
  });
  it('rotates the mindset card weekly', () => {
    const a = mindsetOfWeek('2027-01-04'), b = mindsetOfWeek('2027-01-11');
    expect((b.index - a.index + MINDSET.length) % MINDSET.length).toBe(1);
  });
});

describe('nudges', () => {
  const run = (id: string, d: TeamData) => RULES.find(r => r.id === id)!.run(d);
  it('R01 fires for overdue and first 1:1s, not for just-added members', () => {
    const d = data({ members: [member('m1', 'Asha'), member('m2', 'Ben'), { ...member('m3', 'New'), createdAt: '2027-01-05T09:00:00Z' }], oneOnOnes: [one('o', 'm1', '2026-12-01'), one('p', 'm2', '2027-01-02')] });
    const n = run('R01', d);
    expect(n.map(x => x.title)).toEqual(['1:1 overdue: Asha']);
    expect(n[0].priority).toBe('now');
    // missed and moved: quiet until the new date has passed (plus grace), then says it was missed
    const mis = (next: string) => data({ members: [member('m1', 'Asha')], oneOnOnes: [one('o', 'm1', '2026-12-01'), one('x', 'm1', '2026-12-20', { status: 'missed', missedBy: 'me', nextDate: next })] });
    expect(run('R01', mis('2027-01-08'))).toEqual([]);
    expect(run('R01', mis('2026-12-27'))[0].why).toContain('was missed');
    const d2 = data({ members: [member('m9', 'Zed')] });
    expect(run('R01', d2)[0].title).toBe('First 1:1 with Zed');
  });
  it('R02 / R22: wins', () => {
    const d = data({ wins: [win('w', ['m1'], '2027-01-02')] });
    expect(run('R02', d).map(n => n.memberIds[0])).toEqual(['m2']);
    const fri = data({ today: '2027-01-08', wins: [win('w', ['m1'], '2027-01-05')] });
    expect(run('R02', fri)).toEqual([]);
    expect(run('R22', fri)[0].memberIds).toEqual(['m2']);
  });
  it('R10 manager points and R25 promises', () => {
    const mgr = checkRecord({ ...base('s1'), type: 'stakeholder', name: 'Boss', relation: 'manager' } as any).record as any;
    const d = data({ stakeholders: [mgr], points: [
      point('a', { audience: 'manager' }, '2026-12-20'),
      point('b', { owner: { kind: 'stakeholder', id: 's1' }, followedUpOn: '2027-01-02' }, '2026-12-01'),
      point('c', { memberIds: ['m1'], due: '2027-01-05' }),
      point('d', { memberIds: ['m1'], due: '2027-01-05', status: 'done' }),
    ] });
    expect(run('R10', d).map(n => n.key.split(':')[1])).toEqual(['a']);
    expect(run('R25', d).map(n => n.title)).toEqual(['Keep your promise: Point c']);
  });
  it('R16 only from Friday 17:00; R24 when no recent export', () => {
    expect(run('R16', data({ today: '2027-01-08', hour: 16 }))).toEqual([]);
    expect(run('R16', data({ today: '2027-01-08', hour: 17 }))).toHaveLength(1);
    expect(run('R24', data({ lastExportAt: null }))[0].priority).toBe('fyi');
    expect(run('R24', data({ lastExportAt: null, syncOn: false }))[0].priority).toBe('week');
  });
  it('snoozed and dismissed nudges stay hidden for that cycle only', () => {
    const d = data({ members: [member('m1', 'Asha')], oneOnOnes: [one('o', 'm1', '2026-12-01')], lastExportAt: '2027-01-06T00:00:00Z', wins: [win('w', ['m1'], '2027-01-05')] });
    const [n] = activeNudges(d);
    expect(n.rule).toBe('R01');
    const st = (x: any) => ({ ...base('x'), type: 'nudgeState', key: n.key, ...x });
    expect(activeNudges({ ...d, nudgeStates: [st({ snoozedUntil: '2027-01-07' })] })).toEqual([]);
    expect(activeNudges({ ...d, today: '2027-01-07', nudgeStates: [st({ snoozedUntil: '2027-01-07' })] })).toHaveLength(1);
    expect(activeNudges({ ...d, nudgeStates: [st({ dismissedOn: '2027-01-06' })] })).toEqual([]);
  });
});

describe('lead coach', () => {
  it('scores the weekly habits from data and manual ticks', () => {
    const d = data({
      oneOnOnes: [one('a', 'm1', '2027-01-04'), one('b', 'm2', '2027-01-05')],
      wins: [win('w1', ['m1', 'm2'], '2027-01-05')],
      reflections: [checkRecord({ ...base('reflection-2027-01-04'), type: 'leadReflection', weekStart: '2027-01-04', habits: { learning: true }, done: true } as any).record as any],
    });
    const { habits, score } = habitsForWeek(d, '2027-01-04');
    expect(habits.filter(h => h.done).map(h => h.id)).toEqual(['oneOnOnes', 'recognised', 'managerPoints', 'promises', 'learning', 'reflection']);
    expect(score).toBe(67);
  });
  it('does not count a member added in the last few days as a missed 1:1', () => {
    const fresh = { ...member('m3', 'Cara'), createdAt: '2027-01-05T09:00:00.000Z' };
    const d = data({ members: [fresh], wins: [win('w1', ['m3'], '2027-01-05')] });
    expect(habitsForWeek(d, '2027-01-04').habits.find(h => h.id === 'oneOnOnes')!.done).toBe(true);
    const old = data({ members: [member('m1', 'Asha')] });
    expect(habitsForWeek(old, '2027-01-04').habits.find(h => h.id === 'oneOnOnes')).toMatchObject({ done: false, detail: 'Due: Asha' });
  });
  it('writes the follow-up and thanks messages', () => {
    const m = member('m1', 'Asha Rao');
    const msg = followUpMessage({ member: m, stakeholders: [], nextDate: '2027-01-20',
      points: [point('a', { memberIds: ['m1'], due: '2027-01-08' }), point('b', { owner: { kind: 'member', id: 'm1' } })],
      wins: [checkRecord({ ...base('w'), type: 'win', memberIds: ['m1'], date: '2027-01-06', title: 'Finished the CDS exercise' } as any).record as any] });
    expect(msg).toContain('Hi Asha, thanks for our 1:1 today.');
    expect(msg).toContain('• Point a (me, by Fri 8 Jan)');
    expect(msg).toContain('• Point b (you)');
    expect(msg).toContain('Well done on this, it really helps:\n• Finished the CDS exercise');
    expect(msg).toContain('Next 1:1: Wed 20 Jan.');
    const w = checkRecord({ ...base('w'), type: 'win', memberIds: ['m1', 'm2'], date: '2027-01-06', title: 'Demo to the PM' } as any).record as any;
    expect(thanksMessage(w, [m, member('m2', 'Ben Thomas')], 'team')).toBe('Shout-out to Asha and Ben: Demo to the PM. Thank you! 👏');
  });
});
