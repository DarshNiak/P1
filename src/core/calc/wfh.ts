// Work from home: each person's usual WFH weekdays (any number), plus changes: a day swapped for another in one
// week, a temporary stretch from home, or a usual WFH day spent in the office. Working from home is still at work:
// it does not change coverage, only who is in the office.
import { addDays, weekday, type ISODate } from '../dates';
import type { Member, WfhChange } from '../model/types';

export type WfhWhy = 'usual' | 'swap' | 'temporary' | 'office';
export interface WfhDay { home: boolean; why?: WfhWhy; change?: WfhChange }

/** Changes grouped by person, once per list. */
const index = new WeakMap<WfhChange[], Map<string, WfhChange[]>>();
function changesOf(memberId: string, all: WfhChange[]): WfhChange[] {
  let idx = index.get(all);
  if (!idx) {
    idx = new Map();
    // newest change first: it wins when two cover the same day
    for (const c of [...all].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))) { const l = idx.get(c.memberId); if (l) l.push(c); else idx.set(c.memberId, [c]); }
    index.set(all, idx);
  }
  return idx.get(memberId) ?? [];
}

export function wfhOn(m: Member, date: ISODate, changes: WfhChange[]): WfhDay {
  const c = changesOf(m.id, changes).find(x => date >= x.start && date <= x.end);
  if (c) return { home: c.mode === 'home', why: c.mode === 'office' ? 'office' : c.kind === 'swap' ? 'swap' : 'temporary', change: c };
  return (m.wfhDays ?? []).includes(weekday(date)) ? { home: true, why: 'usual' } : { home: false };
}

/** Who works from home on a day (not counting people on leave: pass them in `away`). */
export function homeOn(members: Member[], date: ISODate, changes: WfhChange[], away: Set<string> = new Set()): { member: Member; why: WfhWhy }[] {
  return members.filter(m => !away.has(m.id)).map(m => ({ member: m, d: wfhOn(m, date, changes) })).filter(x => x.d.home).map(x => ({ member: x.member, why: x.d.why! }));
}

/** The person's WFH days in the week starting `ws` (working days only). */
export function wfhWeek(m: Member, ws: ISODate, workingDays: number[], changes: WfhChange[]): { date: ISODate; d: WfhDay }[] {
  return Array.from({ length: 7 }, (_, i) => addDays(ws, i)).filter(d => workingDays.includes(weekday(d))).map(date => ({ date, d: wfhOn(m, date, changes) }));
}

/** A swap: in the office on `from` (normally a WFH day), from home on `to` instead. Two records with one swapId. */
export function swapChanges(memberId: string, from: ISODate, to: ISODate, swapId: string, note?: string) {
  return [
    { memberId, start: from, end: from, mode: 'office' as const, kind: 'swap' as const, swapId, note },
    { memberId, start: to, end: to, mode: 'home' as const, kind: 'swap' as const, swapId, note },
  ];
}

/** Changes from today on, newest start first, for the lists. */
export const upcomingChanges = (changes: WfhChange[], today: ISODate, memberId?: string) =>
  changes.filter(c => c.end >= today && (!memberId || c.memberId === memberId)).sort((a, b) => a.start.localeCompare(b.start));
