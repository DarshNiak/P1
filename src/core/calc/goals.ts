// Goals (PRD §6.6, §11.8): key-result values (typed in or computed), progress, expected progress, health, SMART hints.
import { daysBetween, type ISODate } from '../dates';
import type { Goal, KeyResult, LearningItem, LearningLog, SkillAssessment, Win } from '../model/types';
import { hoursIn, levelOf } from './learning';

export interface GrowthCtx {
  goals: Goal[];
  assessments: SkillAssessment[];
  items: LearningItem[];
  logs: LearningLog[];
  wins: Win[];
}

export type GoalHealth = 'draft' | 'not-started' | 'on-track' | 'at-risk' | 'off-track' | 'complete' | 'achieved' | 'missed' | 'dropped';
export const HEALTH_LABELS: Record<GoalHealth, string> = {
  draft: 'Draft', 'not-started': 'Not started', 'on-track': 'On track', 'at-risk': 'At risk', 'off-track': 'Off track',
  complete: 'Target reached', achieved: 'Achieved', missed: 'Missed', dropped: 'Dropped',
};
/** Points behind the expected progress before a goal is at risk / off track (§11.8). */
export const AT_RISK_PTS = 10;
export const OFF_TRACK_PTS = 25;

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const end = (g: Goal, today: ISODate) => (today < g.due ? today : g.due);

/** The value of a key result today: from the data for an auto key result, else the last value typed in. */
export function krValue(kr: KeyResult, g: Goal, ctx: GrowthCtx, today: ISODate): number {
  if (!kr.auto) return kr.current;
  const from = g.start, to = end(g, today);
  switch (kr.auto.metric) {
    case 'learning-hours': return hoursIn(ctx.logs, g.memberId, from, to);
    case 'skill-level': return kr.auto.skillId ? levelOf(ctx.assessments, g.memberId, kr.auto.skillId)?.level ?? 0 : kr.current;
    case 'cert-passed': {
      const certs = ctx.items.filter(i => i.memberId === g.memberId && i.kind === 'certification' && (kr.auto!.itemId ? i.id === kr.auto!.itemId : true));
      return certs.some(i => i.cert?.result === 'pass' && (kr.auto!.itemId || (i.cert.resultOn ?? i.doneOn ?? to) >= from)) ? 1 : 0;
    }
    case 'items-done': return ctx.items.filter(i => i.memberId === g.memberId && i.status === 'done' && (i.doneOn ?? i.updatedAt.slice(0, 10)) >= from).length;
    case 'wins': return ctx.wins.filter(w => w.memberIds.includes(g.memberId) && w.date >= from && w.date <= to).length;
  }
}

/** 0–1: how far from the starting value to the target (reversed when lower is better). */
export function krProgress(kr: KeyResult, value: number): number {
  if (kr.unit === 'bool') return value >= 1 ? 1 : 0;
  const span = kr.direction === 'down' ? kr.baseline - kr.target : kr.target - kr.baseline;
  if (span <= 0) return (kr.direction === 'down' ? value <= kr.target : value >= kr.target) ? 1 : 0;
  return clamp01((kr.direction === 'down' ? kr.baseline - value : value - kr.baseline) / span);
}

export interface GoalView {
  health: GoalHealth;
  /** 0–100 */
  progress: number;
  /** 0–100: share of the time gone */
  expected: number;
  /** Progress minus expected, in points */
  delta: number;
  values: Record<string, number>;
  krPct: Record<string, number>;
  lastCheckIn?: ISODate;
  confidence?: number;
  daysLeft: number;
}

