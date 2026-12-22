// Allocation and workload calculations (PRD §6.8, §6.9, §11.2, §11.3, §11.6). Pure functions over the data.
import { DEFAULTS } from '../../config';
import { addDays, weekday, type ISODate } from '../dates';
import type { Allocation, HolidayCalendar, Leave, Member, Project, Settings, Workload } from '../model/types';
import { weekStartOf } from './people';

export const BENCH_PCT = 20;
export const FULL_PCT = 80;
/** Load ≥ this % counts as overloaded (R04). */
export const OVERLOAD_PCT = 110;
/** Gap in hours per week that counts as hidden work (R20) or idle while allocated (R23). */
export const GAP_HOURS = 8;
export const ROLL_OFF_DAYS = 28;

export interface AllocCtx {
  settings: Settings;
  calendars: HolidayCalendar[];
  projects: Project[];
  allocations: Allocation[];
  workloads: Workload[];
  /** M4: leave lowers capacity (absent: no leave counted) */
  leaves?: Leave[];
}

export type Band = 'bench' | 'partial' | 'full' | 'over';
export function band(pct: number): Band {
  if (pct < BENCH_PCT) return 'bench';
  if (pct < FULL_PCT) return 'partial';
  if (pct <= 100) return 'full';
  return 'over';
}

export const hoursPerDay = (m: Member, s: Settings) => m.hoursPerDay ?? s.hoursPerDay ?? DEFAULTS.hoursPerDay;

export function holidaySet(m: Member, ctx: Pick<AllocCtx, 'settings' | 'calendars'>): Set<string> {
  const id = m.holidayCalendarId ?? ctx.settings.defaultCalendarId;
  const cal = id ? ctx.calendars.find(c => c.id === id) : undefined;
  // optional holidays count as working days (PRD §11.1)
  return new Set((cal?.holidays ?? []).filter(h => !h.optional).map(h => h.date));
}

/** Working days of the member in [from, to] (inclusive): team working days that are not public holidays (leave not taken off). */
export function workingDays(m: Member, from: ISODate, to: ISODate, ctx: Pick<AllocCtx, 'settings' | 'calendars'>, holidays = holidaySet(m, ctx)): ISODate[] {
  const out: ISODate[] = [];
  const wd = new Set(ctx.settings.workingDays);
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (wd.has(weekday(d)) && !holidays.has(d)) out.push(d);
  }
  return out;
}

/**
 * Share of the day the member is on leave: 0, 0.5 or 1 (§11.2: a half day is half the hours).
 * Cancelled leave does not count; two leaves on one day never add up to more than the day.
 */
// Leaves grouped by member, once per leaves list (the same list is asked about for every person and day).
const leaveIndex = new WeakMap<Leave[], Map<string, Leave[]>>();
function leavesOf(memberId: string, leaves: Leave[]): Leave[] {
  let idx = leaveIndex.get(leaves);
  if (!idx) {
    idx = new Map();
    for (const l of leaves) { if (l.status === 'cancelled') continue; const a = idx.get(l.memberId); if (a) a.push(l); else idx.set(l.memberId, [l]); }
    leaveIndex.set(leaves, idx);
  }
  return idx.get(memberId) ?? [];
}
export function leaveFraction(memberId: string, d: ISODate, leaves: Leave[] | undefined): number {
  let f = 0;
  for (const l of leaves ? leavesOf(memberId, leaves) : []) {
    if (d < l.start || d > l.end) continue;
    const half = (d === l.start && l.halfStart) || (d === l.end && l.halfEnd);
    f += half ? 0.5 : 1;
  }
  return Math.min(1, f);
}

/** Hours the member can work on these working days: hours per day less leave. */
function hoursOn(m: Member, days: ISODate[], ctx: AllocCtx): number {
  const hpd = hoursPerDay(m, ctx.settings);
  return round1(days.reduce((h, d) => h + (1 - leaveFraction(m.id, d, ctx.leaves)) * hpd, 0));
}

