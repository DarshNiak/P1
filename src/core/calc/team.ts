// Team & lead (PRD §6.13, §6.14, §6.17): personal dates, team events, knowledge-share rota, buddy pairs,
// the lead's self-assessment and delegation, the first-90-days checklist. Pure functions.
import { addDays, daysBetween, type ISODate } from '../dates';
import { DEFAULTS } from '../../config';
import type { BuddyPair, CompetencyId, LeadAssessment, Member, OpenPoint, Settings, Skill, SkillAssessment, TeamEvent } from '../model/types';
import { COMPETENCIES } from '../model/types';
import { weekAlloc, type AllocCtx } from './alloc';
import { isOpen, type TeamData } from './people';

export const EVENT_GAP_DAYS = 30;
export const DATE_AHEAD_DAYS = 7;
export const PAIR_DAYS = 91;

// ---------------- personal dates (PER-01, PER-03)
export interface PersonalDate { memberId: string; kind: 'birthday' | 'anniversary'; on: ISODate; years?: number }
/** Birthdays (shared as day + month) and work anniversaries (from the company join date) in the next `days` days. */
export function upcomingDates(members: Member[], today: ISODate, days = DATE_AHEAD_DAYS): PersonalDate[] {
  const out: PersonalDate[] = [];
  const end = addDays(today, days);
  const y = Number(today.slice(0, 4));
  const next = (mmdd: string) => {
    for (const yy of [y, y + 1]) {
      // 29 Feb in a year without it: the 28th
      let d = `${yy}-${mmdd}`;
      if (mmdd === '02-29' && !(yy % 4 === 0 && (yy % 100 !== 0 || yy % 400 === 0))) d = `${yy}-02-28`;
      if (d >= today) return d;
    }
    return undefined;
  };
  for (const m of members) {
    if (m.status === 'archived') continue;
    if (m.personal.birthdayMMDD) { const d = next(m.personal.birthdayMMDD); if (d && d <= end) out.push({ memberId: m.id, kind: 'birthday', on: d }); }
    if (m.joinedCompanyOn) {
      const d = next(m.joinedCompanyOn.slice(5));
      if (d && d <= end) { const years = Number(d.slice(0, 4)) - Number(m.joinedCompanyOn.slice(0, 4)); if (years >= 1) out.push({ memberId: m.id, kind: 'anniversary', on: d, years }); }
    }
  }
  return out.sort((a, b) => a.on.localeCompare(b.on));
}

// ---------------- events (TBD-01/04)
export const heldEvents = (events: TeamEvent[]) => events.filter(e => e.status === 'held').sort((a, b) => b.date.localeCompare(a.date));
export const lastEvent = (events: TeamEvent[], today: ISODate) => events.filter(e => e.status !== 'cancelled' && e.date <= today).sort((a, b) => b.date.localeCompare(a.date))[0];
export const nextEvent = (events: TeamEvent[], today: ISODate) => events.filter(e => e.status === 'planned' && e.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0];
/** Average pulse per kind (TBD-05): what the team enjoys */
export function pulseByKind(events: TeamEvent[]): { kind: string; avg: number; n: number }[] {
  const m = new Map<string, number[]>();
  for (const e of events) if (e.pulse) m.set(e.kind, [...(m.get(e.kind) ?? []), e.pulse]);
  return [...m].map(([kind, v]) => ({ kind, avg: Math.round((v.reduce((s, x) => s + x, 0) / v.length) * 10) / 10, n: v.length })).sort((a, b) => b.avg - a.avg);
}

