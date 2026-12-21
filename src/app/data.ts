// Selectors for the M1 records and the TeamData snapshot the rules and Lead Coach work on.
import { todayISO } from '../core/dates';
import type { TeamData } from '../core/calc/people';
import type { Member, Note, OneOnOne, OpenPoint, Win } from '../core/model/types';
import { app, lastExportAt, me, members, settings, stakeholders } from './state';
import { syncView } from './sync';

export const allWins = (): Win[] => app.repo.list('win').slice().sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
export const allPoints = (): OpenPoint[] => app.repo.list('openPoint');
export const allNotes = (): Note[] => app.repo.list('note').slice().sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
export const allOneOnOnes = (): OneOnOne[] => app.repo.list('oneOnOne');

/** Any member by id, archived or Me included (for names in history). */
export const memberById = (id: string): Member | undefined => app.repo.find('member', id);
export const shortName = (id: string) => { const m = memberById(id); return m ? m.shortName || m.name : 'someone'; };

export function teamData(now = new Date()): TeamData {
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
  };
}
