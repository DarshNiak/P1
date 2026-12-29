// Nudges (PRD §6.15): pure rules (data, today) → suggestions. Each nudge has a stable key that includes its
// "cycle" (e.g. the due date), so a snooze or dismiss holds for this occurrence and the next one fires again.
import { addDays, daysBetween, formatDate, weekday, type ISODate } from '../dates';
import type { Member } from '../model/types';
import {
  MANAGER_FOLLOW_UP_DAYS, NO_WIN_DAYS, ONE_ON_ONE_GRACE, daysWithoutUpdate, isManagerPoint, isOpen, isPromise, lastWinDate,
  managerIds, oneOnOneTiming, weekStartOf, winsBetween, type TeamData,
} from './people';
import { GAP_HOURS, OVERLOAD_PCT, benchWeeks, dataFrom, rollOff, weekAlloc, weekLoad } from './alloc';
import { COVERAGE_HORIZON_DAYS, NO_LEAVE_DAYS, REST_KINDS, coverageRange, coverageMin, periodPlan, planPeriods, redStretches, type CoverageCtx, type CoverageDay } from './leave';
import { activeGoals, goalView, goalsOf } from './goals';
import { stalled } from './learning';
import { BENCH_RAISE_WEEKS, RAISED_DAYS, demandSupply, isLikelyOpp, lastRaised, needCandidates, readiness } from './pipeline';
import { EVENT_GAP_DAYS, lastEvent, nextEvent, upcomingDates } from './team';
import { hasReport, monthDue, monthStart, addMonths } from './report';
import { dueDates, dueLabel, dueSummary, lastDue, timesheetHour } from './timesheets';

export type NudgePriority = 'now' | 'week' | 'fyi';
export interface NudgeAction { label: string; href: string }
export interface Nudge {
  key: string;
  rule: string;
  priority: NudgePriority;
  title: string;
  why: string;
  memberIds: string[];
  actions: NudgeAction[];
  /** Playbook card that helps */
  playbook?: string;
}

const name = (m: Member) => m.shortName || m.name;