// ---------------- knowledge-share rota (TBD-02)
export const rotaWeeks = (s: Settings) => s.rotaWeeks ?? DEFAULTS.rotaWeeks;
export interface RotaRow { member: Member; last?: ISODate; next?: ISODate; daysSince?: number; topic?: string }
/** Who presents next: the one who presented longest ago (never first), with a topic from what they are learning now. */
export function rota(members: Member[], events: TeamEvent[], topics: Map<string, string>): RotaRow[] {
  const ks = events.filter(e => e.kind === 'knowledge share' && e.status !== 'cancelled' && e.presenterId);
  return members.filter(m => !m.isMe && m.status !== 'archived').map(m => {
    const mine = ks.filter(e => e.presenterId === m.id).map(e => e.date).sort();
    const today = new Date().toISOString().slice(0, 10);
    return { member: m, last: mine.filter(d => d <= today).at(-1), next: mine.find(d => d > today), topic: topics.get(m.id) };
  }).sort((a, b) => (a.next ? 1 : 0) - (b.next ? 1 : 0) || (a.last ?? '').localeCompare(b.last ?? '') || a.member.name.localeCompare(b.member.name));
}
/** When the next knowledge share is due: N weeks after the last one (or now). */
export function nextShareDue(events: TeamEvent[], s: Settings, today: ISODate): ISODate {
  const last = events.filter(e => e.kind === 'knowledge share' && e.status !== 'cancelled').map(e => e.date).sort().at(-1);
  if (!last) return today;
  const due = addDays(last, 7 * rotaWeeks(s));
  return due < today ? today : due;
}

// ---------------- buddy pairs (TBD-03)
export const activePairs = (pairs: BuddyPair[], today: ISODate) => pairs.filter(p => p.start <= today && (!p.end || p.end >= today));
export const buddyOf = (pairs: BuddyPair[], memberId: string, today: ISODate) => activePairs(pairs, today).filter(p => p.mentorId === memberId || p.menteeId === memberId);
/** Suggested pairs: each new-to-SAP member with the SAP-experienced member who has the fewest mentees, not paired before if possible. */
export function suggestPairs(members: Member[], pairs: BuddyPair[], today: ISODate): { mentorId: string; menteeId: string }[] {
  const team = members.filter(m => !m.isMe && m.status !== 'archived');
  const mentors = team.filter(m => m.track === 'sap-experienced');
  const mentees = team.filter(m => m.track === 'new-to-sap' && !activePairs(pairs, today).some(p => p.menteeId === m.id));
  if (!mentors.length) return [];
  const load = new Map(mentors.map(m => [m.id, activePairs(pairs, today).filter(p => p.mentorId === m.id).length]));
  return mentees.map(e => {
    const before = new Set(pairs.filter(p => p.menteeId === e.id).map(p => p.mentorId));
    const pick = [...mentors].sort((a, b) => (before.has(a.id) ? 1 : 0) - (before.has(b.id) ? 1 : 0) || load.get(a.id)! - load.get(b.id)! || a.name.localeCompare(b.name))[0];
    load.set(pick.id, load.get(pick.id)! + 1);
    return { mentorId: pick.id, menteeId: e.id };
  });
}
export const pairDue = (p: BuddyPair, today: ISODate) => daysBetween(p.start, today) >= PAIR_DAYS;

// ---------------- lead self-assessment (LEAD-05)
export const assessmentId = (on: ISODate) => `assess-${on.slice(0, 7)}`;
export const average = (a: LeadAssessment) => { const v = Object.values(a.scores).filter((x): x is number => typeof x === 'number'); return v.length ? Math.round((v.reduce((s, x) => s + x, 0) / v.length) * 10) / 10 : 0; };
/** O7: latest average minus the first assessment of the year (undefined until there are two months). */
export function assessmentChange(list: LeadAssessment[], year: number, asOf: ISODate): number | undefined {
  const mine = list.filter(a => a.on.startsWith(String(year)) && a.on <= asOf).sort((a, b) => a.on.localeCompare(b.on));
  if (mine.length < 2) return mine.length ? 0 : undefined;
  return Math.round((average(mine.at(-1)!) - average(mine[0])) * 10) / 10;
}
export const weakest = (a: LeadAssessment): CompetencyId | undefined =>
  COMPETENCIES.map(c => ({ id: c.id, v: a.scores[c.id] })).filter(x => x.v !== undefined).sort((x, y) => x.v! - y.v!)[0]?.id;

