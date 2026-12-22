// Pipeline & staffing (PRD §6.12, §11.10, §11.11): readiness score, skill fit, availability, matching,
// demand vs supply. Pure functions over the data.
import { addDays, daysBetween, type ISODate } from '../dates';
import {
  READINESS_ITEMS, type Member, type OpenPoint, type Opportunity, type OpportunityRole, type ReadinessItemId, type Skill, type SkillAssessment,
} from '../model/types';
import { BENCH_PCT, benchWeeks, weekAlloc, type AllocCtx } from './alloc';
import type { GrowthCtx } from './goals';
import { INDEPENDENT, certifications, levelOf, paths } from './learning';
import { isManagerPoint, weekStartOf } from './people';

/** "Raised with the manager" counts for this many days (§11.10, R03). */
export const RAISED_DAYS = 14;
/** R03: bench this many weeks or more and not raised */
export const BENCH_RAISE_WEEKS = 4;
/** R11: an opportunity starting within this many days needs a candidate */
export const CANDIDATE_DAYS = 28;
/** Available for a start = allocation at most this % in the start weeks (§11.11) */
export const AVAILABLE_PCT = 50;
/** Statuses still in play */
export const OPEN_STATUSES = ['heard', 'likely', 'confirmed', 'staffing'] as const;
export const isOpenOpp = (o: Opportunity) => (OPEN_STATUSES as readonly string[]).includes(o.status);
/** "Likely" for R13 and demand: likely or further on */
export const isLikelyOpp = (o: Opportunity) => o.status === 'likely' || o.status === 'confirmed' || o.status === 'staffing';

export interface StaffingCtx { growth: GrowthCtx; points: OpenPoint[]; managers: Set<string> }

/** The last manager point that names the member (created or followed up), as a date. */
export function lastRaised(memberId: string, points: OpenPoint[], managers: Set<string>): ISODate | undefined {
  return points.filter(p => p.memberIds.includes(memberId) && isManagerPoint(p, managers))
    .map(p => [p.createdAt.slice(0, 10), p.followedUpOn ?? ''].sort().at(-1)!).sort().at(-1);
}

export interface ReadinessLine { id: ReadinessItemId; label: string; weight: number; points: number; done: boolean; auto: boolean; on?: ISODate; hint?: string }
export interface Readiness { score: number; lines: ReadinessLine[]; missing: ReadinessLine[] }

/**
 * Readiness score 0–100 (§11.10): a weighted checklist. Ticked items count; some also tick themselves from the data
 * (skills assessed, a learning path at 50 %+, a certification passed or booked, a recent manager point).
 * "Raised with manager" ticked by hand also expires after 14 days.
 */
export function readiness(m: Member, today: ISODate, ctx: StaffingCtx): Readiness {
  const g = ctx.growth;
  const assessed = g.assessments.filter(a => a.memberId === m.id && a.level > 0).length;
  const bestPath = Math.max(0, ...paths(g.items, g.logs, m.id, today).filter(p => p.name !== 'Other learning').map(p => p.pct));
  const certs = certifications(g.items, m.id);
  const passed = certs.find(c => c.cert?.result === 'pass' || (c.status === 'done' && c.cert?.result !== 'fail'));
  const booked = certs.find(c => c.cert?.examDate && c.cert.examDate >= today && !c.cert.result);
  const raised = lastRaised(m.id, ctx.points, ctx.managers);
  const lines = READINESS_ITEMS.map(it => {
    const manual = m.readiness?.[it.id];
    let done = !!manual?.done, auto = false, points = 0, on = manual?.on, hint: string | undefined;
    if (it.id === 'raised' && done && on && daysBetween(on, today) > RAISED_DAYS) { done = false; hint = `last ticked ${on}`; }
    if (!done) {
      if (it.id === 'skills' && assessed >= 3) { done = auto = true; hint = `${assessed} skills assessed`; }
      if (it.id === 'path' && bestPath >= 50) { done = auto = true; hint = `path at ${bestPath}%`; }
      if (it.id === 'cert' && passed) { done = auto = true; hint = passed.title; on = passed.cert?.resultOn ?? passed.doneOn; }
      if (it.id === 'raised' && raised && daysBetween(raised, today) <= RAISED_DAYS) { done = auto = true; on = raised; hint = 'manager point'; }
    }
    if (done) points = it.weight;
    else if (it.id === 'cert' && booked) { points = 8; hint = `exam booked ${booked.cert!.examDate}`; }
    else if (it.id === 'path' && bestPath > 0) hint = `best path ${bestPath}%`;
    return { id: it.id, label: it.label, weight: it.weight, points, done, auto, on, hint };
  });
  const score = Math.min(100, lines.reduce((s, l) => s + l.points, 0));
  const missing = lines.filter(l => !l.done).sort((a, b) => (b.weight - b.points) - (a.weight - a.points));
  return { score, lines, missing };
}