export function goalView(g: Goal, ctx: GrowthCtx, today: ISODate): GoalView {
  const values: Record<string, number> = {}, krPct: Record<string, number> = {};
  for (const kr of g.keyResults) { values[kr.id] = krValue(kr, g, ctx, today); krPct[kr.id] = Math.round(krProgress(kr, values[kr.id]) * 100); }
  const progress = g.keyResults.length ? Math.round(g.keyResults.reduce((s, k) => s + krPct[k.id], 0) / g.keyResults.length) : 0;
  const total = Math.max(1, daysBetween(g.start, g.due));
  const expected = Math.round(clamp01(daysBetween(g.start, today) / total) * 100);
  const delta = progress - expected;
  const last = g.checkIns.at(-1);
  const confidence = [...g.checkIns].reverse().find(c => c.confidence)?.confidence;
  let health: GoalHealth;
  if (g.status !== 'active') health = g.status;
  else if (g.keyResults.length && progress >= 100) health = 'complete';
  else if (today > g.due) health = 'off-track';
  else if (today < g.start) health = 'not-started';
  else if (delta < -OFF_TRACK_PTS) health = 'off-track';
  else if (delta < -AT_RISK_PTS || (confidence !== undefined && confidence <= 2)) health = 'at-risk';
  else health = 'on-track';
  return { health, progress, expected, delta, values, krPct, lastCheckIn: last?.on, confidence, daysLeft: daysBetween(today, g.due) };
}

export const goalsOf = (goals: Goal[], memberId: string) => goals.filter(g => g.memberId === memberId);
export const activeGoals = (goals: Goal[], memberId?: string) => goals.filter(g => g.status === 'active' && (!memberId || g.memberId === memberId));

const HEALTH_ORDER: GoalHealth[] = ['off-track', 'at-risk', 'complete', 'on-track', 'not-started', 'draft', 'achieved', 'missed', 'dropped'];
export const healthRank = (h: GoalHealth) => HEALTH_ORDER.indexOf(h);

/**
 * SMART hints for the goal builder (GOL-05). Hints, not rules: only "at least one key result" is enforced, and only
 * when the goal is activated.
 */
export function smartHints(g: { title: string; why?: string; start?: ISODate; due?: ISODate; keyResults: Pick<KeyResult, 'metric' | 'unit' | 'baseline' | 'target' | 'auto'>[] }): string[] {
  const out: string[] = [];
  const t = g.title.trim();
  if (t && t.split(/\s+/).length < 3) out.push('Say exactly what: "Deliver a CAP service on BTP" says more than "CAP".');
  if (/\b(better|improve|more|learn|understand|know)\b/i.test(t) && !/\d/.test(t) && !g.keyResults.length) out.push('Words like "improve" or "learn" need a number: add a key result.');
  if (!g.keyResults.length) out.push('Add a key result with a number (hours, a level, a count or yes/no).');
  if (!g.due) out.push('Add a due date.');
  else if (g.start && daysBetween(g.start, g.due) > 200) out.push('More than 6 months away: split it into a goal for this quarter.');
  else if (g.start && daysBetween(g.start, g.due) < 14) out.push('Under 2 weeks: this is more a task than a goal.');
  if (!g.why?.trim()) out.push('Why does it matter? Link it to getting on a project or to their career.');
  for (const k of g.keyResults) {
    if (!k.auto && k.unit !== 'bool' && k.target === k.baseline) out.push(`"${k.metric || 'Key result'}": the target equals the starting value.`);
    if (k.unit === 'level' && (k.target > 4 || k.target < 0)) out.push(`"${k.metric || 'Key result'}": levels go from 0 to 4.`);
    if (k.unit === '%' && (k.target > 100 || k.target < 0)) out.push(`"${k.metric || 'Key result'}": a % goes from 0 to 100.`);
  }
  return out;
}

/** The key results after a check-in: typed-in values replace `current` (auto key results keep theirs). */
export function applyCheckIn(g: Goal, values: Record<string, number>): KeyResult[] {
  return g.keyResults.map(k => (k.auto || values[k.id] === undefined ? k : { ...k, current: values[k.id] }));
}

/** A short status line for a 1:1, a report or a message. */
export function goalLine(g: Goal, v: GoalView): string {
  if (g.status !== 'active') return `${g.title}: ${HEALTH_LABELS[v.health].toLowerCase()}`;
  return `${g.title}: ${v.progress}% (expected ${v.expected}%), ${HEALTH_LABELS[v.health].toLowerCase()}`;
}
