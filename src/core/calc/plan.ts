// Path ahead (PRD §6.16): the year plan's team objectives (FWD-01), the roadmap (FWD-02) and deterministic forecasts (FWD-03).
// Pure functions of TeamData; nothing here guesses with AI.
import { addDays, daysBetween, type ISODate } from '../dates';
import type { Goal, Member, Objective, SkillAssessment, TeamKeyResult } from '../model/types';
import { BENCH_PCT, OVERLOAD_PCT, capacity, utilization, weekAlloc, weekLoad, type AllocCtx } from './alloc';
import { goalView, type GrowthCtx } from './goals';
import { certifications, hoursIn, paths } from './learning';
import { weekStartOf, type TeamData } from './people';
import { isOpenOpp } from './pipeline';
import { monthEnd, monthStart, addMonths } from './report';
import { compliance } from './timesheets';
import { assessmentChange } from './team';

const round1 = (n: number) => Math.round(n * 10) / 10;
const team = (td: TeamData) => td.members.filter(m => !m.isMe);
const hasAlloc = (td: TeamData) => !!td.alloc && td.alloc.allocations.length > 0;
const yearStart = (y: number) => `${y}-01-01`;

// ---------------- year plan
function levelAt(a: SkillAssessment, on: ISODate): number {
  return [...a.history].reverse().find(h => h.on <= on)?.level ?? (a.assessedOn <= on ? a.level : 0);
}
function monthWeeks(td: TeamData, from: ISODate, to: ISODate): ISODate[] {
  const out: ISODate[] = [];
  for (let ws = weekStartOf(from, td.settings.weekStart); ws <= to; ws = addDays(ws, 7)) if (addDays(ws, 6) >= from) out.push(ws);
  return out;
}

/** The value of a team key result as of a day (undefined: no data for it yet). */
export function teamMetric(kr: TeamKeyResult, year: number, td: TeamData, asOf: ISODate): number | undefined {
  const ys = yearStart(year);
  const to = asOf;
  const ids = team(td).map(m => m.id);
  const g = td.growth;
  switch (kr.metric) {
    case 'manual': return kr.current;
    case 'bench-headcount': return hasAlloc(td) ? utilization(team(td), weekStartOf(to, td.settings.weekStart), td.alloc!).bench.length : undefined;
    case 'billable-util': {
      if (!hasAlloc(td)) return undefined;
      const weeks = monthWeeks(td, monthStart(to), to);
      return weeks.length ? Math.round(weeks.reduce((s, ws) => s + utilization(team(td), ws, td.alloc!).billable, 0) / weeks.length) : undefined;
    }
    case 'skill-strength': return g && kr.skillId ? g.assessments.filter(a => a.skillId === kr.skillId && ids.includes(a.memberId) && levelAt(a, to) >= 3).length : undefined;
    case 'wins-per-member-month': {
      if (!ids.length || to < ys) return undefined;
      const months = to.slice(0, 4) === String(year) ? Number(to.slice(5, 7)) : 12;
      const wins = td.wins.filter(w => w.date >= ys && w.date <= to).reduce((s, w) => s + w.memberIds.filter(id => ids.includes(id)).length, 0);
      return round1(wins / (ids.length * Math.max(1, months)));
    }
    case 'certified-members': return g ? new Set(certifications(g.items).filter(c => ids.includes(c.memberId) && c.cert?.result === 'pass' && (c.cert.resultOn ?? c.doneOn ?? c.updatedAt.slice(0, 10)) <= to).map(c => c.memberId)).size : undefined;
    case 'timesheet-compliance': return compliance(td.timesheetChecks ?? [], ids, ys, to).pct;
    case 'overload-share': {
      if (!hasAlloc(td)) return undefined;
      let n = 0, over = 0;
      for (const ws of monthWeeks(td, ys, to)) for (const m of team(td)) {
        const l = weekLoad(m, ws, td.alloc!).load;
        if (l === undefined) continue;
        n++; if (l > OVERLOAD_PCT) over++;
      }
      return n ? round1((over / n) * 100) : undefined;
    }
    case 'reports-sent': return (td.reports ?? []).filter(r => r.kind === 'weekly' && r.sentOn && r.sentOn >= ys && r.sentOn <= to).length;
    case 'lead-assessment': return assessmentChange(td.assessments ?? [], year, to);
    case 'learning-hours': return g ? round1(ids.reduce((s, id) => s + hoursIn(g.logs, id, ys, to), 0)) : undefined;
  }
}

export interface KrView { kr: TeamKeyResult; value?: number; baseline?: number; pct: number; met: boolean; trend: { month: ISODate; value?: number }[] }
export interface ObjectiveView { o: Objective; krs: KrView[]; pct: number; met: number }