/** Capacity hours of a member in the week starting ws (§11.2): working days × hours per day − leave hours. */
export function capacity(m: Member, ws: ISODate, ctx: AllocCtx): number {
  return hoursOn(m, workingDays(m, ws, addDays(ws, 6), ctx), ctx);
}

const normalWeekHours = (m: Member, s: Settings) => (s.workingDays.length || 5) * hoursPerDay(m, s);

/** What "100%" means in hours for this person: working days × hours per day, and whether the hours are their own. */
export function weekBasis(m: Member, s: Settings): { days: number; hpd: number; hours: number; own: boolean } {
  const days = s.workingDays.length || 5, hpd = hoursPerDay(m, s);
  return { days, hpd, hours: Math.round(days * hpd * 10) / 10, own: m.hoursPerDay !== undefined };
}
/** The text under an hours figure: "5 days × 9 h = 45 h (team setting)". */
export const basisText = (b: ReturnType<typeof weekBasis>) => `${b.days} days × ${b.hpd} h = ${b.hours} h (${b.own ? 'own hours per day' : 'team setting'})`;

/** The allocation's % of a full week, before partial weeks. */
export function allocationPct(a: Allocation, m: Member, s: Settings): number {
  if (a.percent !== undefined) return a.percent;
  return a.hoursPerWeek !== undefined ? (a.hoursPerWeek / normalWeekHours(m, s)) * 100 : 0;
}

export interface WeekPart { allocation: Allocation; project?: Project; pct: number }
export interface WeekAlloc {
  ws: ISODate;
  /** Σ confirmed (Smartsheet + manual) % of the week */
  confirmed: number;
  tentative: number;
  plan: number;
  billable: number;
  parts: WeekPart[];
  capacity: number;
}

/**
 * The member's allocation in the week starting ws: each allocation counts for the share of the week's
 * working days it covers (an allocation starting on a Wednesday counts 3/5 in that week).
 */
export function weekAlloc(m: Member, ws: ISODate, ctx: AllocCtx, list = ctx.allocations.filter(a => a.memberId === m.id)): WeekAlloc {
  const we = addDays(ws, 6);
  const holidays = holidaySet(m, ctx);
  const days = workingDays(m, ws, we, ctx, holidays);
  // the % stays as planned in a week with leave; the capacity (and so the allocated hours) is lower
  const out: WeekAlloc = { ws, confirmed: 0, tentative: 0, plan: 0, billable: 0, parts: [], capacity: hoursOn(m, days, ctx) };
  // a week without working days (all holidays) still shows the allocation as it is planned
  const allDays = days.length ? days : workingDays(m, ws, we, ctx, new Set());
  for (const a of list) {
    if (a.end < ws || a.start > we) continue;
    const covered = allDays.filter(d => d >= a.start && d <= a.end).length;
    if (!covered) continue;
    const pct = round1((allocationPct(a, m, ctx.settings) * covered) / (allDays.length || 1));
    const project = ctx.projects.find(p => p.id === a.projectId);
    out.parts.push({ allocation: a, project, pct });
    if (a.layer === 'plan') out.plan += pct;
    else if (a.confidence === 'tentative') out.tentative += pct;
    else {
      out.confirmed += pct;
      if (project?.kind === 'billable') out.billable += pct;
    }
  }
  out.confirmed = round1(out.confirmed); out.tentative = round1(out.tentative); out.plan = round1(out.plan); out.billable = round1(out.billable);
  out.parts.sort((x, y) => y.pct - x.pct);
  return out;
}
const round1 = (n: number) => Math.round(n * 10) / 10;

export const weeksFrom = (ws: ISODate, n: number) => Array.from({ length: n }, (_, i) => addDays(ws, 7 * i));

/** The first date the app has allocation data for (oldest import window or allocation). */
export function dataFrom(ctx: AllocCtx, batchFroms: ISODate[]): ISODate | undefined {
  const all = [...batchFroms, ...ctx.allocations.filter(a => a.layer !== 'plan').map(a => a.start)].filter(Boolean).sort();
  return all[0];
}

