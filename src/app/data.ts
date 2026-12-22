// Selectors for the M1 records and the TeamData snapshot the rules and Lead Coach work on.
import { todayISO } from '../core/dates';
import type { AllocCtx } from '../core/calc/alloc';
import type { GrowthCtx } from '../core/calc/goals';
import type { CoverageCtx } from '../core/calc/leave';
import { managerIds, type TeamData } from '../core/calc/people';
import type { StaffingCtx } from '../core/calc/pipeline';
import type { Member, Note, OneOnOne, OpenPoint, Win } from '../core/model/types';
import { app, calendars, lastExportAt, me, members, settings, stakeholders } from './state';
import { syncView } from './sync';

export const allWins = (): Win[] => app.repo.list('win').slice().sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
export const allPoints = (): OpenPoint[] => app.repo.list('openPoint');
export const allNotes = (): Note[] => app.repo.list('note').slice().sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
export const allOneOnOnes = (): OneOnOne[] => app.repo.list('oneOnOne');

/** Any member by id, archived or Me included (for names in history). */
export const memberById = (id: string): Member | undefined => app.repo.find('member', id);
export const shortName = (id: string) => { const m = memberById(id); return m ? m.shortName || m.name : 'someone'; };

/** Projects, allocations and workload, for the allocation calculations. */
/** Allocations of the real plan (not those that only exist in a what-if scenario). */
export const realAllocations = () => app.repo.list('allocation').filter(a => !a.scenarioId);

export function allocCtx(): AllocCtx {
  return {
    settings: settings(), calendars: calendars(), projects: app.repo.list('project'),
    allocations: realAllocations(), workloads: app.repo.list('workload'), leaves: app.repo.list('leave'),
  };
}
/** The allocation context plus leave and the coverage roster, for coverage and timesheets. */
export function coverageCtx(): CoverageCtx {
  return { ...allocCtx(), leaves: app.repo.list('leave'), dutyDays: app.repo.list('dutyDay') };
}
/** The people coverage and timesheets count: the team (and Me when "count me" is on). */
export function coverageTeam(): Member[] {
  const s = settings(), m = me();
  return s.countMeInMetrics && m ? [...members(), m] : members();
}
export const importBatches = () => app.repo.list('importBatch').slice().sort((a, b) => b.at.localeCompare(a.at));
export const wfhChanges = () => app.repo.list('wfh');
export const projectName = (id: string) => app.repo.find('project', id)?.name ?? 'Unknown project';

/** Goals, skills and learning, for the M5 calculations. */
export function growthCtx(): GrowthCtx {
  return {
    goals: app.repo.list('goal'), assessments: app.repo.list('skillAssessment'),
    items: app.repo.list('learningItem'), logs: app.repo.list('learningLog'), wins: app.repo.list('win'),
  };
}
/** Staffing context for readiness (growth, manager points). */
export function staffingCtx(): StaffingCtx {
  return { growth: growthCtx(), points: allPoints(), managers: managerIds(stakeholders()) };
}
export const allOpportunities = () => app.repo.list('opportunity');
export const allSkills = () => app.repo.list('skill').slice().sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));

let memo: { key: string; td: TeamData } | undefined;
/** Everything the calculations need, gathered once per change (performance pass): the same object is reused while
 *  no record, export date, sync state or hour has changed, so a screen with many cards does the work once. */
export function teamData(now?: Date): TeamData {
  const at = now ?? new Date();
  // reading the signals here also subscribes the calling component to them
  const key = `${app.repo.rev.value}|${todayISO(at)}|${at.getHours()}|${lastExportAt.value}|${syncView.value.phase}`;
  if (!now && memo?.key === key) return memo.td;
  const td = buildTeamData(at);
  if (!now) memo = { key, td };
  return td;
}

function buildTeamData(now: Date): TeamData {
  const s = settings();
  const meMember = me();
  const team = members();
  return {
    today: todayISO(now),
    hour: now.getHours(),
    settings: s,
    members: s.countMeInMetrics && meMember ? [...team, meMember] : team,
    me: meMember,
    stakeholders: stakeholders(),
    oneOnOnes: allOneOnOnes(),
    wins: allWins(),
    points: allPoints(),
    notes: allNotes(),
    reflections: app.repo.list('leadReflection'),
    nudgeStates: app.repo.list('nudgeState'),
    lastExportAt: lastExportAt.value,
    syncOn: !['off', 'unavailable'].includes(syncView.value.phase),
    alloc: allocCtx(),
    batches: importBatches(),
    dutyDays: app.repo.list('dutyDay'),
    timesheetChecks: app.repo.list('timesheetCheck'),
    growth: growthCtx(),
    pipeline: { opportunities: app.repo.list('opportunity'), skills: app.repo.list('skill') },
    reports: app.repo.list('report'),
    objectives: app.repo.list('objective'),
    reminders: app.repo.list('reminder'),
    events: app.repo.list('teamEvent'),
    pairs: app.repo.list('buddyPair'),
    assessments: app.repo.list('leadAssessment'),
  };
}
