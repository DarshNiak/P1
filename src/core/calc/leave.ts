// Leave, coverage, peak periods and bridge days (PRD §6.10, §11.1, §11.4). Pure functions over the data.
import { DEFAULTS } from '../../config';
import { addDays, daysBetween, weekday, type ISODate } from '../dates';
import type { DutyDay, Leave, ProjectBackup, Member, PeakPeriod, Project, Settings } from '../model/types';
import { holidaySet, leaveFraction, workingDays, type AllocCtx } from './alloc';

/** Leave of these kinds is rest (R05); sick leave is not a break. */
export const REST_KINDS = new Set(['planned', 'comp-off', 'other']);
/** R05: days without a break before Today suggests one. */
export const NO_LEAVE_DAYS = 90;
/** R06: how far ahead coverage is checked. */
export const COVERAGE_HORIZON_DAYS = 28;

export const coverageMin = (s: Settings) => s.coverageMinPct ?? DEFAULTS.coverageMinPct;
const active = (l: Leave) => l.status !== 'cancelled';

/** Working days of a leave (holidays and weekends not counted, half days as 0.5) within [from, to]. */
export function leaveDays(l: Leave, m: Member, ctx: Pick<AllocCtx, 'settings' | 'calendars'>, from = l.start, to = l.end): number {
  const a = from > l.start ? from : l.start, b = to < l.end ? to : l.end;
  if (b < a || !active(l)) return 0;
  return workingDays(m, a, b, ctx).reduce((n, d) => n + leaveFraction(m.id, d, [l]), 0);
}

export interface LeaveStats {
  /** Days taken this year up to today (all kinds) */
  taken: number;
  /** Days of leave still ahead this year */
  ahead: number;
  sick: number;
  /** Last day of the last break (rest kinds) before today */
  lastBreak?: ISODate;
  nextBreak?: Leave;
}
export function leaveStats(m: Member, leaves: Leave[], today: ISODate, ctx: Pick<AllocCtx, 'settings' | 'calendars'>): LeaveStats {
  const y0 = `${today.slice(0, 4)}-01-01`, y1 = `${today.slice(0, 4)}-12-31`;
  const mine = leaves.filter(l => l.memberId === m.id && active(l));
  const out: LeaveStats = { taken: 0, ahead: 0, sick: 0 };
  for (const l of mine) {
    out.taken += leaveDays(l, m, ctx, y0, today);
    out.ahead += leaveDays(l, m, ctx, addDays(today, 1), y1);
    if (l.kind === 'sick') out.sick += leaveDays(l, m, ctx, y0, today);
  }
  const rest = mine.filter(l => REST_KINDS.has(l.kind));
  out.lastBreak = rest.filter(l => l.start <= today).map(l => (l.end < today ? l.end : today)).sort().at(-1);
  out.nextBreak = rest.filter(l => l.start > today).sort((a, b) => a.start.localeCompare(b.start))[0];
  return out;
}

// ---------------- coverage (§11.4)

export interface Away { member: Member; why: 'leave' | 'holiday'; half: boolean; leave?: Leave }
export interface CoverageDay {
  date: ISODate;
  /** off: not a working day for the team (weekend, or a public holiday for everyone) */
  level: 'off' | 'ok' | 'amber' | 'red';
  /** Members at work (half day = 0.5) ÷ members × 100 */
  pct: number;
  present: number;
  total: number;
  away: Away[];
  /** Billable projects with someone allocated that day but nobody of them at work */
  projectGaps: Project[];
  /** Projects that lose someone that day (leave or holiday, half days too): who is out, who is still there, backups */
  projectsOut: ProjectOut[];
  duty?: DutyDay;
}
export interface ProjectOut { project: Project; out: Member[]; stillIn: Member[]; backup?: ProjectBackup }

export interface CoverageCtx extends AllocCtx { leaves: Leave[]; dutyDays?: DutyDay[] }