/**
 * Consecutive bench weeks up to and including this week (§11.3). Counts back no further than the first
 * allocation data and the member's start in the team; null when there is no allocation data at all.
 */
export function benchWeeks(m: Member, today: ISODate, ctx: AllocCtx, from: ISODate | undefined): { weeks: number; since?: ISODate } | null {
  if (!from) return null;
  const ws0 = weekStartOf(today, ctx.settings.weekStart);
  const start = [from, m.joinedTeamOn].filter(Boolean).sort().at(-1)!;
  const list = ctx.allocations.filter(a => a.memberId === m.id);
  let weeks = 0, since: ISODate | undefined;
  for (let ws = ws0; addDays(ws, 6) >= start && weeks < 104; ws = addDays(ws, -7)) {
    if (weekAlloc(m, ws, ctx, list).confirmed >= BENCH_PCT) break;
    weeks++; since = ws;
  }
  return { weeks, since };
}

/** Allocations (not bench activity, not plan) that end within ROLL_OFF_DAYS with nothing confirmed after (R12). */
export function rollOff(m: Member, today: ISODate, ctx: AllocCtx): { allocation: Allocation; project?: Project } | null {
  const list = ctx.allocations.filter(a => a.memberId === m.id && a.layer !== 'plan' && a.confidence === 'confirmed');
  const real = (a: Allocation) => ctx.projects.find(p => p.id === a.projectId)?.kind !== 'bench';
  const ending = list.filter(a => real(a) && a.end >= today && a.end <= addDays(today, ROLL_OFF_DAYS)).sort((a, b) => b.end.localeCompare(a.end));
  if (!ending.length) return null;
  const last = ending[0];
  // still something real running in the week after the last one ends?
  if (list.some(a => real(a) && a.end > last.end && a.start <= addDays(last.end, 7))) return null;
  return { allocation: last, project: ctx.projects.find(p => p.id === last.projectId) };
}

// ---------------- actual workload (§11.6)
const LOAD_BAND = [0, 50, 75, 100, 115, 130];

export interface WeekLoad {
  ws: ISODate;
  capacity: number;
  allocatedHours: number;
  actualHours?: number;
  /** Load %: actual ÷ capacity, else from the perceived load 1–5 */
  load?: number;
  gap?: number;
  stress?: number;
  entry?: Workload;
}

export function weekLoad(m: Member, ws: ISODate, ctx: AllocCtx): WeekLoad {
  const wa = weekAlloc(m, ws, ctx);
  const allocatedHours = round1((wa.confirmed / 100) * wa.capacity);
  const entry = ctx.workloads.find(w => w.memberId === m.id && w.weekStart === ws);
  const out: WeekLoad = { ws, capacity: wa.capacity, allocatedHours, entry, stress: entry?.stress };
  if (entry?.actualHours !== undefined) {
    out.actualHours = entry.actualHours;
    out.load = wa.capacity > 0 ? Math.round((entry.actualHours / wa.capacity) * 100) : undefined;
    out.gap = round1(entry.actualHours - allocatedHours);
  } else if (entry?.load) out.load = LOAD_BAND[entry.load];
  return out;
}

export const workloadId = (memberId: string, ws: ISODate) => `workload-${memberId}-${ws}`;

/** Billable utilization of the team in a week: Σ billable allocated hours ÷ Σ capacity. */
export function utilization(members: Member[], ws: ISODate, ctx: AllocCtx): { billable: number; allocated: number; bench: Member[] } {
  let cap = 0, bill = 0, alloc = 0;
  const bench: Member[] = [];
  for (const m of members) {
    const wa = weekAlloc(m, ws, ctx);
    cap += wa.capacity; bill += (wa.billable / 100) * wa.capacity; alloc += (wa.confirmed / 100) * wa.capacity;
    if (wa.confirmed < BENCH_PCT) bench.push(m);
  }
  return { billable: cap ? Math.round((bill / cap) * 100) : 0, allocated: cap ? Math.round((alloc / cap) * 100) : 0, bench };
}