export function objectiveView(o: Objective, td: TeamData): ObjectiveView {
  const today = td.today;
  const months: ISODate[] = [];
  for (let m = yearStart(o.year); m <= today && m.startsWith(String(o.year)); m = addMonths(m, 1)) months.push(m);
  const krs = o.keyResults.map(kr => {
    const trend = kr.metric === 'manual' ? [] : months.map(m => ({ month: m, value: teamMetric(kr, o.year, td, monthEnd(m) < today ? monthEnd(m) : today) }));
    const value = teamMetric(kr, o.year, td, today);
    const baseline = kr.baseline ?? trend.find(t => t.value !== undefined)?.value ?? (kr.direction === 'up' ? 0 : undefined);
    const met = value !== undefined && (kr.direction === 'up' ? value >= kr.target : value <= kr.target);
    let pct = 0;
    if (met) pct = 100;
    else if (value !== undefined && baseline !== undefined && baseline !== kr.target) pct = Math.max(0, Math.min(100, Math.round(((value - baseline) / (kr.target - baseline)) * 100)));
    return { kr, value, baseline, pct, met, trend };
  });
  return { o, krs, pct: krs.length ? Math.round(krs.reduce((s, k) => s + k.pct, 0) / krs.length) : 0, met: krs.filter(k => k.met).length };
}

/** The optional §1.3 pack (C.5): 2027 team objectives with computed key results. O7 waits for the lead self-assessment (M9). */
export function objectivePack(year: number, capSkillId?: string, teamSize = 5): Omit<Objective, 'id' | 'type' | 'createdAt' | 'updatedAt' | 'rev' | 'dev'>[] {
  const most = Math.max(1, teamSize - 1);
  const o = (code: string, title: string, kr: Omit<TeamKeyResult, 'id'>) => ({ code, title, year, status: 'active' as const, keyResults: [{ id: 'k1', ...kr }] });
  return [
    o('O1', 'Every member on a project', { metric: 'bench-headcount', label: 'People on the bench (allocation under 20 %)', target: 0, direction: 'down' }),
    ...(capSkillId ? [o('O2', 'Team becomes BTP CAP capable', { metric: 'skill-strength', label: 'People at level 3+ (Independent) in CAP (Node.js)', target: most, direction: 'up', skillId: capSkillId })] : []),
    o('O3', 'Growth is visible', { metric: 'wins-per-member-month', label: 'Wins per person per month', target: 2, direction: 'up' }),
    o('O4', 'Certified team', { metric: 'certified-members', label: 'People with a relevant SAP certification', target: most, direction: 'up' }),
    o('O5', 'Reliable hygiene', { metric: 'timesheet-compliance', label: 'Timesheets on time (%)', target: 98, direction: 'up' }),
    o('O6', 'Healthy team', { metric: 'overload-share', label: 'Person-weeks with load over 110 % (%)', target: 5, direction: 'down' }),
    o('O7', 'I grow as a lead', { metric: 'lead-assessment', label: 'Lead self-assessment: average up vs the first this year', target: 1, direction: 'up', baseline: 0 }),
    o('O8', 'Leadership stays informed', { metric: 'reports-sent', label: 'Weekly reports sent', target: 48, direction: 'up' }),
  ];
}

// ---------------- forecasts (FWD-03)
export interface BenchWeek { ws: ISODate; bench: string[]; likelyBench: string[]; capacity: number; free: number }
/** 12 weeks ahead: who is on the bench for sure (confirmed < 20 %) and even counting tentative work; capacity after leave and free hours. */
export function benchForecast(members: Member[], from: ISODate, ctx: AllocCtx, weeks = 12): BenchWeek[] {
  const out: BenchWeek[] = [];
  for (let i = 0; i < weeks; i++) {
    const ws = addDays(from, 7 * i);
    const w: BenchWeek = { ws, bench: [], likelyBench: [], capacity: 0, free: 0 };
    for (const m of members) {
      const a = weekAlloc(m, ws, ctx);
      const cap = capacity(m, ws, ctx);
      w.capacity += cap;
      w.free += cap * Math.max(0, 1 - (a.confirmed + a.tentative) / 100);
      if (a.confirmed < BENCH_PCT) w.bench.push(m.id);
      if (a.confirmed + a.tentative < BENCH_PCT) w.likelyBench.push(m.id);
    }
    w.capacity = Math.round(w.capacity); w.free = Math.round(w.free);
    out.push(w);
  }
  return out;
}