export function coverageDay(date: ISODate, members: Member[], ctx: CoverageCtx, holidays = new Map(members.map(m => [m.id, holidaySet(m, ctx)]))): CoverageDay {
  const total = members.length;
  const duty = ctx.dutyDays?.find(d => d.date === date);
  const base: CoverageDay = { date, level: 'off', pct: 0, present: 0, total, away: [], projectGaps: [], projectsOut: [], duty };
  if (!total || !ctx.settings.workingDays.includes(weekday(date))) return base;
  let present = 0, holidayCount = 0;
  const at = new Map<string, number>();
  for (const m of members) {
    if (holidays.get(m.id)?.has(date)) { holidayCount++; base.away.push({ member: m, why: 'holiday', half: false }); at.set(m.id, 0); continue; }
    const f = leaveFraction(m.id, date, ctx.leaves);
    if (f > 0) base.away.push({ member: m, why: 'leave', half: f < 1, leave: ctx.leaves.find(l => l.memberId === m.id && active(l) && date >= l.start && date <= l.end) });
    present += 1 - f;
    at.set(m.id, 1 - f);
  }
  if (holidayCount === total) return base; // a public holiday for everyone: nobody is expected
  const min = coverageMin(ctx.settings);
  const pct = Math.round((present / total) * 100);
  // billable projects that lose everyone allocated to them that day
  const byProject = new Map<string, string[]>();
  for (const a of ctx.allocations) {
    if (a.layer === 'plan' || a.confidence !== 'confirmed' || date < a.start || date > a.end || !at.has(a.memberId)) continue;
    byProject.set(a.projectId, [...(byProject.get(a.projectId) ?? []), a.memberId]);
  }
  for (const [pid, ids] of byProject) {
    const p = ctx.projects.find(x => x.id === pid);
    if (!p) continue;
    const out = [...new Set(ids)].filter(id => (at.get(id) ?? 1) < 1).map(id => members.find(m => m.id === id)!);
    if (!out.length) continue;
    const stillIn = [...new Set(ids)].filter(id => (at.get(id) ?? 0) > 0).map(id => members.find(m => m.id === id)!);
    const backup = duty?.byProject?.find(b => b.projectId === pid && (b.memberIds.length || b.others.length));
    base.projectsOut.push({ project: p, out, stillIn, backup });
    // a billable project with nobody of its own at work is a gap, unless a backup is named for it
    if (p.kind === 'billable' && ids.every(id => !at.get(id)) && (!backup || backup.tentative)) base.projectGaps.push(p);
  }
  base.projectsOut.sort((a, b) => a.project.name.localeCompare(b.project.name));
  const level = pct < min || base.projectGaps.length ? 'red' : ((present - 1) / total) * 100 < min ? 'amber' : 'ok';
  return { ...base, level, pct, present };
}

