import { describe, expect, it } from 'vitest';
import { capacity, weekAlloc, weekLoad, type AllocCtx } from '../../src/core/calc/alloc';
import { bridgeDays, coverageDay, coverageRange, leaveConflicts, leaveDays, leaveStats, periodPlan, planPeriods, redStretches, type CoverageCtx, knownOthers } from '../../src/core/calc/leave';
import { activeNudges } from '../../src/core/calc/nudges';
import type { TeamData } from '../../src/core/calc/people';
import { reminderEvents } from '../../src/core/calc/reminders';
import { compliance, dueDates, dueSummary, expectedOn, reminderText, streak } from '../../src/core/calc/timesheets';
import { buildIcs, fold } from '../../src/core/io/ics';
import { checkRecord } from '../../src/core/model/validate';

const base = (id: string, created = '2026-09-01') => ({ id, createdAt: `${created}T09:00:00.000Z`, updatedAt: `${created}T09:00:00.000Z`, rev: 1, dev: 'D' });
const rec = (r: any, created?: string) => { const { record, errors } = checkRecord({ ...base(r.id, created), ...r }); if (errors.length) throw new Error(errors.join(' ')); return record as any; };
const settings = rec({ id: 'settings', type: 'settings', setupDone: true, defaultCalendarId: 'cal' });
// Fri 1 Jan and Tue 26 Jan 2027 are holidays; Wed 27 Jan is optional; Christmas is a peak period
const cal = rec({ id: 'cal', type: 'holidayCalendar', name: 'Office',
  holidays: [{ date: '2026-12-25', name: 'Christmas' }, { date: '2027-01-01', name: 'New Year' }, { date: '2027-01-26', name: 'Republic Day' }, { date: '2027-01-27', name: 'Optional', optional: true }],
  peaks: [{ name: 'Year end', start: '2026-12-24', end: '2027-01-01' }] });
const team = ['Asha Rao', 'Ben Thomas', 'Chen Li', 'Dev Patel', 'Eva Gomes'].map((name, i) => rec({ id: `m${i + 1}`, type: 'member', name }));
const [asha, ben, chen] = team;
const leave = (id: string, memberId: string, start: string, end = start, extra: any = {}) => rec({ id, type: 'leave', memberId, start, end, ...extra });
const ctx = (over: Partial<CoverageCtx> = {}): CoverageCtx => ({
  settings, calendars: [cal], projects: [rec({ id: 'p1', type: 'project', name: 'S/4', kind: 'billable' })], allocations: [], workloads: [], leaves: [], dutyDays: [], ...over,
});

describe('leave records', () => {
  it('validates and keeps a one-day half day as one flag', () => {
    expect(checkRecord({ ...base('l'), type: 'leave', memberId: 'm1', start: '2027-01-10', end: '2027-01-05' } as any).errors).toEqual(['The last day cannot be before the first.']);
    const r: any = checkRecord({ ...base('l'), type: 'leave', memberId: 'm1', start: '2027-01-05', halfEnd: true } as any).record;
    expect([r.end, r.halfStart, r.halfEnd, r.status, r.kind]).toEqual(['2027-01-05', true, undefined, 'approved', 'planned']);
  });
});

describe('leave days and capacity', () => {
  it('counts working days only, half days as 0.5, optional holidays as working', () => {
    const l = leave('l1', 'm1', '2027-01-22', '2027-01-27');
    expect(leaveDays(l, asha, ctx())).toBe(3); // Fri 22, Mon 25, Wed 27 (Tue 26 holiday)
    expect(leaveDays(leave('l2', 'm1', '2027-01-22', '2027-01-27', { halfStart: true }), asha, ctx())).toBe(2.5);
    expect(leaveDays(leave('l3', 'm1', '2027-01-22', '2027-01-27', { status: 'cancelled' }), asha, ctx())).toBe(0);
  });
  it('takes leave hours off capacity and allocated hours, the % stays', () => {
    const c: AllocCtx = { ...ctx(), leaves: [leave('l1', 'm1', '2027-01-04', '2027-01-05', { halfEnd: true })],
      allocations: [rec({ id: 'a', type: 'allocation', memberId: 'm1', projectId: 'p1', start: '2027-01-01', end: '2027-03-31', percent: 100, layer: 'smartsheet' })] };
    expect(capacity(asha, '2027-01-04', c)).toBe(28);
    expect(weekAlloc(asha, '2027-01-04', c)).toMatchObject({ confirmed: 100, capacity: 28 });
    expect(weekLoad(asha, '2027-01-04', c).allocatedHours).toBe(28);
    expect(capacity(ben, '2027-01-04', c)).toBe(40);
  });
  it('sums the year and finds the last and next break', () => {
    const c = ctx();
    const ls = [leave('a', 'm1', '2027-02-01', '2027-02-03'), leave('b', 'm1', '2027-03-15', '2027-03-15', { kind: 'sick' }), leave('c', 'm1', '2027-06-07', '2027-06-11')];
    expect(leaveStats(asha, ls, '2027-04-01', c)).toMatchObject({ taken: 4, ahead: 5, sick: 1, lastBreak: '2027-02-03' });
    expect(leaveStats(asha, ls, '2027-04-01', c).nextBreak?.id).toBe('c');
  });
});

