// Nudges (PRD §6.15): pure rules (data, today) → suggestions. Each nudge has a stable key that includes its
// "cycle" (e.g. the due date), so a snooze or dismiss holds for this occurrence and the next one fires again.
import { addDays, daysBetween, formatDate, weekday, type ISODate } from '../dates';
import type { Member } from '../model/types';
import {
  MANAGER_FOLLOW_UP_DAYS, NO_WIN_DAYS, ONE_ON_ONE_GRACE, daysWithoutUpdate, isManagerPoint, isOpen, isPromise, lastWinDate,
  managerIds, oneOnOneTiming, weekStartOf, winsBetween, type TeamData,
} from './people';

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
      if (!t.last) {
        // a member added in the last few days is not "overdue" yet
        if (daysBetween(m.createdAt.slice(0, 10), d.today) < ONE_ON_ONE_GRACE) return [];
        return [{ key: `R01:${m.id}:first`, rule: 'R01', priority: 'week', title: `First 1:1 with ${name(m)}`,
          why: 'No 1:1 recorded yet. Start with career goals and how they like to work.', memberIds: [m.id],
          actions: [{ label: 'Start 1:1', href: `#/one-on-one/start/${m.id}` }], playbook: 'great-1on1' } satisfies Nudge];
      }
      if (t.overdueBy <= ONE_ON_ONE_GRACE) return [];
      return [{ key: `R01:${m.id}:${t.dueOn}`, rule: 'R01', priority: t.overdueBy > 14 ? 'now' : 'week',
        title: `1:1 overdue: ${name(m)}`, why: `Last 1:1 ${t.daysSince} days ago (every ${m.oneOnOneCadenceDays} days).`, memberIds: [m.id],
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