export function coverageRange(from: ISODate, to: ISODate, members: Member[], ctx: CoverageCtx): CoverageDay[] {
  const holidays = new Map(members.map(m => [m.id, holidaySet(m, ctx)]));
  const out: CoverageDay[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(coverageDay(d, members, ctx, holidays));
  return out;
}

/** Days a new or changed leave would push below the rule (LEV-05). Compares with the same days without it. */
export function leaveConflicts(draft: { id?: string; memberId: string; start: ISODate; end: ISODate; halfStart?: boolean; halfEnd?: boolean },
  members: Member[], ctx: CoverageCtx): CoverageDay[] {
  if (!draft.start || !draft.end || draft.end < draft.start || daysBetween(draft.start, draft.end) > 366) return [];
  const others = ctx.leaves.filter(l => l.id !== draft.id);
  const withIt: CoverageCtx = { ...ctx, leaves: [...others, { ...draft, id: draft.id ?? 'draft', type: 'leave', kind: 'planned', status: 'planned' } as Leave] };
  const without: CoverageCtx = { ...ctx, leaves: others };
  const after = coverageRange(draft.start, draft.end, members, withIt);
  const before = coverageRange(draft.start, draft.end, members, without);
  return after.filter((d, i) => d.level === 'red' && (before[i].level !== 'red' || d.projectGaps.length > before[i].projectGaps.length || d.pct < before[i].pct));
}

// ---------------- peak periods and bridge days (LEV-06)

export interface PlanPeriod {
  kind: 'peak' | 'bridge';
  name: string;
  start: ISODate;
  end: ISODate;
}

/** Peak periods of the calendars the team uses (default + members' own), without duplicates. */
export function peakPeriods(members: Member[], ctx: Pick<AllocCtx, 'settings' | 'calendars'>): PeakPeriod[] {
  const ids = new Set([ctx.settings.defaultCalendarId, ...members.map(m => m.holidayCalendarId)].filter(Boolean) as string[]);
  const seen = new Set<string>();
  const out: PeakPeriod[] = [];
  for (const c of ctx.calendars) if (ids.has(c.id)) for (const p of c.peaks) {
    const k = `${p.start}|${p.end}`;
    if (!seen.has(k)) { seen.add(k); out.push(p); }
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}

/**
 * Bridge days: a single working day between two days off, at least one of them a public holiday
 * (Thursday holiday → Friday is a bridge day). Uses the team's default calendar.
 */
export function bridgeDays(from: ISODate, to: ISODate, ctx: Pick<AllocCtx, 'settings' | 'calendars'>): ISODate[] {
  const cal = ctx.calendars.find(c => c.id === ctx.settings.defaultCalendarId);
  if (!cal) return [];
  const hol = new Set(cal.holidays.filter(h => !h.optional).map(h => h.date));
  const wd = new Set(ctx.settings.workingDays);
  const working = (d: ISODate) => wd.has(weekday(d)) && !hol.has(d);
  const out: ISODate[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const a = addDays(d, -1), b = addDays(d, 1);
    if (working(d) && !working(a) && !working(b) && (hol.has(a) || hol.has(b))) out.push(d);
  }
  return out;
}

/** Peak periods and bridge days that overlap [from, to], in date order (a bridge day inside a peak is left out). */
export function planPeriods(from: ISODate, to: ISODate, members: Member[], ctx: Pick<AllocCtx, 'settings' | 'calendars'>): PlanPeriod[] {
  const peaks: PlanPeriod[] = peakPeriods(members, ctx).filter(p => p.end >= from && p.start <= to).map(p => ({ kind: 'peak', name: p.name, start: p.start, end: p.end }));
  const bridges: PlanPeriod[] = bridgeDays(from, to, ctx).filter(d => !peaks.some(p => d >= p.start && d <= p.end)).map(d => ({ kind: 'bridge', name: 'Bridge day', start: d, end: d }));
  return [...peaks, ...bridges].sort((a, b) => a.start.localeCompare(b.start));
}

export interface PeriodPlan {
  period: PlanPeriod;
  days: CoverageDay[];
  /** Working days of the period (not 'off') */
  workDays: CoverageDay[];
  lowest?: CoverageDay;
  /** Working days with nobody on duty yet */
  noDuty: CoverageDay[];
}
export function periodPlan(period: PlanPeriod, members: Member[], ctx: CoverageCtx): PeriodPlan {
  const days = coverageRange(period.start, period.end, members, ctx);
  const workDays = days.filter(d => d.level !== 'off');
  const lowest = workDays.slice().sort((a, b) => a.pct - b.pct || a.date.localeCompare(b.date))[0];
  return { period, days, workDays, lowest, noDuty: workDays.filter(d => !d.duty?.memberIds.length && !d.duty?.others?.length) };
}

/** Stretches of red days within the horizon (days off in between do not break a stretch). */
export function redStretches(days: CoverageDay[]): CoverageDay[][] {
  const out: CoverageDay[][] = [];
  let cur: CoverageDay[] = [];
  for (const d of days) {
    if (d.level === 'red') cur.push(d);
    else if (d.level !== 'off' && cur.length) { out.push(cur); cur = []; }
  }
  if (cur.length) out.push(cur);
  return out;
}

export const dutyId = (date: ISODate) => `duty-${date}`;
/** Names of everyone on duty that day: team members (short name) then people from outside the team. */
export function dutyNames(d: DutyDay | undefined, nameOf: (id: string) => string | undefined): string[] {
  if (!d) return [];
  return [...d.memberIds.map(nameOf).filter((x): x is string => !!x), ...(d.others ?? [])];
}
/** Outside names used before, most recent first, to pick again with one tap. */
export function knownOthers(days: DutyDay[]): string[] {
  const seen = new Map<string, string>();
  for (const d of [...days].sort((a, b) => b.date.localeCompare(a.date)))
    for (const n of [...(d.others ?? []), ...(d.byProject ?? []).flatMap(b => b.others)]) if (!seen.has(n.toLowerCase())) seen.set(n.toLowerCase(), n);
  return [...seen.values()];
}