/** Skill fit of a member for a role (§11.11): mean over the role's skills of min(level ÷ required, 1), × 100. */
export function skillFit(memberId: string, role: OpportunityRole, all: SkillAssessment[]): { fit: number; gaps: { skillId: string; level: number; need: number }[] } {
  if (!role.skillIds.length) return { fit: 0, gaps: [] };
  const gaps: { skillId: string; level: number; need: number }[] = [];
  let sum = 0;
  for (const sid of role.skillIds) {
    const lv = levelOf(all, memberId, sid)?.level ?? 0;
    sum += Math.min(lv / role.level, 1);
    if (lv < role.level) gaps.push({ skillId: sid, level: lv, need: role.level });
  }
  return { fit: Math.round((sum / role.skillIds.length) * 100), gaps };
}

/** The weeks that decide availability: from the start week, up to 4 weeks (or the duration). */
export function startWeeks(o: Opportunity, weekStart: number): ISODate[] {
  if (!o.expectedStart) return [];
  const ws = weekStartOf(o.expectedStart, weekStart);
  return Array.from({ length: Math.max(1, Math.min(4, o.weeks ?? 4)) }, (_, i) => addDays(ws, 7 * i));
}

/** Highest confirmed allocation % in the start weeks; available when ≤ 50 % (§11.11). */
export function availability(m: Member, o: Opportunity, alloc: AllocCtx): { maxPct: number; available: boolean; known: boolean } {
  const weeks = startWeeks(o, alloc.settings.weekStart);
  if (!weeks.length) return { maxPct: 0, available: true, known: false };
  const list = alloc.allocations.filter(a => a.memberId === m.id);
  const maxPct = Math.max(...weeks.map(ws => weekAlloc(m, ws, alloc, list).confirmed));
  return { maxPct, available: maxPct <= AVAILABLE_PCT, known: true };
}

export interface Match { member: Member; fit: number; gaps: { skillId: string; level: number; need: number }[]; maxPct: number; available: boolean; candidate: boolean }

/** Members ranked for a role (PIP-05): available first, then by skill fit, then lower allocation. */
export function matches(o: Opportunity, role: OpportunityRole, members: Member[], alloc: AllocCtx, all: SkillAssessment[]): Match[] {
  return members.map(m => {
    const f = skillFit(m.id, role, all);
    const a = availability(m, o, alloc);
    return { member: m, fit: f.fit, gaps: f.gaps, maxPct: a.maxPct, available: a.available, candidate: o.candidateIds.includes(m.id) };
  }).sort((x, y) => Number(y.available) - Number(x.available) || y.fit - x.fit || x.maxPct - y.maxPct || x.member.name.localeCompare(y.member.name));
}

/** The best fit of a member over an opportunity's roles (for the bench board). */
export function bestFit(memberId: string, o: Opportunity, all: SkillAssessment[]): number {
  return Math.max(0, ...o.roles.map(r => skillFit(memberId, r, all).fit));
}

