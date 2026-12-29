// Pure calculations over the team's records (no storage, no UI): 1:1 timing, wins, open points.
import { addDays, daysBetween, weekday, type ISODate } from '../dates';
import type { AllocCtx } from './alloc';
import type { GrowthCtx } from './goals';
import type { DutyDay, ImportBatch, TimesheetCheck, LeadReflection, Member, Note, NudgeState, OneOnOne, OpenPoint, BuddyPair, LeadAssessment, Objective, Opportunity, Reminder, Report, Settings, TeamEvent, Skill, Stakeholder, Win } from '../model/types';

/** Everything the rules and screens need, gathered once. */
export interface TeamData {
  today: ISODate;
  /** Local hour 0–23, for time-of-day rules */
  hour: number;
  settings: Settings;
  /** Active team members (without Me) */
  members: Member[];
  me?: Member;
  stakeholders: Stakeholder[];
  oneOnOnes: OneOnOne[];
  wins: Win[];
  points: OpenPoint[];
  notes: Note[];
  reflections: LeadReflection[];
  nudgeStates: NudgeState[];
  lastExportAt: string | null;
  syncOn: boolean;
  /** M3: projects, allocations, workload (absent in older callers: those rules then stay quiet) */
  alloc?: AllocCtx;
  batches?: ImportBatch[];
  /** M4: coverage roster and timesheet checks (leave is in alloc.leaves) */
  dutyDays?: DutyDay[];
  timesheetChecks?: TimesheetCheck[];
  /** M5: goals, skills, learning */
  growth?: GrowthCtx;
  /** M6: pipeline opportunities and the skill list */
  pipeline?: { opportunities: Opportunity[]; skills: Skill[] };
  /** M7: saved reports (R17) */
  reports?: Report[];
  /** M8 */
  objectives?: Objective[];
  reminders?: Reminder[];
  /** M9 */
  events?: TeamEvent[];
  pairs?: BuddyPair[];
  assessments?: LeadAssessment[];
}

export const OLD_POINT_DAYS = 14;
export const MANAGER_FOLLOW_UP_DAYS = 10;
export const NO_WIN_DAYS = 14;
/** R01 grace: a 1:1 is "overdue" this many days after the cadence */
export const ONE_ON_ONE_GRACE = 3;

/** First day of the week that contains `d` (weekStart: 0 Sun, 1 Mon, 6 Sat). */
export function weekStartOf(d: ISODate, weekStart: number): ISODate {
  const back = (weekday(d) - weekStart + 7) % 7;
  return addDays(d, -back);
}

// ---------------- 1:1s
const doneIndex = new WeakMap<OneOnOne[], Map<string, OneOnOne[]>>();
/** A member's held 1:1s, newest first. Grouped once per list, since it is asked for every member. */
export function doneOneOnOnes(all: OneOnOne[], memberId: string): OneOnOne[] {
  let idx = doneIndex.get(all);
  if (!idx) {
    idx = new Map();
    for (const o of all) { if (o.status !== 'done' || !o.withMemberId) continue; const a = idx.get(o.withMemberId); if (a) a.push(o); else idx.set(o.withMemberId, [o]); }
    for (const a of idx.values()) a.sort((x, y) => y.date.localeCompare(x.date) || y.updatedAt.localeCompare(x.updatedAt));
    doneIndex.set(all, idx);
  }
  return (idx.get(memberId) ?? []).slice();
}

const missedIndex = new WeakMap<OneOnOne[], Map<string, OneOnOne[]>>();
/** A member's missed / cancelled 1:1s, newest first. */
export function missedOneOnOnes(all: OneOnOne[], memberId: string): OneOnOne[] {
  let idx = missedIndex.get(all);
  if (!idx) {
    idx = new Map();
    for (const o of all) { if (o.status !== 'missed' || !o.withMemberId) continue; const a = idx.get(o.withMemberId); if (a) a.push(o); else idx.set(o.withMemberId, [o]); }
    for (const a of idx.values()) a.sort((x, y) => y.date.localeCompare(x.date) || y.updatedAt.localeCompare(x.updatedAt));
    missedIndex.set(all, idx);
  }
  return (idx.get(memberId) ?? []).slice();
}

export function draftFor(all: OneOnOne[], who: { memberId?: string; stakeholderId?: string }): OneOnOne | undefined {
  return all.filter(o => o.status === 'draft' && (who.memberId ? o.withMemberId === who.memberId : o.withStakeholderId === who.stakeholderId))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
}

export interface OneOnOneTiming {
  last?: ISODate;
  /** A 1:1 missed since the last one held: when, and who was unavailable; the due date follows its new date */
  missed?: OneOnOne;
  /** Days since the last 1:1 (undefined: never) */
  daysSince?: number;
  /** When the next one is due: the agreed next date, else last + cadence, else today */
  dueOn: ISODate;
  /** Days past due (negative = not yet due) */
  overdueBy: number;
}

