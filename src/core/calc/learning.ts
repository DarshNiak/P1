// Skills and learning (PRD §6.7, §11.9): levels, gaps, learning pace, ETA, stalled, paths.
import { DEFAULTS } from '../../config';
import { addDays, daysBetween, type ISODate } from '../dates';
import type { LearningItem, LearningLog, Member, Settings, Skill, SkillAssessment, SkillLevel } from '../model/types';

/** Days of no learning, with an item in progress, after which learning is "stalled" (R09). */
export const STALLED_DAYS = 21;
/** Pace is measured over this many days (4 weeks). */
export const PACE_DAYS = 28;
/** Level from which someone "delivers alone on a project". */
export const INDEPENDENT = 3;

export const assessmentId = (memberId: string, skillId: string) => `sk-${memberId}-${skillId}`.slice(0, 64);

// ---------------- skills
export function levelOf(all: SkillAssessment[], memberId: string, skillId: string): SkillAssessment | undefined {
  return all.find(a => a.memberId === memberId && a.skillId === skillId);
}

export interface SkillGap { skill: Skill; level: SkillLevel; target: SkillLevel; targetBy?: ISODate; assessment: SkillAssessment }
/** Skills where the target is above the level: nearest target date first, then the biggest gap. */
export function gaps(memberId: string, skills: Skill[], all: SkillAssessment[]): SkillGap[] {
  const byId = new Map(skills.map(s => [s.id, s]));
  return all
    .filter(a => a.memberId === memberId && a.target !== undefined && a.target > a.level && byId.has(a.skillId))
    .map(a => ({ skill: byId.get(a.skillId)!, level: a.level, target: a.target!, targetBy: a.targetBy, assessment: a }))
    .sort((x, y) => (x.targetBy ?? '9999').localeCompare(y.targetBy ?? '9999') || (y.target - y.level) - (x.target - x.level) || x.skill.name.localeCompare(y.skill.name));
}

/** How many of these members are at least `min` in a skill (team bench strength). */
export function strength(skillId: string, memberIds: string[], all: SkillAssessment[], min = INDEPENDENT): number {
  return memberIds.filter(id => (levelOf(all, id, skillId)?.level ?? 0) >= min).length;
}

/** Skills grouped by category, categories and names in alphabetical order. */
export function byCategory(skills: Skill[]): [string, Skill[]][] {
  const m = new Map<string, Skill[]>();
  for (const s of [...skills].sort((a, b) => a.name.localeCompare(b.name))) m.set(s.category, [...(m.get(s.category) ?? []), s]);
  return [...m].sort((a, b) => a[0].localeCompare(b[0]));
}

/** The record after a new assessment: level, target and the history entry for the day (one per day). */
export function assess(prev: SkillAssessment | undefined, next: { level: SkillLevel; target?: SkillLevel; targetBy?: ISODate; source: SkillAssessment['source']; on: ISODate }) {
  const history = [...(prev?.history ?? []).filter(h => h.on !== next.on), { on: next.on, level: next.level, source: next.source }];
  return { level: next.level, target: next.target, targetBy: next.targetBy, source: next.source, assessedOn: next.on, history };
}

// ---------------- learning hours and pace
export function hoursIn(logs: LearningLog[], memberId: string, from: ISODate, to: ISODate): number {
  return round1(logs.filter(l => l.memberId === memberId && l.on >= from && l.on <= to).reduce((s, l) => s + l.hours, 0));
}
const round1 = (n: number) => Math.round(n * 10) / 10;

/** Learning hours per week over the last 4 weeks (§11.9). */
export function pace(logs: LearningLog[], memberId: string, today: ISODate): number {
  return round1(hoursIn(logs, memberId, addDays(today, -(PACE_DAYS - 1)), today) / (PACE_DAYS / 7));
}

/** Weekly learning-hours target (LRN-06): higher for someone on bench. */
export function weeklyTarget(settings: Settings, onBench: boolean): number {
  return onBench ? settings.benchLearningHours ?? DEFAULTS.benchLearningHours : settings.learningHoursTarget ?? DEFAULTS.learningHoursTarget;
}

export const itemHours = (logs: LearningLog[], itemId: string) => round1(logs.filter(l => l.itemId === itemId).reduce((s, l) => s + l.hours, 0));
export const lastLog = (logs: LearningLog[], memberId: string): ISODate | undefined =>
  logs.filter(l => l.memberId === memberId).map(l => l.on).sort().at(-1);

export const isOpenItem = (i: LearningItem) => i.status === 'planned' || i.status === 'in-progress';
export const itemsOf = (items: LearningItem[], memberId: string) => items.filter(i => i.memberId === memberId);

/** Hours left on an item: planned − logged (never below 0); undefined when no hours were planned. */
export function remaining(item: LearningItem, logs: LearningLog[]): number | undefined {
  if (item.plannedHours === undefined) return undefined;
  if (!isOpenItem(item)) return 0;
  return Math.max(0, round1(item.plannedHours - itemHours(logs, item.id)));
}

export type Eta = { kind: 'done'; on?: ISODate } | { kind: 'date'; on: ISODate; late: boolean } | { kind: 'none'; why: 'no-pace' | 'no-hours' };