// ---------------- delegation (LEAD-06)
export interface DelegateCandidate { member: Member; pct?: number; open: number; skill?: { name: string; level: number } }
/** People who could take a point: those with a skill named in the point (level 2+) first, then the least allocated,
 *  then the fewest open points they own. */
export function delegateCandidates(members: Member[], points: OpenPoint[], ws: ISODate, ctx?: AllocCtx,
  match?: { text: string; skills: Skill[]; assessments: SkillAssessment[] }): DelegateCandidate[] {
  const t = (match?.text ?? '').toLowerCase();
  const named = match && t.length > 2 ? match.skills.filter(s => s.name.length > 2 && t.includes(s.name.toLowerCase().replace(/\s*\(.*\)$/, ''))) : [];
  return members.filter(m => !m.isMe && m.status !== 'archived').map(m => {
    const best = named.map(s => ({ name: s.name, level: match!.assessments.find(a => a.memberId === m.id && a.skillId === s.id)?.level ?? 0 }))
      .filter(x => x.level >= 2).sort((a, b) => b.level - a.level)[0];
    return { member: m, pct: ctx && ctx.allocations.length ? weekAlloc(m, ws, ctx).confirmed : undefined,
      open: points.filter(p => isOpen(p) && p.owner.kind === 'member' && p.owner.id === m.id).length, skill: best };
  }).sort((a, b) => (b.skill?.level ?? 0) - (a.skill?.level ?? 0) || (a.pct ?? 0) - (b.pct ?? 0) || a.open - b.open || a.member.name.localeCompare(b.member.name));
}
export const delegated = (points: OpenPoint[]) => points.filter(p => p.delegation && p.owner.kind === 'member');
export const DELEGATION_LEVELS: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: '1 · Do as I say', 2: '2 · Look into it, I decide', 3: '3 · Suggest, I approve', 4: '4 · Decide, tell me after', 5: '5 · Fully own it',
};

// ---------------- first 90 days (LEAD-09, Appendix B.3)
export interface NinetyItem { id: string; label: string; done: boolean; auto: boolean; href?: string }
export function first90(td: TeamData, manual: Record<string, boolean>): NinetyItem[] {
  const team = td.members.filter(m => !m.isMe);
  const everyone = (f: (m: Member) => boolean) => team.length > 0 && team.every(f);
  const g = td.growth;
  const done1on1 = (m: Member) => td.oneOnOnes.some(o => o.withMemberId === m.id && o.status === 'done');
  const list: [string, string, boolean | undefined, string?][] = [
    ['first-1on1', 'First 1:1 with everyone (career goals, how they like to work)', everyone(done1on1), '#/one-on-one'],
    ['skills', 'Skills matrix baseline for everyone', g ? everyone(m => g.assessments.some(a => a.memberId === m.id)) : false, '#/skills'],
    ['goals', 'A goal for each person', g ? everyone(m => g.goals.some(x => x.memberId === m.id && x.status !== 'dropped')) : false, '#/goals'],
    ['cadence', 'Agreed 1:1 cadence', undefined, '#/team'],
    ['manager', 'Manager expectations written down', undefined, '#/stakeholders'],
    ['report', 'First weekly report sent', (td.reports ?? []).some(r => r.kind === 'weekly' && !!r.sentOn), '#/reports'],
    ['event', 'First team event', (td.events ?? []).some(e => e.status === 'held'), '#/events'],
    ['share', 'First knowledge-share session', (td.events ?? []).some(e => e.status === 'held' && e.kind === 'knowledge share'), '#/events'],
    ['buddies', 'Buddy pairs set', (td.pairs ?? []).length > 0, '#/events'],
    ['readiness', 'Readiness plan for each bench member', undefined, '#/pipeline/bench'],
    ['assessment', 'First self-assessment', (td.assessments ?? []).length > 0, '#/lead/assessment'],
  ];
  return list.map(([id, label, auto, href]) => ({ id, label, auto: auto !== undefined, done: auto ?? !!manual[id], href }));
}
