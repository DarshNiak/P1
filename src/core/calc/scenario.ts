// What-if scenarios (PRD ALC-10): the current plan with some assignments taken away and some added, compared with
// the plan as it is: billable utilization, allocation, bench headcount and overload per week, and per person.
import { addDays, type ISODate } from '../dates';
import type { Allocation, Member, Scenario } from '../model/types';
import { BENCH_PCT, utilization, weekAlloc, type AllocCtx } from './alloc';
import type { Change } from '../commands/commands';

export const OVER_PCT = 110;
export const HORIZON = 12;

/** The allocation context of a scenario: real allocations it does not hide, plus its own. */
export function scenarioCtx(ctx: AllocCtx, s: Scenario, own: Allocation[]): AllocCtx {
  const hidden = new Set(s.hiddenIds);
  return { ...ctx, allocations: [...ctx.allocations.filter(a => !hidden.has(a.id)), ...own.filter(a => a.scenarioId === s.id)] };
}

export interface WeekStats { billable: number; allocated: number; bench: number; over: number }
export interface CompareWeek { ws: ISODate; now: WeekStats; what: WeekStats }
export interface ComparePerson { member: Member; now: number; what: number; benchNow: number; benchWhat: number }
export interface Comparison {
  weeks: CompareWeek[];
  people: ComparePerson[];
  /** averages over the horizon */
  now: WeekStats; what: WeekStats;
}

function weekStats(members: Member[], ws: ISODate, ctx: AllocCtx): WeekStats {
  const u = utilization(members, ws, ctx);
  const over = members.filter(m => { const a = weekAlloc(m, ws, ctx); return a.confirmed + a.tentative > OVER_PCT; }).length;
  return { billable: u.billable, allocated: u.allocated, bench: u.bench.length, over };
}
const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10 : 0);
const avgStats = (l: WeekStats[]): WeekStats => ({ billable: avg(l.map(x => x.billable)), allocated: avg(l.map(x => x.allocated)), bench: avg(l.map(x => x.bench)), over: avg(l.map(x => x.over)) });

export function compare(members: Member[], from: ISODate, base: AllocCtx, what: AllocCtx, weeks = HORIZON): Comparison {
  const ws = Array.from({ length: weeks }, (_, i) => addDays(from, 7 * i));
  const rows = ws.map(w => ({ ws: w, now: weekStats(members, w, base), what: weekStats(members, w, what) }));
  const people = members.map(m => {
    const n = ws.map(w => weekAlloc(m, w, base)), t = ws.map(w => weekAlloc(m, w, what));
    return { member: m, now: Math.round(avg(n.map(a => a.confirmed + a.tentative))), what: Math.round(avg(t.map(a => a.confirmed + a.tentative))),
      benchNow: n.filter(a => a.confirmed < BENCH_PCT).length, benchWhat: t.filter(a => a.confirmed < BENCH_PCT).length };
  });
  return { weeks: rows, people, now: avgStats(rows.map(r => r.now)), what: avgStats(rows.map(r => r.what)) };
}

/** What the scenario changes, for its list: assignments it adds and real ones it takes away. */
export function scenarioChanges(s: Scenario, all: Allocation[]): { added: Allocation[]; hidden: Allocation[] } {
  const hidden = new Set(s.hiddenIds);
  return { added: all.filter(a => a.scenarioId === s.id), hidden: all.filter(a => hidden.has(a.id) && !a.scenarioId) };
}

/** Make the scenario real: hidden allocations are deleted, its own become normal (manual) allocations. */
export function planApply(s: Scenario, all: Allocation[], today: ISODate): Change[] {
  const { added, hidden } = scenarioChanges(s, all);
  const fields = (a: Allocation) => { const { id: _i, type: _t, createdAt: _c, updatedAt: _u, rev: _r, dev: _d, scenarioId: _s, ...f } = a; return f; };
  return [
    ...hidden.map(a => ({ id: a.id, type: 'allocation' as const, next: 'delete' as const })),
    ...added.map(a => ({ id: a.id, type: 'allocation' as const, next: { ...fields(a), layer: a.layer === 'plan' ? 'manual' : a.layer } as Partial<Allocation> })),
    { id: s.id, type: 'scenario' as const, next: { name: s.name, note: s.note, hiddenIds: [], status: 'applied', appliedOn: today } as Partial<Scenario> },
  ] as Change[];
}

/** Deleting a scenario takes its own allocations with it. */
export function planDelete(s: Scenario, all: Allocation[]): Change[] {
  return [...all.filter(a => a.scenarioId === s.id).map(a => ({ id: a.id, type: 'allocation' as const, next: 'delete' as const })),
    { id: s.id, type: 'scenario' as const, next: 'delete' as const }] as Change[];
}