/** When a goal will finish at its pace so far (progress per day since it started). */
export function goalProjection(g: Goal, ctx: GrowthCtx, today: ISODate): { on?: ISODate; late: boolean; progress: number } {
  const v = goalView(g, ctx, today);
  if (v.progress >= 100) return { on: today, late: false, progress: 100 };
  const days = daysBetween(g.start, today);
  if (v.progress <= 0 || days <= 0) return { late: false, progress: v.progress };
  const on = addDays(g.start, Math.ceil((days * 100) / v.progress));
  return { on, late: on > g.due, progress: v.progress };
}

export interface StaffingGuess { memberId: string; opportunity?: { id: string; name: string; start?: ISODate; probability: number }; confidence: 'high' | 'medium' | 'low' | 'none' }
/** Expected staffing from the pipeline: the most likely open opportunity each person is a candidate for. */
export function staffingForecast(memberIds: string[], td: TeamData): StaffingGuess[] {
  const opps = (td.pipeline?.opportunities ?? []).filter(isOpenOpp);
  return memberIds.map(id => {
    const mine = opps.filter(o => o.candidateIds.includes(id)).sort((a, b) => b.probability - a.probability || (a.expectedStart ?? '9').localeCompare(b.expectedStart ?? '9'));
    const o = mine[0];
    if (!o) return { memberId: id, confidence: 'none' };
    return { memberId: id, opportunity: { id: o.id, name: o.name, start: o.expectedStart, probability: o.probability }, confidence: o.probability >= 80 ? 'high' : o.probability >= 50 ? 'medium' : 'low' };
  });
}

// ---------------- roadmap (FWD-02)
export type RoadKind = 'learning' | 'cert' | 'goal' | 'project' | 'roll-off';
export interface RoadItem { date: ISODate; kind: RoadKind; title: string; tentative?: boolean; href?: string }
export const quarterOf = (d: ISODate) => Math.floor((Number(d.slice(5, 7)) - 1) / 3) + 1;

export function roadmap(m: Member, year: number, td: TeamData): Record<1 | 2 | 3 | 4, RoadItem[]> {
  const out: RoadItem[] = [];
  const inYear = (d?: string) => !!d && d.startsWith(String(year));
  const g = td.growth;
  if (g) {
    for (const p of paths(g.items, g.logs, m.id, td.today)) {
      if (p.name === 'Other learning') continue;
      const when = p.eta.kind === 'date' ? p.eta.on : p.eta.kind === 'done' ? p.eta.on : p.due;
      if (inYear(when)) out.push({ date: when!, kind: 'learning', title: `${p.name}${p.eta.kind === 'done' ? ' done' : p.eta.kind === 'date' ? ` done (ETA, ${p.pct}% now)` : ' due'}`, tentative: p.eta.kind === 'date', href: '#/learning' });
    }
    for (const c of certifications(g.items, m.id)) {
      const when = c.cert?.resultOn ?? c.cert?.examDate ?? c.due;
      if (inYear(when)) out.push({ date: when!, kind: 'cert', title: `${c.title}${c.cert?.result === 'pass' ? ' passed' : c.cert?.examDate ? ' exam' : ' due'}`, href: '#/learning' });
    }
    for (const goal of g.goals.filter(x => x.memberId === m.id && (x.status === 'active' || x.status === 'achieved'))) {
      if (inYear(goal.due)) out.push({ date: goal.due, kind: 'goal', title: `Goal: ${goal.title}${goal.status === 'achieved' ? ' (achieved)' : ''}`, href: '#/goals' });
    }
  }
  for (const o of (td.pipeline?.opportunities ?? []).filter(o => isOpenOpp(o) && o.candidateIds.includes(m.id))) {
    if (inYear(o.expectedStart)) out.push({ date: o.expectedStart!, kind: 'project', title: `${o.name} may start (${o.probability}%)`, tentative: true, href: `#/pipeline/${o.id}` });
  }
  if (td.alloc) {
    for (const a of td.alloc.allocations.filter(a => a.memberId === m.id && a.layer !== 'plan' && a.confidence === 'confirmed')) {
      const p = td.alloc.projects.find(x => x.id === a.projectId);
      if (!p || p.kind === 'bench') continue;
      if (inYear(a.start) && a.start > yearStart(year)) out.push({ date: a.start, kind: 'project', title: `${p.name} starts`, href: '#/allocation' });
      if (inYear(a.end) && a.end < `${year}-12-31`) out.push({ date: a.end, kind: 'roll-off', title: `${p.name} ends`, href: '#/allocation' });
    }
  }
  out.sort((a, b) => a.date.localeCompare(b.date));
  const q: Record<1 | 2 | 3 | 4, RoadItem[]> = { 1: [], 2: [], 3: [], 4: [] };
  for (const it of out) q[quarterOf(it.date) as 1 | 2 | 3 | 4].push(it);
  return q;
}
