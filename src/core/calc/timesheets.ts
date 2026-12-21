// Timesheet due dates and compliance (PRD §6.11, §11.5). Pure functions over the data.
import { DEFAULTS } from '../../config';
import { addDays, weekday, type ISODate } from '../dates';
import type { DueKind, Member, Settings, TimesheetCheck, TimesheetStatus } from '../model/types';
import { holidaySet, leaveFraction, type AllocCtx } from './alloc';

export interface DueDate { date: ISODate; kinds: DueKind[] }

export const checkId = (due: ISODate, memberId: string) => `ts-${due}-${memberId}`;
export const timesheetHour = (s: Settings) => s.timesheetHour ?? DEFAULTS.timesheetHour;
export const deadlineText = (s: Settings) => s.timesheetDeadline || DEFAULTS.timesheetDeadline;

/** Team working day: one of the working weekdays and not a holiday of the default calendar. */
function teamWorking(ctx: Pick<AllocCtx, 'settings' | 'calendars'>) {
  const cal = ctx.calendars.find(c => c.id === ctx.settings.defaultCalendarId);
  const hol = new Set((cal?.holidays ?? []).filter(h => !h.optional).map(h => h.date));
  const wd = new Set(ctx.settings.workingDays);
  return (d: ISODate) => wd.has(weekday(d)) && !hol.has(d);
}
function onOrBefore(d: ISODate, working: (d: ISODate) => boolean): ISODate {
  for (let i = 0; i < 14; i++) { const x = addDays(d, -i); if (working(x)) return x; }
  return d;
}
const lastOfMonth = (y: number, m: number): ISODate => { const d = new Date(Date.UTC(y, m + 1, 0)); return d.toISOString().slice(0, 10); };

/**
 * Due dates in [from, to] (TSC-01): every Friday, moved to the previous working day when it is a holiday;
 * month end on the last working day (or the last calendar day, by the setting). One date can carry both.
 */
export function dueDates(from: ISODate, to: ISODate, ctx: Pick<AllocCtx, 'settings' | 'calendars'>): DueDate[] {
  const working = teamWorking(ctx);
  const map = new Map<ISODate, Set<DueKind>>();
  const add = (d: ISODate, k: DueKind) => { if (d >= from && d <= to) map.set(d, (map.get(d) ?? new Set()).add(k)); };
  // Fridays (a moved Friday can land a few days earlier, so look a week past the end)
  let f = addDays(from, (5 - weekday(from) + 7) % 7);
  for (; f <= addDays(to, 7); f = addDays(f, 7)) add(onOrBefore(f, working), 'weekly');
  const rule = ctx.settings.monthEndRule ?? DEFAULTS.monthEndRule;
  let y = +from.slice(0, 4), m = +from.slice(5, 7) - 1;
  for (let i = 0; i < 400; i++) {
    const last = lastOfMonth(y, m);
    if (last > addDays(to, 14)) break;
    add(rule === 'last-calendar' ? last : onOrBefore(last, working), 'month-end');
    if (++m === 12) { m = 0; y++; }
  }
  return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([date, k]) => ({ date, kinds: (['weekly', 'month-end'] as DueKind[]).filter(x => k.has(x)) }));
}

export const nextDue = (today: ISODate, ctx: Pick<AllocCtx, 'settings' | 'calendars'>) => dueDates(today, addDays(today, 40), ctx)[0];
export const lastDue = (today: ISODate, ctx: Pick<AllocCtx, 'settings' | 'calendars'>) => dueDates(addDays(today, -40), addDays(today, -1), ctx).at(-1);

/** Who should submit for this due date (TSC-02): in the team by then, not on full-day leave or a public holiday that day. */
export function expectedOn(due: ISODate, members: Member[], ctx: AllocCtx): Member[] {
  return members.filter(m => {
    const since = [m.joinedTeamOn, m.createdAt.slice(0, 10)].filter(Boolean).sort().at(-1)!;
    if (since > due) return false;
    if (holidaySet(m, ctx).has(due)) return false;
    return leaveFraction(m.id, due, ctx.leaves) < 1;
  });
}

export interface DueSummary {
  due: DueDate;
  expected: Member[];
  /** Status per member (absent = not checked yet) */
  status: Map<string, TimesheetStatus>;
  /** Submitted, late or excused */
  done: number;
  missing: number;
  unchecked: number;
}
export function dueSummary(due: DueDate, members: Member[], checks: TimesheetCheck[], ctx: AllocCtx): DueSummary {
  const expected = expectedOn(due.date, members, ctx);
  const status = new Map(checks.filter(c => c.due === due.date).map(c => [c.memberId, c.status]));
  let done = 0, missing = 0, unchecked = 0;
  for (const m of expected) {
    const s = status.get(m.id);
    if (!s) unchecked++;
    else if (s === 'missing') missing++;
    else done++;
  }
  return { due, expected, status, done, missing, unchecked };
}

export interface Compliance {
  /** submitted ÷ (checked − excused) × 100; undefined when nothing is checked */
  pct?: number;
  submitted: number;
  late: number;
  missing: number;
  excused: number;
}
/** Compliance (§11.5) of these members for due dates in [from, to]. Only checked entries count. */
export function compliance(checks: TimesheetCheck[], memberIds: string[], from: ISODate, to: ISODate): Compliance {
  const ids = new Set(memberIds);
  const out: Compliance = { submitted: 0, late: 0, missing: 0, excused: 0 };
  for (const c of checks) if (ids.has(c.memberId) && c.due >= from && c.due <= to) out[c.status]++;
  const n = out.submitted + out.late + out.missing;
  if (n) out.pct = Math.round((out.submitted / n) * 100);
  return out;
}

/** On-time submissions in a row, newest first, up to today (excused ones are skipped). */
export function streak(memberId: string, checks: TimesheetCheck[], today: ISODate): number {
  let n = 0;
  for (const c of checks.filter(c => c.memberId === memberId && c.due <= today).sort((a, b) => b.due.localeCompare(a.due))) {
    if (c.status === 'excused') continue;
    if (c.status !== 'submitted') break;
    n++;
  }
  return n;
}

export const dueLabel = (d: DueDate) => d.kinds.length === 2 ? 'Weekly + month end' : d.kinds[0] === 'month-end' ? 'Month end' : 'Weekly';

/** The friendly messages to copy (TSC-03). */
export function reminderText(due: DueDate, s: Settings, today: ISODate, missing: Member[] = []): { team: string; direct: string } {
  const when = due.date === today ? 'today' : due.date === addDays(today, 1) ? 'tomorrow' : `by ${weekdayName(due.date)}`;
  const what = due.kinds.includes('month-end') ? (due.kinds.includes('weekly') ? 'timesheet for the week and the month' : 'timesheet for the month') : 'timesheet';
  const team = `Hi team, a friendly reminder: please submit your ${what} ${when} by ${deadlineText(s)}. Thank you!`;
  const names = missing.map(m => m.shortName || m.name);
  const direct = `Hi ${names.length ? names.join(', ') : 'there'}, I don't see your ${what} yet. Could you submit it ${when === 'today' ? 'today' : when} by ${deadlineText(s)}? Let me know if anything blocks you. Thanks!`;
  return { team, direct };
}
const weekdayName = (d: ISODate) => ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][weekday(d)];