describe('coverage', () => {
  it('is amber at the rule, red below it, off on weekends and shared holidays', () => {
    const two = ctx({ leaves: [leave('1', 'm1', '2027-01-05'), leave('2', 'm2', '2027-01-05')] });
    expect(coverageDay('2027-01-05', team, two)).toMatchObject({ level: 'amber', pct: 60, present: 3 });
    const three = ctx({ leaves: [...two.leaves, leave('3', 'm3', '2027-01-05', '2027-01-05', { halfStart: true })] });
    expect(coverageDay('2027-01-05', team, three)).toMatchObject({ level: 'red', pct: 50 });
    expect(coverageDay('2027-01-05', team, ctx())).toMatchObject({ level: 'ok', pct: 100 });
    expect(coverageDay('2027-01-09', team, ctx()).level).toBe('off');
    expect(coverageDay('2027-01-26', team, ctx()).level).toBe('off');
  });
  it('is red when a billable project has nobody at work', () => {
    const c = ctx({ leaves: [leave('1', 'm1', '2027-01-05')],
      allocations: [rec({ id: 'a', type: 'allocation', memberId: 'm1', projectId: 'p1', start: '2027-01-01', end: '2027-03-31', percent: 100, layer: 'smartsheet' })] });
    const d = coverageDay('2027-01-05', team, c);
    expect([d.level, d.pct, d.projectGaps.map(p => p.name)]).toEqual(['red', 80, ['S/4']]);
  });
  it('lists projects that lose someone; a named backup (team or outside) closes the gap', () => {
    const allocations = [rec({ id: 'a', type: 'allocation', memberId: 'm1', projectId: 'p1', start: '2027-01-01', end: '2027-03-31', percent: 100, layer: 'smartsheet' })];
    const c = ctx({ leaves: [leave('1', 'm1', '2027-01-05')], allocations });
    const d = coverageDay('2027-01-05', team, c);
    expect(d.projectsOut.map(p => [p.project.name, p.out.map(m => m.id), p.stillIn.length, p.backup])).toEqual([['S/4', ['m1'], 0, undefined]]);
    const duty = rec({ id: 'duty-2027-01-05', type: 'dutyDay', date: '2027-01-05', memberIds: [], byProject: [{ projectId: 'p1', memberIds: [], others: ['Priya K'] }, { projectId: 'p2', memberIds: [], others: [] }] });
    expect(duty.byProject).toEqual([{ projectId: 'p1', memberIds: [], others: ['Priya K'] }]); // empty entries dropped
    const covered = coverageDay('2027-01-05', team, { ...c, dutyDays: [duty] });
    expect([covered.level, covered.projectGaps.length, covered.projectsOut[0].backup?.others]).toEqual(['ok', 0, ['Priya K']]);
    expect(knownOthers([duty])).toEqual(['Priya K']);
    const sugg = rec({ ...duty, byProject: [{ projectId: 'p1', memberIds: [], others: ['Priya K'], tentative: true }] });
    expect(coverageDay('2027-01-05', team, { ...c, dutyDays: [sugg] }).projectGaps.length).toBe(1); // only a suggestion
    expect(coverageDay('2027-01-06', team, c).projectsOut).toEqual([]);
  });
  it('warns about the days a new leave would break', () => {
    const c = ctx({ leaves: [leave('1', 'm1', '2027-01-04', '2027-01-08'), leave('2', 'm2', '2027-01-06', '2027-01-07')] });
    const hit = leaveConflicts({ memberId: 'm3', start: '2027-01-04', end: '2027-01-08' }, team, c);
    expect(hit.map(d => d.date)).toEqual(['2027-01-06', '2027-01-07']);
    expect(hit[0].away.map(a => a.member.id).sort()).toEqual(['m1', 'm2', 'm3']);
    expect(leaveConflicts({ memberId: 'm3', start: '2027-01-11', end: '2027-01-12' }, team, c)).toEqual([]);
  });
  it('groups red days into stretches across weekends', () => {
    const c = ctx({ leaves: ['m1', 'm2', 'm3'].map((m, i) => leave(`l${i}`, m, '2027-01-07', '2027-01-11')) });
    const st = redStretches(coverageRange('2027-01-04', '2027-01-15', team, c));
    expect(st.map(s => s.map(d => d.date))).toEqual([['2027-01-07', '2027-01-08', '2027-01-11']]);
  });
});