export const RULES: { id: string; label: string; run: (d: TeamData) => Nudge[] }[] = [
  {
    id: 'R01', label: '1:1 overdue',
    run: d => d.members.flatMap(m => {
      const t = oneOnOneTiming(m, d.oneOnOnes, d.today);
      if (!t.last && !t.missed) {
        // a member added in the last few days is not "overdue" yet
        if (daysBetween(m.createdAt.slice(0, 10), d.today) < ONE_ON_ONE_GRACE) return [];
        return [{ key: `R01:${m.id}:first`, rule: 'R01', priority: 'week', title: `First 1:1 with ${name(m)}`,
          why: 'No 1:1 recorded yet. Start with career goals and how they like to work.', memberIds: [m.id],
          actions: [{ label: 'Start 1:1', href: `#/one-on-one/start/${m.id}` }], playbook: 'great-1on1' } satisfies Nudge];
      }
      if (t.overdueBy <= ONE_ON_ONE_GRACE) return [];
      return [{ key: `R01:${m.id}:${t.dueOn}`, rule: 'R01', priority: t.overdueBy > 14 ? 'now' : 'week',
        title: `1:1 overdue: ${name(m)}`, why: t.missed
          ? `The 1:1 on ${t.missed.date} was missed; it was moved to ${t.dueOn}.${t.last ? ` Last held ${t.daysSince} days ago.` : ''}`
          : `Last 1:1 ${t.daysSince} days ago (every ${m.oneOnOneCadenceDays} days).`, memberIds: [m.id],
        actions: [{ label: 'Start 1:1', href: `#/one-on-one/start/${m.id}` }], playbook: 'great-1on1' } satisfies Nudge];
    }),
  },
  {
    id: 'R02', label: 'No recent win',
    run: d => {
      const ws = weekStartOf(d.today, d.settings.weekStart);
      // on Fridays R22 lists everyone without a win this week; skip the per-person nudge then
      if (weekday(d.today) === 5) return [];
      return d.members.flatMap(m => {
        if (daysBetween(m.createdAt.slice(0, 10), d.today) < NO_WIN_DAYS) return [];
        const last = lastWinDate(d.wins, m.id);
        const days = last ? daysBetween(last, d.today) : undefined;
        if (days !== undefined && days <= NO_WIN_DAYS) return [];
        return [{ key: `R02:${m.id}:${ws}`, rule: 'R02', priority: 'week', title: `Look for a small win of ${name(m)}`,
          why: days === undefined ? 'No win logged yet.' : `Last win ${days} days ago.`, memberIds: [m.id],
          actions: [{ label: 'Log a win', href: `#/wins/new/${m.id}` }], playbook: 'small-win' } satisfies Nudge];
      });
    },
  },
  {
    id: 'R10', label: 'Manager point without follow-up',
    run: d => {
      const mgr = managerIds(d.stakeholders);
      return d.points.filter(p => isOpen(p) && isManagerPoint(p, mgr) && daysWithoutUpdate(p, d.today) > MANAGER_FOLLOW_UP_DAYS).map(p => ({
        key: `R10:${p.id}:${p.followedUpOn ?? 'none'}`, rule: 'R10', priority: 'now' as const, title: `Follow up with your manager: ${p.title}`,
        why: `No update for ${daysWithoutUpdate(p, d.today)} days.`, memberIds: p.memberIds,
        actions: [{ label: 'Open point', href: `#/points/${p.id}` }], playbook: 'manager-visibility',
      }));
    },
  },
  {
    id: 'R16', label: 'Weekly reflection',
    run: d => {
      const wd = weekday(d.today);
      const late = (wd === 5 && d.hour >= 17) || wd === 6 || wd === 0;
      if (!late) return [];
      const ws = weekStartOf(d.today, d.settings.weekStart);
      if (d.reflections.some(r => r.weekStart === ws && r.done)) return [];
      return [{ key: `R16:${ws}`, rule: 'R16', priority: 'week', title: 'Your 5-minute weekly reflection',
        why: 'What went well, what you avoided, what you will do differently next week.', memberIds: [],
        actions: [{ label: 'Reflect now', href: '#/lead/reflection' }] }];
    },
  },
  {
    id: 'R22', label: 'Friday win check',
    run: d => {
      if (weekday(d.today) !== 5 || !d.members.length) return [];
      const ws = weekStartOf(d.today, d.settings.weekStart);
      const week = winsBetween(d.wins, ws, d.today);
      const without = d.members.filter(m => !week.some(w => w.memberIds.includes(m.id)));
      if (!without.length) return [];
      return [{ key: `R22:${ws}`, rule: 'R22', priority: 'now', title: 'Friday win check',
        why: `No win logged this week for ${without.map(name).join(', ')}. Look for one small win for each person.`,
        memberIds: without.map(m => m.id), actions: [{ label: 'Win check', href: '#/wins/friday' }], playbook: 'small-win' }];
    },
  },
  {
    id: 'R24', label: 'Backup',
    run: d => {
      const last = d.lastExportAt?.slice(0, 10);
      const days = last ? daysBetween(last, d.today) : undefined;
      if (!d.members.length || (days !== undefined && days < 7)) return [];
      return [{ key: `R24:${last ?? 'never'}`, rule: 'R24', priority: d.syncOn ? 'fyi' : 'week', title: 'Download a backup',
        why: `${days === undefined ? 'No backup file yet.' : `Last backup ${days} days ago.`}${d.syncOn ? ' Sync is on; a file is a second safety net.' : ' Your data lives only on your devices.'}`,
        memberIds: [], actions: [{ label: 'Export', href: '#/settings' }] }];
    },
  },
  {
    id: 'R25', label: 'Promise past due',
    run: d => d.points.filter(p => isOpen(p) && isPromise(p) && p.due && p.due < d.today).map(p => {
      const who = p.memberIds.map(id => d.members.find(m => m.id === id)).filter(Boolean).map(m => name(m!));
      return {
        key: `R25:${p.id}:${p.due}`, rule: 'R25', priority: 'now' as const, title: `Keep your promise: ${p.title}`,
        why: `Due ${formatDate(p.due)}${who.length ? ` (to ${who.join(', ')})` : ''}. Do it, or tell them the new date.`, memberIds: p.memberIds,
        actions: [{ label: 'Open point', href: `#/points/${p.id}` }],
      };
    }),
  },
];

