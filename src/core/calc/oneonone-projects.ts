// The projects to talk about in a 1:1: what the person is allocated to now or in the next two weeks (real plan
// only), with their share and dates, and what was said about each in their last finished 1:1s.
import { addDays, type ISODate } from '../dates';
import type { Allocation, OneOnOne, ProjectCheck } from '../model/types';

export interface OneOnOneProject {
  projectId: string;
  start: ISODate;
  end: ISODate;
  /** The allocations on it that cover today (or the first one coming) */
  current: Allocation[];
  startsLater: boolean;
  /** The most recent earlier check of this project, from a finished 1:1 */
  last?: { check: ProjectCheck; date: ISODate; oneOnOneId: string };
}

export function oneOnOneProjects(memberId: string, date: ISODate, allocations: Allocation[], past: OneOnOne[], currentId?: string): OneOnOneProject[] {
  const soon = addDays(date, 14);
  const by = new Map<string, Allocation[]>();
  for (const a of allocations) {
    if (a.memberId !== memberId || a.scenarioId || a.end < date || a.start > soon) continue;
    const l = by.get(a.projectId); if (l) l.push(a); else by.set(a.projectId, [a]);
  }
  const done = past.filter(o => o.withMemberId === memberId && o.status === 'done' && o.id !== currentId && o.date <= date)
    .sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt));
  const out: OneOnOneProject[] = [];
  for (const [projectId, list] of by) {
    const now = list.filter(a => a.start <= date);
    const startsLater = now.length === 0;
    const current = startsLater ? [list.reduce((x, y) => (y.start < x.start ? y : x))] : now;
    const prev = done.find(o => o.projects?.some(p => p.projectId === projectId));
    const check = prev?.projects?.find(p => p.projectId === projectId);
    out.push({
      projectId, current, startsLater,
      start: list.reduce((s, a) => (a.start < s ? a.start : s), list[0].start),
      end: list.reduce((e, a) => (a.end > e ? a.end : e), list[0].end),
      last: prev && check ? { check, date: prev.date, oneOnOneId: prev.id } : undefined,
    });
  }
  // what they work on now first, then what starts soon; each by start date
  return out.sort((a, b) => Number(a.startsLater) - Number(b.startsLater) || a.start.localeCompare(b.start));
}

/** Set one project's health or note in a 1:1's list (empty entries drop out). */
export function setProjectCheck(list: ProjectCheck[] | undefined, projectId: string, patch: Partial<ProjectCheck>): ProjectCheck[] {
  const cur = list ?? [];
  const prev = cur.find(p => p.projectId === projectId) ?? { projectId };
  const next = { ...prev, ...patch };
  const rest = cur.filter(p => p.projectId !== projectId);
  return next.health || next.note?.trim() ? [...rest, next] : rest;
}