describe('peaks and bridge days', () => {
  it('finds bridge days next to holidays', () => {
    expect(bridgeDays('2027-01-01', '2027-02-28', ctx())).toEqual(['2027-01-25']); // Sun – Mon – Tue holiday
  });
  it('lists peak periods and bridge days with expected coverage and duty', () => {
    const periods = planPeriods('2026-12-20', '2027-01-31', team, ctx());
    expect(periods.map(p => `${p.kind}:${p.start}`)).toEqual(['peak:2026-12-24', 'bridge:2027-01-25']);
    const c = ctx({ leaves: [leave('1', 'm1', '2026-12-28', '2026-12-31'), leave('2', 'm2', '2026-12-28', '2026-12-31'), leave('3', 'm3', '2026-12-29')],
      dutyDays: [rec({ id: 'duty-2026-12-28', type: 'dutyDay', date: '2026-12-28', memberIds: ['m4'] })] });
    const plan = periodPlan(periods[0], team, c);
    expect(plan.workDays.map(d => d.date)).toEqual(['2026-12-24', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31']);
    expect(plan.lowest).toMatchObject({ date: '2026-12-29', pct: 40 });
    expect(plan.noDuty.length).toBe(4);
  });
});

describe('timesheets', () => {
  it('makes due dates: Fridays, month end, holidays move to the day before', () => {
    const d = dueDates('2026-12-21', '2027-03-05', ctx());
    const at = (x: string) => d.find(y => y.date === x)?.kinds;
    expect(at('2026-12-24')).toEqual(['weekly']); // Fri 25 Dec is a holiday
    expect(at('2026-12-31')).toEqual(['weekly', 'month-end']); // Fri 1 Jan holiday + December month end
    expect(at('2027-01-29')).toEqual(['weekly', 'month-end']); // 31 Jan is a Sunday
    expect(at('2027-02-26')).toEqual(['weekly', 'month-end']);
    expect(at('2027-01-08')).toEqual(['weekly']);
    expect(d.length).toBe(11);
    const cal2 = dueDates('2027-01-25', '2027-02-05', ctx({ settings: { ...settings, monthEndRule: 'last-calendar' } }));
    expect(cal2.map(x => `${x.date}:${x.kinds.join('+')}`)).toEqual(['2027-01-29:weekly', '2027-01-31:month-end', '2027-02-05:weekly']);
  });
  it('expects members at work that day, and sums the checklist', () => {
    const c = ctx({ leaves: [leave('1', 'm1', '2027-01-08'), leave('2', 'm2', '2027-01-08', '2027-01-08', { halfStart: true })] });
    const due = { date: '2027-01-08', kinds: ['weekly' as const] };
    expect(expectedOn(due.date, team, c).map(m => m.id)).toEqual(['m2', 'm3', 'm4', 'm5']);
    const checks = [rec({ id: 'ts-2027-01-08-m2', type: 'timesheetCheck', memberId: 'm2', due: '2027-01-08', status: 'submitted' }),
      rec({ id: 'ts-2027-01-08-m3', type: 'timesheetCheck', memberId: 'm3', due: '2027-01-08', status: 'missing' })];
    expect(dueSummary(due, team, checks, c)).toMatchObject({ done: 1, missing: 1, unchecked: 2 });
  });
  it('compliance and streaks', () => {
    const ck = (due: string, status: string, memberId = 'm1') => rec({ id: `ts-${due}-${memberId}`, type: 'timesheetCheck', memberId, due, status });
    const checks = [ck('2027-01-08', 'submitted'), ck('2027-01-15', 'late'), ck('2027-01-22', 'excused'), ck('2027-01-29', 'submitted'), ck('2027-02-05', 'submitted'), ck('2027-01-08', 'missing', 'm2')];
    expect(compliance(checks, ['m1'], '2027-01-01', '2027-01-31')).toEqual({ pct: 67, submitted: 2, late: 1, missing: 0, excused: 1 });
    expect(compliance(checks, ['m1', 'm2'], '2027-01-01', '2027-01-31').pct).toBe(50);
    expect(compliance(checks, ['m3'], '2027-01-01', '2027-01-31').pct).toBeUndefined();
    expect(streak('m1', checks, '2027-02-05')).toBe(2);
    expect(streak('m1', checks, '2027-01-12')).toBe(1);
  });
  it('writes the reminder messages', () => {
    const t = reminderText({ date: '2027-01-29', kinds: ['weekly', 'month-end'] }, settings, '2027-01-29', [ben, chen]);
    expect(t.team).toBe('Hi team, a friendly reminder: please submit your timesheet for the week and the month today by 6 pm. Thank you!');
    expect(t.direct).toContain('Hi Ben, Chen, I don');
  });
});

describe('nudges R05, R06, R07', () => {
  const td = (c: CoverageCtx, over: Partial<TeamData> = {}): TeamData => ({
    today: '2026-12-21', hour: 10, settings, members: team, stakeholders: [], oneOnOnes: [], wins: [], points: [], notes: [], reflections: [],
    nudgeStates: [], lastExportAt: '2026-12-20T10:00:00Z', syncOn: true, alloc: c, batches: [], dutyDays: c.dutyDays, timesheetChecks: [], ...over,
  });
  const of = (d: TeamData, rule: string) => activeNudges(d).filter(n => n.rule === rule);

  it('R06: a peak period without duty, and a red stretch outside it', () => {
    const c = ctx({ leaves: ['m1', 'm2', 'm3'].map((m, i) => leave(`l${i}`, m, '2027-01-12', '2027-01-13')) });
    const n = of(td(c), 'R06');
    expect(n.map(x => x.title)).toEqual(['Agree a coverage plan for 24 Dec – 1 Jan', 'Agree a coverage plan for 12 Jan – 13 Jan']);
    expect(n[0].actions[0].href).toBe('#/leave/plan/2026-12-24');
    expect(n[1].why).toContain('Only 40% of the team at work on Tue 12 Jan (Asha, Ben, Chen out)');
    // everyone on duty → the peak nudge goes
    const duty = ['2026-12-24', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'].map(date => rec({ id: `duty-${date}`, type: 'dutyDay', date, memberIds: ['m4'] }));
    expect(of(td({ ...c, dutyDays: duty }), 'R06').length).toBe(1);
  });
  it('R07: due today from the set hour, and an unfinished check after', () => {
    const c = ctx();
    const fri = td(c, { today: '2027-01-08', hour: 15, timesheetChecks: [rec({ id: 'ts-2027-01-08-m1', type: 'timesheetCheck', memberId: 'm1', due: '2027-01-08', status: 'submitted' })] });
    expect(of(fri, 'R07').map(n => n.title)).toEqual(['Timesheets due today: 1 of 5 confirmed']);
    expect(of({ ...fri, hour: 14 }, 'R07')).toEqual([]);
    expect(of(td(c, { today: '2027-01-11' }), 'R07').map(n => n.title)).toEqual(['Finish the timesheet check of Fri 8 Jan']);
  });
  it('R05: only once leave is tracked, and not with a break coming', () => {
    expect(of(td(ctx()), 'R05')).toEqual([]);
    const tracked = ctx({ leaves: [{ ...leave('x', 'm5', '2026-07-01', '2026-07-03'), createdAt: '2026-07-01T09:00:00Z' }, leave('y', 'm2', '2027-01-04')] });
    const n = of(td(tracked, { today: '2027-01-20' }), 'R05');
    expect(n.map(x => x.memberIds[0])).toEqual(['m1', 'm3', 'm4', 'm5']);
    expect(n.at(-1)!.why).toBe('No leave in 201 days (last day off 3 Jul).');
  });
});

describe('calendar file', () => {
  it('folds long lines at 75 octets', () => {
    const f = fold('DESCRIPTION:' + 'é'.repeat(60));
    expect(f.split('\r\n ').every(l => new TextEncoder().encode(l).length <= 75)).toBe(true);
    expect(f.replace(/\r\n /g, '')).toBe('DESCRIPTION:' + 'é'.repeat(60));
  });
  it('writes events with stable ids, alarms and recurrence', () => {
    const ev = reminderEvents({ timesheets: true, weeklyReport: false, monthlyReport: true, reflection: true, oneOnOnes: true }, '2026-12-21', ctx(), [asha], []);
    expect(ev.filter(e => e.uid.startsWith('ts-')).length).toBeGreaterThan(55);
    expect(ev.find(e => e.uid === 'ts-2026-12-31@team-compass')).toMatchObject({ time: '15:00', title: 'Timesheets due (weekly + month end)' });
    expect(ev.find(e => e.uid === 'one-on-one-m1@team-compass')).toMatchObject({ date: '2026-12-21', rrule: 'FREQ=DAILY;INTERVAL=14' });
    const ics = buildIcs(ev.slice(0, 1), { name: 'Team, reminders', stamp: '2026-12-21T10:11:12.345Z' });
    expect(ics).toContain('X-WR-CALNAME:Team\\, reminders\r\n');
    expect(ics).toContain('DTSTART:20261224T150000\r\nDTEND:20261224T151500\r\n');
    expect(ics).toContain('DTSTAMP:20261221T101112Z');
    expect(ics).toContain('TRIGGER:-PT0M');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });
});