// ---------------- M3: allocation and workload rules
function lastWeeks(d: TeamData, n: number): ISODate[] {
  const ws = weekStartOf(d.today, d.settings.weekStart);
  return Array.from({ length: n }, (_, i) => addDays(ws, -7 * (n - 1 - i)));
}
/** Overloaded in two consecutive weeks of the last three (load ≥ 110% or stress ≥ 4), R04. */
export function overloaded(m: Member, d: TeamData): { ws: ISODate; why: string } | null {
  if (!d.alloc) return null;
  const weeks = lastWeeks(d, 3).map(ws => weekLoad(m, ws, d.alloc!));
  for (let i = weeks.length - 1; i > 0; i--) {
    const [a, b] = [weeks[i - 1], weeks[i]];
    if ((a.load ?? 0) >= OVERLOAD_PCT && (b.load ?? 0) >= OVERLOAD_PCT) return { ws: b.ws, why: `Load ${a.load}% and ${b.load}% in two weeks in a row.` };
    if ((a.stress ?? 0) >= 4 && (b.stress ?? 0) >= 4) return { ws: b.ws, why: `Stress ${a.stress} and ${b.stress} of 5 in two weeks in a row.` };
  }
  return null;
}

RULES.push(
  {
    id: 'R04', label: 'Overloaded',
    run: d => d.members.flatMap(m => {
      const o = overloaded(m, d);
      return o ? [{ key: `R04:${m.id}:${o.ws}`, rule: 'R04', priority: 'now' as const, title: `Talk about workload with ${name(m)}`,
        why: `${o.why} Suggest rest, take something off their plate or rebalance.`, memberIds: [m.id],
        actions: [{ label: 'Start 1:1', href: `#/one-on-one/start/${m.id}` }, { label: 'Allocation', href: `#/allocation/member/${m.id}` }], playbook: 'overloaded' }] : [];
    }),
  },
  {
    id: 'R12', label: 'Roll-off coming',
    run: d => d.alloc ? d.members.flatMap(m => {
      const r = rollOff(m, d.today, d.alloc!);
      if (!r) return [];
      return [{ key: `R12:${m.id}:${r.allocation.end}`, rule: 'R12', priority: daysBetween(d.today, r.allocation.end) <= 14 ? 'now' as const : 'week' as const,
        title: `Plan the next project for ${name(m)}`,
        why: `${r.project?.name ?? 'Their project'} ends ${formatDate(r.allocation.end, { year: false })} and nothing is confirmed after.`, memberIds: [m.id],
        actions: [{ label: 'Plan it', href: `#/allocation/member/${m.id}` }], playbook: 'manager-visibility' }];
    }) : [],
  },
  {
    id: 'R18', label: 'Smartsheet import is old',
    run: d => {
      const last = (d.batches ?? []).filter(b => !b.undoneAt).map(b => b.at.slice(0, 10)).sort().at(-1);
      if (!last || daysBetween(last, d.today) <= 7) return [];
      return [{ key: `R18:${last}`, rule: 'R18', priority: 'week', title: 'Import the latest Smartsheet allocation',
        why: `Last import ${daysBetween(last, d.today)} days ago.`, memberIds: [], actions: [{ label: 'Import', href: '#/allocation/import' }] }];
    },
  },
  {
    id: 'R20', label: 'Hidden work',
    run: d => d.alloc ? d.members.flatMap(m => {
      const [a, b] = lastWeeks(d, 3).slice(0, 2).map(ws => weekLoad(m, ws, d.alloc!));
      if (!((a.gap ?? 0) >= GAP_HOURS && (b.gap ?? 0) >= GAP_HOURS)) return [];
      return [{ key: `R20:${m.id}:${b.ws}`, rule: 'R20', priority: 'week' as const, title: `Get ${name(m)}'s extra effort allocated or recognised`,
        why: `Worked ${a.gap} h and ${b.gap} h more than allocated in the last two weeks.`, memberIds: [m.id],
        actions: [{ label: 'Allocation', href: `#/allocation/member/${m.id}` }] }];
    }) : [],
  },
  {
    id: 'R21', label: 'Rebalance',
    run: d => {
      if (!d.alloc) return [];
      const ws = weekStartOf(d.today, d.settings.weekStart);
      const over = d.members.filter(m => overloaded(m, d));
      const free = d.members.filter(m => !over.includes(m) && weekAlloc(m, ws, d.alloc!).confirmed < 50);
      if (!over.length || !free.length) return [];
      return over.map(m => ({ key: `R21:${m.id}:${ws}`, rule: 'R21', priority: 'week' as const, title: `Could someone help ${name(m)}?`,
        why: `${free.map(name).join(', ')} ${free.length === 1 ? 'is' : 'are'} under 50% allocated this week. Pairing or a handover helps both (raise it with the PM).`,
        memberIds: [m.id, ...free.map(f => f.id)], actions: [{ label: 'Allocation', href: '#/allocation' }], playbook: 'delegating' }));
    },
  },
  {
    id: 'R23', label: 'Allocated but idle',
    run: d => d.alloc ? d.members.flatMap(m => {
      const w = lastWeeks(d, 2).map(ws => weekLoad(m, ws, d.alloc!)).filter(x => x.gap !== undefined).at(-1);
      if (!w || w.allocatedHours <= 0 || (w.gap ?? 0) > -GAP_HOURS) return [];
      return [{ key: `R23:${m.id}:${w.ws}`, rule: 'R23', priority: 'week' as const, title: `Check ${name(m)} has enough tasks`,
        why: `Worked ${w.actualHours} h of ${w.allocatedHours} h allocated in the week of ${formatDate(w.ws, { year: false })}.`, memberIds: [m.id],
        actions: [{ label: 'Start 1:1', href: `#/one-on-one/start/${m.id}` }] }];
    }) : [],
  },
);