export function oneOnOneTiming(m: Member, all: OneOnOne[], today: ISODate): OneOnOneTiming {
  const [last] = doneOneOnOnes(all, m.id);
  const missed = missedOneOnOnes(all, m.id).find(o => !last || o.date >= last.date);
  if (missed) {
    const dueOn = missed.nextDate ?? addDays(missed.date, m.oneOnOneCadenceDays);
    return { last: last?.date, daysSince: last ? daysBetween(last.date, today) : undefined, missed, dueOn, overdueBy: daysBetween(dueOn, today) };
  }
  if (!last) return { dueOn: today, overdueBy: 0 };
  const dueOn = last.nextDate ?? addDays(last.date, m.oneOnOneCadenceDays);
  return { last: last.date, daysSince: daysBetween(last.date, today), dueOn, overdueBy: daysBetween(dueOn, today) };
}

/** Members sorted for the 1:1 picker: never met first, then most overdue. */
export function byOneOnOneUrgency(members: Member[], all: OneOnOne[], today: ISODate): { member: Member; timing: OneOnOneTiming }[] {
  return members.map(member => ({ member, timing: oneOnOneTiming(member, all, today) }))
    .sort((a, b) => (a.timing.last ? 1 : 0) - (b.timing.last ? 1 : 0) || b.timing.overdueBy - a.timing.overdueBy || a.member.name.localeCompare(b.member.name));
}

// ---------------- wins
export const winsOf = (wins: Win[], memberId: string) => wins.filter(w => w.memberIds.includes(memberId)).sort((a, b) => b.date.localeCompare(a.date));
export function lastWinDate(wins: Win[], memberId: string): ISODate | undefined { return winsOf(wins, memberId)[0]?.date; }
export const winsBetween = (wins: Win[], from: ISODate, to: ISODate) => wins.filter(w => w.date >= from && w.date <= to);

// ---------------- open points
export const isOpen = (p: OpenPoint) => p.status === 'open' || p.status === 'waiting';
export const createdOn = (p: { createdAt: string }) => p.createdAt.slice(0, 10);
export const pointAge = (p: OpenPoint, today: ISODate) => daysBetween(createdOn(p), today);

export type PointFlag = 'overdue' | 'old' | null;
export function pointFlag(p: OpenPoint, today: ISODate): PointFlag {
  if (!isOpen(p)) return null;
  if (p.due && p.due < today) return 'overdue';
  if (pointAge(p, today) > OLD_POINT_DAYS) return 'old';
  return null;
}

/** Points that involve a member: about them or owned by them. */
export function pointsOfMember(points: OpenPoint[], memberId: string): OpenPoint[] {
  return points.filter(p => p.memberIds.includes(memberId) || (p.owner.kind === 'member' && p.owner.id === memberId));
}

export function managerIds(stakeholders: Stakeholder[]): Set<string> {
  return new Set(stakeholders.filter(s => s.relation === 'manager').map(s => s.id));
}
export function isManagerPoint(p: OpenPoint, managers: Set<string>): boolean {
  return p.audience === 'manager' || (p.owner.kind === 'stakeholder' && managers.has(p.owner.id));
}
/** Commitments the lead made to someone (owner me, about a member). */
export const isPromise = (p: OpenPoint) => p.owner.kind === 'me' && p.memberIds.length > 0 && p.audience !== 'manager';

/** Days since the point was created or last followed up. */
export function daysWithoutUpdate(p: OpenPoint, today: ISODate): number {
  const since = p.followedUpOn && p.followedUpOn > createdOn(p) ? p.followedUpOn : createdOn(p);
  return daysBetween(since, today);
}

export const sortPoints = (a: OpenPoint, b: OpenPoint) =>
  (a.priority === 'high' ? 0 : 1) - (b.priority === 'high' ? 0 : 1)
  || (a.due ?? '9999').localeCompare(b.due ?? '9999')
  || a.createdAt.localeCompare(b.createdAt);

// ---------------- notes parked for the next 1:1
export const agendaNotes = (notes: Note[], memberId: string) => notes.filter(n => n.forOneOnOne && !n.discussedIn && n.memberIds.includes(memberId));

// ---------------- prompts
export type PromptTopic = 'checkin' | 'wins' | 'workload' | 'bench' | 'learning' | 'feedback' | 'career' | 'team';

/** Topics in the order that fits this person right now (ONE-08). */
export function promptTopics(ctx: { daysSinceWin?: number; lastPulse?: { workload?: number; stress?: number }; newToSap: boolean }): PromptTopic[] {
  const out: PromptTopic[] = [];
  if ((ctx.lastPulse?.workload ?? 0) >= 4 || (ctx.lastPulse?.stress ?? 0) >= 4) out.push('workload');
  if (ctx.daysSinceWin === undefined || ctx.daysSinceWin > NO_WIN_DAYS) out.push('wins');
  if (ctx.newToSap) out.push('bench', 'learning');
  out.push('checkin', 'career', 'feedback', 'team', 'learning', 'wins', 'workload', 'bench');
  return [...new Set(out)];
}

export function lastPulse(all: OneOnOne[], memberId: string) {
  return doneOneOnOnes(all, memberId).find(o => o.pulse.workload || o.pulse.stress || o.pulse.mood)?.pulse;
}