/** Estimated finish of some hours at a pace: today + hours ÷ pace weeks. */
export function etaFor(hours: number, perWeek: number, today: ISODate, due?: ISODate): Eta {
  if (hours <= 0) return { kind: 'date', on: today, late: !!due && today > due };
  if (perWeek <= 0) return { kind: 'none', why: 'no-pace' };
  const on = addDays(today, Math.ceil((hours / perWeek) * 7));
  return { kind: 'date', on, late: !!due && on > due };
}

/** ETA of one item at the member's pace (§11.9). */
export function itemEta(item: LearningItem, logs: LearningLog[], today: ISODate): Eta {
  if (item.status === 'done') return { kind: 'done', on: item.doneOn };
  const left = remaining(item, logs);
  if (left === undefined) return { kind: 'none', why: 'no-hours' };
  return etaFor(left, pace(logs, item.memberId, today), today, item.due);
}

export interface PathView {
  name: string;
  items: LearningItem[];
  done: number;
  total: number;
  /** 0–100, by planned hours when every item has them, else by count */
  pct: number;
  hoursLeft: number;
  eta: Eta;
  due?: ISODate;
}

/** A member's learning paths (LRN-05): items grouped by path name, in order; items without a path form "Other learning". */
export function paths(items: LearningItem[], logs: LearningLog[], memberId: string, today: ISODate): PathView[] {
  const mine = itemsOf(items, memberId).filter(i => i.status !== 'dropped');
  const groups = new Map<string, LearningItem[]>();
  for (const i of mine) groups.set(i.path ?? '', [...(groups.get(i.path ?? '') ?? []), i]);
  const perWeek = pace(logs, memberId, today);
  return [...groups].map(([name, list]) => {
    list.sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.createdAt.localeCompare(b.createdAt));
    const done = list.filter(i => i.status === 'done').length;
    // by hours when hours are planned (steps without hours then count as 0), else by count
    const withHours = list.some(i => (i.plannedHours ?? 0) > 0);
    const planned = list.reduce((s, i) => s + (i.plannedHours ?? 0), 0);
    const left = list.reduce((s, i) => s + (remaining(i, logs) ?? 0), 0);
    const pct = !list.length ? 0 : withHours ? Math.round(((planned - left) / planned) * 100) : Math.round((done / list.length) * 100);
    const due = list.map(i => i.due).filter((d): d is string => !!d).sort().at(-1);
    const open = list.filter(isOpenItem);
    const eta: Eta = !open.length ? { kind: 'done', on: list.map(i => i.doneOn).filter((d): d is string => !!d).sort().at(-1) }
      : open.every(i => i.plannedHours === undefined) ? { kind: 'none', why: 'no-hours' } : etaFor(round1(left), perWeek, today, due);
    return { name: name || 'Other learning', items: list, done, total: list.length, pct, hoursLeft: round1(left), eta, due };
  }).sort((a, b) => (a.name === 'Other learning' ? 1 : 0) - (b.name === 'Other learning' ? 1 : 0) || a.name.localeCompare(b.name));
}

/**
 * Learning has stalled (§11.9, R09): an item is in progress, it was started at least 3 weeks ago, and no hours were
 * logged in the last 3 weeks.
 */
export function stalled(memberId: string, items: LearningItem[], logs: LearningLog[], today: ISODate): { since?: ISODate; days: number } | null {
  const going = itemsOf(items, memberId).filter(i => i.status === 'in-progress');
  if (!going.length) return null;
  const started = going.map(i => i.start ?? i.createdAt.slice(0, 10)).sort()[0];
  if (daysBetween(started, today) < STALLED_DAYS) return null;
  const last = lastLog(logs, memberId);
  if (last && daysBetween(last, today) < STALLED_DAYS) return null;
  return { since: last, days: daysBetween(last && last > started ? last : started, today) };
}

/** Certification items (LRN-04), next exam first, then passed ones. */
export function certifications(items: LearningItem[], memberId?: string): LearningItem[] {
  return items.filter(i => i.kind === 'certification' && (!memberId || i.memberId === memberId) && i.status !== 'dropped')
    .sort((a, b) => rankCert(a) - rankCert(b) || (a.cert?.examDate ?? a.due ?? '9999').localeCompare(b.cert?.examDate ?? b.due ?? '9999'));
}
function rankCert(i: LearningItem) { return i.cert?.result === 'pass' ? 2 : i.cert?.examDate ? 0 : 1; }

/** One member's learning at a glance (team list, profile). */
export function learningSummary(m: Member, items: LearningItem[], logs: LearningLog[], today: ISODate, weekStart: ISODate) {
  const mine = itemsOf(items, m.id);
  return {
    pace: pace(logs, m.id, today),
    week: hoursIn(logs, m.id, weekStart, addDays(weekStart, 6)),
    inProgress: mine.filter(i => i.status === 'in-progress').length,
    planned: mine.filter(i => i.status === 'planned').length,
    done: mine.filter(i => i.status === 'done').length,
    stalled: stalled(m.id, items, logs, today),
    last: lastLog(logs, m.id),
  };
}