// ---------------- M4: leave, coverage, timesheets
export function coverageCtx(d: TeamData): CoverageCtx | null {
  return d.alloc ? { ...d.alloc, leaves: d.alloc.leaves ?? [], dutyDays: d.dutyDays ?? [] } : null;
}
const range = (a: string, b: string) => a === b ? formatDate(a, { weekday: true, year: false }) : `${formatDate(a, { year: false })} – ${formatDate(b, { year: false })}`;
function whoOut(day: CoverageDay): string {
  const names = day.away.map(a => `${name(a.member)}${a.half ? ' (½)' : ''}`);
  return names.length ? ` (${names.join(', ')} out)` : '';
}

RULES.push(
  {
    id: 'R05', label: 'No break for a long time',
    run: d => {
      const leaves = d.alloc?.leaves ?? [];
      // only once leave is tracked in the app: before that "no leave" means "not entered yet"
      const tracking = leaves.map(l => l.createdAt.slice(0, 10)).sort()[0];
      if (!tracking) return [];
      return d.members.flatMap(m => {
        const mine = leaves.filter(l => l.memberId === m.id && l.status !== 'cancelled' && REST_KINDS.has(l.kind));
        if (mine.some(l => l.end >= d.today && l.start <= addDays(d.today, 60))) return []; // a break is coming
        const last = mine.filter(l => l.start <= d.today).map(l => l.end).sort().at(-1);
        // a recorded break is a fact; without one, count from when the app could have known
        const since = last ?? [tracking, m.createdAt.slice(0, 10), m.joinedTeamOn].filter(Boolean).sort().at(-1)!;
        const days = daysBetween(since, d.today);
        if (days <= NO_LEAVE_DAYS) return [];
        return [{ key: `R05:${m.id}:${last ?? 'none'}`, rule: 'R05', priority: 'week' as const, title: `Encourage ${name(m)} to plan a break`,
          why: last ? `No leave in ${days} days (last day off ${formatDate(last, { year: false })}).` : `No leave recorded in ${days} days.`, memberIds: [m.id],
          actions: [{ label: 'Add leave', href: `#/leave/new/${m.id}` }], playbook: 'overloaded' }];
      });
    },
  },
  {
    id: 'R06', label: 'Coverage plan',
    run: d => {
      const ctx = coverageCtx(d);
      if (!ctx || !d.members.length) return [];
      const to = addDays(d.today, COVERAGE_HORIZON_DAYS);
      const out: Nudge[] = [];
      const periods = planPeriods(d.today, to, d.members, ctx);
      const inPeriod = (x: string) => periods.some(p => x >= p.start && x <= p.end);
      for (const p of periods) {
        const plan = periodPlan(p, d.members, ctx);
        if (!plan.workDays.length || !plan.noDuty.length) continue;
        const low = plan.lowest!;
        out.push({ key: `R06:${p.kind}:${p.start}`, rule: 'R06', priority: daysBetween(d.today, p.start) <= 7 ? 'now' : 'week',
          title: `Agree a coverage plan for ${range(p.start, p.end)}`,
          why: `${p.kind === 'bridge' ? 'Bridge day' : p.name}: lowest expected coverage ${low.pct}% on ${formatDate(low.date, { weekday: true, year: false })}${whoOut(low)}. ${plan.noDuty.length === plan.workDays.length ? 'Nobody on duty yet.' : `${plan.noDuty.length} of ${plan.workDays.length} days without someone on duty.`}`,
          memberIds: [], actions: [{ label: 'Plan coverage', href: `#/leave/plan/${p.start}` }] });
      }
      const days = coverageRange(d.today, to, d.members, ctx).filter(x => !inPeriod(x.date));
      for (const st of redStretches(days)) {
        const first = st[0], last = st[st.length - 1];
        const worst = st.slice().sort((a, b) => a.pct - b.pct)[0];
        const gap = st.find(x => x.projectGaps.length);
        out.push({ key: `R06:red:${first.date}`, rule: 'R06', priority: daysBetween(d.today, first.date) <= 7 ? 'now' : 'week',
          title: `Agree a coverage plan for ${range(first.date, last.date)}`,
          why: gap ? `Nobody available for ${gap.projectGaps.map(p => p.name).join(', ')} on ${formatDate(gap.date, { weekday: true, year: false })}${whoOut(gap)}.`
            : `Only ${worst.pct}% of the team at work on ${formatDate(worst.date, { weekday: true, year: false })}${whoOut(worst)}; the rule is ${coverageMin(d.settings)}%.`,
          memberIds: [...new Set(worst.away.map(a => a.member.id))], actions: [{ label: 'Plan coverage', href: `#/leave/plan/${first.date}` }] });
      }
      return out;
    },
  },
  {
    id: 'R07', label: 'Timesheets due',
    run: d => {
      if (!d.alloc || !d.members.length) return [];
      const ctx = { ...d.alloc, leaves: d.alloc.leaves ?? [] };
      const checks = d.timesheetChecks ?? [];
      const out: Nudge[] = [];
      const [today] = dueDates(d.today, d.today, ctx);
      if (today && d.hour >= timesheetHour(d.settings)) {
        const s = dueSummary(today, d.members, checks, ctx);
        if (s.done < s.expected.length) out.push({ key: `R07:${today.date}`, rule: 'R07', priority: 'now',
          title: `Timesheets due today: ${s.done} of ${s.expected.length} confirmed`,
          why: `${dueLabel(today)} timesheet. Tick who has submitted and remind the rest.`, memberIds: [],
          actions: [{ label: 'Check', href: `#/timesheets/${today.date}` }] });
      }
      // the last due date before today, still not fully checked (within a week)
      const prev = lastDue(d.today, ctx);
      if (prev && daysBetween(prev.date, d.today) <= 7) {
        const s = dueSummary(prev, d.members, checks, ctx);
        if (s.unchecked > 0) out.push({ key: `R07:${prev.date}:after`, rule: 'R07', priority: 'week',
          title: `Finish the timesheet check of ${formatDate(prev.date, { weekday: true, year: false })}`,
          why: `${s.unchecked} of ${s.expected.length} not ticked yet.`, memberIds: [], actions: [{ label: 'Check', href: `#/timesheets/${prev.date}` }] });
      }
      return out;
    },
  },
);