export interface DemandLine { skill: Skill; demand: number; opportunities: Opportunity[]; likely: number; supply: number; gap: number }

/**
 * Demand vs supply (PIP-06): for each skill asked by open opportunities, demand = Σ probability × people needed,
 * supply = members at level ≥ 3. Sorted by gap (demand − supply), biggest first.
 */
export function demandSupply(opps: Opportunity[], skills: Skill[], members: Member[], all: SkillAssessment[]): DemandLine[] {
  const by = new Map<string, DemandLine>();
  for (const o of opps.filter(isOpenOpp)) for (const r of o.roles) for (const sid of r.skillIds) {
    const skill = skills.find(s => s.id === sid);
    if (!skill) continue;
    const line = by.get(sid) ?? { skill, demand: 0, opportunities: [], likely: 0, supply: 0, gap: 0 };
    line.demand += (o.probability / 100) * r.count;
    if (!line.opportunities.includes(o)) { line.opportunities.push(o); if (isLikelyOpp(o)) line.likely++; }
    by.set(sid, line);
  }
  const ids = members.map(m => m.id);
  return [...by.values()].map(l => {
    const supply = ids.filter(id => (levelOf(all, id, l.skill.id)?.level ?? 0) >= INDEPENDENT).length;
    const demand = Math.round(l.demand * 10) / 10;
    return { ...l, demand, supply, gap: Math.round((demand - supply) * 10) / 10 };
  }).sort((a, b) => b.gap - a.gap || b.demand - a.demand || a.skill.name.localeCompare(b.skill.name));
}

export interface BenchRow { member: Member; /** null when there is no allocation data yet */ weeks: number | null; readiness: Readiness; raised?: ISODate; opportunities: { opp: Opportunity; fit: number; candidate: boolean }[] }

/** Bench board (PIP-04): members on bench now, longest first, with readiness and matching opportunities. */
export function benchBoard(members: Member[], today: ISODate, alloc: AllocCtx, from: ISODate | undefined, opps: Opportunity[], ctx: StaffingCtx): BenchRow[] {
  const ws = weekStartOf(today, alloc.settings.weekStart);
  return members.filter(m => weekAlloc(m, ws, alloc).confirmed < BENCH_PCT).map(m => {
    const b = benchWeeks(m, today, alloc, from);
    const open = opps.filter(isOpenOpp);
    const list = open.map(o => ({ opp: o, fit: bestFit(m.id, o, ctx.growth.assessments), candidate: o.candidateIds.includes(m.id) }))
      .filter(x => x.candidate || x.fit >= 50).sort((a, b) => Number(b.candidate) - Number(a.candidate) || b.fit - a.fit).slice(0, 3);
    return { member: m, weeks: b ? b.weeks : null, readiness: readiness(m, today, ctx), raised: lastRaised(m.id, ctx.points, ctx.managers), opportunities: list };
  }).sort((a, b) => (b.weeks ?? 0) - (a.weeks ?? 0) || a.readiness.score - b.readiness.score);
}

/** Opportunities that start within the R11 window (or are past their start) with no candidate. */
export function needCandidates(opps: Opportunity[], today: ISODate): Opportunity[] {
  return opps.filter(o => isOpenOpp(o) && o.expectedStart && daysBetween(today, o.expectedStart) <= CANDIDATE_DAYS
    && o.roles.length > 0 && o.candidateIds.length === 0);
}

/** Open opportunities in pipeline order: follow-up due first, then by start date. */
export function pipelineOrder(opps: Opportunity[], today: ISODate): Opportunity[] {
  const rank = (o: Opportunity) => (isOpenOpp(o) ? 0 : o.status === 'started' ? 1 : 2);
  return opps.slice().sort((a, b) => rank(a) - rank(b)
    || Number(!!b.followUpOn && b.followUpOn <= today) - Number(!!a.followUpOn && a.followUpOn <= today)
    || (a.expectedStart ?? '9999').localeCompare(b.expectedStart ?? '9999') || a.name.localeCompare(b.name));
}