// ---------------- M5: goals and learning
/** R19 waits this long after a member is added before asking for a goal. */
export const GOAL_GRACE_DAYS = 14;

RULES.push(
  {
    id: 'R08', label: 'Goal off track',
    run: d => {
      if (!d.growth) return [];
      const ws = weekStartOf(d.today, d.settings.weekStart);
      return d.members.flatMap(m => activeGoals(d.growth!.goals, m.id).flatMap(g => {
        const v = goalView(g, d.growth!, d.today);
        if (v.health !== 'off-track') return [];
        const past = d.today > g.due;
        return [{ key: `R08:${g.id}:${past ? g.due : ws}`, rule: 'R08', priority: past ? 'now' as const : 'week' as const,
          title: `${name(m)}'s goal is off track: ${g.title}`,
          why: past ? `Due ${formatDate(g.due, { year: false })} at ${v.progress}%. Close it as achieved or missed, or agree a new date.`
            : `${v.progress}% done, ${v.expected}% of the time gone. Talk about it in the next 1:1; adjust the plan or the target.`,
          memberIds: [m.id], actions: [{ label: 'Open goal', href: `#/goals/${g.id}` }, { label: 'Start 1:1', href: `#/one-on-one/start/${m.id}` }] }];
      }));
    },
  },
  {
    id: 'R09', label: 'Learning stalled',
    run: d => d.growth ? d.members.flatMap(m => {
      const s = stalled(m.id, d.growth!.items, d.growth!.logs, d.today);
      if (!s) return [];
      return [{ key: `R09:${m.id}:${s.since ?? 'none'}`, rule: 'R09', priority: 'week' as const, title: `${name(m)}'s learning has stalled`,
        why: `${s.since ? `No learning hours logged since ${formatDate(s.since, { year: false })}` : 'No learning hours logged yet'} with an item in progress. Ask what blocks it; protect learning time.`,
        memberIds: [m.id], actions: [{ label: 'Learning', href: `#/learning/member/${m.id}` }, { label: 'Start 1:1', href: `#/one-on-one/start/${m.id}` }] }];
    }) : [],
  },
  {
    id: 'R19', label: 'No active goal',
    run: d => d.growth ? d.members.flatMap(m => {
      if (m.isMe || daysBetween((m.joinedTeamOn && m.joinedTeamOn > m.createdAt.slice(0, 10) ? m.joinedTeamOn : m.createdAt.slice(0, 10)), d.today) < GOAL_GRACE_DAYS) return [];
      const mine = goalsOf(d.growth!.goals, m.id);
      if (mine.some(g => g.status === 'active')) return [];
      const draft = mine.find(g => g.status === 'draft');
      return [{ key: `R19:${m.id}:${d.today.slice(0, 7)}`, rule: 'R19', priority: 'week' as const, title: `Agree a goal with ${name(m)}`,
        why: draft ? `"${draft.title}" is still a draft: add a key result and activate it.` : 'No active goal. One measurable goal for the next 3 months gives every 1:1 a thread.',
        memberIds: [m.id], actions: [draft ? { label: 'Open draft', href: `#/goals/${draft.id}` } : { label: 'Create goal', href: `#/goals/new/${m.id}` }] }];
    }) : [],
  },
  {
    id: 'R03', label: 'Raise bench staffing with your manager',
    run: d => {
      if (!d.alloc || !d.growth) return [];
      const from = dataFrom(d.alloc, (d.batches ?? []).filter(b => !b.undoneAt).map(b => b.window.from));
      const mgr = managerIds(d.stakeholders);
      return d.members.filter(m => !m.isMe).flatMap(m => {
        const b = benchWeeks(m, d.today, d.alloc!, from);
        if (!b || b.weeks < BENCH_RAISE_WEEKS) return [];
        const raised = lastRaised(m.id, d.points, mgr);
        if (raised && daysBetween(raised, d.today) <= RAISED_DAYS) return [];
        const r = readiness(m, d.today, { growth: d.growth!, points: d.points, managers: mgr });
        return [{ key: `R03:${m.id}:${raised ?? 'never'}`, rule: 'R03', priority: b.weeks >= 8 ? 'now' as const : 'week' as const,
          title: `Raise ${name(m)}'s staffing with your manager`,
          why: `On bench ${b.weeks} weeks; ${raised ? `last raised ${daysBetween(raised, d.today)} days ago` : 'not raised yet'}. Readiness ${r.score}/100.`,
          memberIds: [m.id], actions: [{ label: 'Ask my manager', href: `#/pipeline/ask/${m.id}` }, { label: 'Bench board', href: '#/pipeline/bench' }], playbook: 'manager-visibility' }];
      });
    },
  },
  {
    id: 'R11', label: 'Opportunity without a candidate',
    run: d => d.pipeline ? needCandidates(d.pipeline.opportunities, d.today).map(o => {
      const days = daysBetween(d.today, o.expectedStart!);
      return { key: `R11:${o.id}:${o.expectedStart}`, rule: 'R11', priority: days <= 14 ? 'now' as const : 'week' as const,
        title: `Propose candidates for ${o.name}`,
        why: `${days < 0 ? `Was expected to start ${-days} days ago` : days === 0 ? 'Starts today' : `Starts in ${days} days`} (${formatDate(o.expectedStart!, { year: false })}) and nobody is proposed yet.`,
        memberIds: [], actions: [{ label: 'Find candidates', href: `#/pipeline/${o.id}` }] };
    }) : [],
  },
  {
    id: 'R13', label: 'Skill in demand, few people ready',
    run: d => {
      if (!d.pipeline || !d.growth) return [];
      return demandSupply(d.pipeline.opportunities, d.pipeline.skills, d.members.filter(m => !m.isMe), d.growth.assessments)
        .filter(l => l.likely >= 2 && l.supply < 2).map(l => ({
          key: `R13:${l.skill.id}:${d.today.slice(0, 7)}`, rule: 'R13', priority: 'week' as const, title: `Plan learning for ${l.skill.name}`,
          why: `Needed by ${l.likely} likely opportunities (${l.opportunities.filter(isLikelyOpp).map(o => o.name).join(', ')}); ${l.supply === 0 ? 'nobody' : 'only 1 person'} at Independent or above.`,
          memberIds: [], actions: [{ label: 'Demand vs supply', href: '#/pipeline/demand' }, { label: 'Skills', href: '#/skills' }] }));
    },
  },
  {
    id: 'R14', label: 'No team event in 30 days',
    run: d => {
      if (!d.events || d.members.filter(m => !m.isMe).length < 2) return [];
      const last = lastEvent(d.events, d.today);
      const since = last ? daysBetween(last.date, d.today) : daysBetween(d.settings.createdAt.slice(0, 10), d.today);
      if (since < EVENT_GAP_DAYS) return [];
      const soon = nextEvent(d.events, d.today);
      if (soon && daysBetween(d.today, soon.date) <= 14) return [];
      return [{ key: `R14:${weekStartOf(d.today, d.settings.weekStart)}`, rule: 'R14', priority: 'week', title: 'Plan a small team activity',
        why: last ? `Last team event ${since} days ago (${last.title}).` : 'No team event logged yet.', memberIds: [],
        actions: [{ label: 'Plan an event', href: '#/events/new' }] } satisfies Nudge];
    },
  },
  {
    id: 'R15', label: 'Personal date coming up',
    run: d => upcomingDates(d.members.filter(m => !m.isMe), d.today).map(x => {
      const m = d.members.find(y => y.id === x.memberId)!;
      const days = daysBetween(d.today, x.on);
      const when = days === 0 ? 'today' : days === 1 ? 'tomorrow' : `on ${formatDate(x.on, { weekday: true, year: false })}`;
      const style = m.personal.recognition === 'public' ? 'They like recognition in public.' : m.personal.recognition === 'private' ? 'They prefer it in private.' : m.personal.recognition === 'written' ? 'They like it in writing.' : '';
      return { key: `R15:${m.id}:${x.kind}:${x.on}`, rule: 'R15', priority: days <= 1 ? 'now' : 'week',
        title: x.kind === 'birthday' ? `${name(m)}'s birthday ${when}` : `${name(m)}'s work anniversary ${when}: ${x.years} year${x.years === 1 ? '' : 's'}`,
        why: `Prepare a wish${x.kind === 'anniversary' ? ' or a word of recognition' : ''}. ${style}`.trim(), memberIds: [m.id],
        actions: [{ label: 'Profile', href: `#/member/${m.id}` }] } as Nudge;
    }),
  },
  {
    id: 'R26', label: 'Reminder',
    run: d => (d.reminders ?? []).filter(r => !r.doneOn && r.on <= d.today).map(r => ({
      key: `R26:${r.id}`, rule: 'R26', priority: 'now', title: r.title,
      why: r.why || `Reminder for ${r.on === d.today ? 'today' : r.on}.`, memberIds: r.memberIds,
      actions: [{ label: 'Done', href: `#/plan/reminder/${r.id}/done` }],
    }) as Nudge),
  },
  {
    id: 'R17', label: 'Report due',
    run: d => {
      if (!d.reports) return [];
      const out: Nudge[] = [];
      const wd = weekday(d.today);
      const ws = weekStartOf(d.today, d.settings.weekStart);
      // weekly: from Friday 16:00 until the week ends
      if ((wd === 5 && d.hour >= 16) || wd === 6 || wd === 0) {
        if (!hasReport(d.reports, 'weekly', ws)) out.push({ key: `R17:w:${ws}`, rule: 'R17', priority: 'now', title: 'Generate and send the weekly report',
          why: 'Due Friday 16:00. It takes about 3 minutes: the numbers are filled in, you add the story.', memberIds: [], actions: [{ label: 'Weekly report', href: '#/reports/new/weekly' }] });
      }
      // monthly: from the last working day 16:00, and in the first days of the next month for the month before
      const due = monthDue(d.today, d);
      const thisMonth = monthStart(d.today), lastMonth = addMonths(thisMonth, -1);
      const target = (d.today > due || (d.today === due && d.hour >= 16)) ? thisMonth : daysBetween(thisMonth, d.today) < 5 ? lastMonth : undefined;
      if (target && !hasReport(d.reports, 'monthly', target)) out.push({ key: `R17:m:${target}`, rule: 'R17', priority: 'now', title: 'Generate and send the monthly report',
        why: `${target === thisMonth ? 'Due today' : 'Last month\'s report is not done yet'}: numbers with the change vs last month are filled in.`, memberIds: [],
        actions: [{ label: 'Monthly report', href: `#/reports/new/monthly/${target}` }] });
      return out;
    },
  },
);

const ORDER: Record<NudgePriority, number> = { now: 0, week: 1, fyi: 2 };

/** All nudges that are not snoozed or dismissed, most urgent first. */
export function activeNudges(d: TeamData): Nudge[] {
  const states = new Map(d.nudgeStates.map(s => [s.key, s]));
  return RULES.flatMap(r => r.run(d))
    .filter(n => {
      const s = states.get(n.key);
      return !s || (!s.dismissedOn && !(s.snoozedUntil && s.snoozedUntil > d.today));
    })
    .sort((a, b) => ORDER[a.priority] - ORDER[b.priority]);
}

export const nudgeStateId = (key: string) => `nudge-${key.replace(/[^A-Za-z0-9:_-]/g, '_')}`.slice(0, 64);
export const snoozeDate = (today: ISODate, days: number) => addDays(today, days);
