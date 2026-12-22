// Lead Coach calculations (PRD §6.17): the weekly habits scorecard, the manager 1:1 prep pack, and the
// text the app writes for you (1:1 follow-up, thanks message, agenda).
import { addDays, daysBetween, formatDate, type ISODate } from '../dates';
import { OPPORTUNITY_STATUS_LABELS, type Member, type OneOnOne, type OpenPoint, type Stakeholder, type Win } from '../model/types';
import { BENCH_PCT, weekAlloc } from './alloc';
import { bestFit, isOpenOpp, readiness } from './pipeline';
import {
  MANAGER_FOLLOW_UP_DAYS, ONE_ON_ONE_GRACE, daysWithoutUpdate, isManagerPoint, isOpen, isPromise, managerIds, oneOnOneTiming,
  sortPoints, weekStartOf, type TeamData,
} from './people';

export interface Habit { id: string; label: string; auto: boolean; done: boolean; detail?: string }

export const HABITS: { id: string; label: string; auto: boolean }[] = [
  { id: 'oneOnOnes', label: 'Held all due 1:1s', auto: true },
  { id: 'recognised', label: 'Recognised every member in the last 2 weeks', auto: true },
  { id: 'managerPoints', label: 'Followed up manager points older than 10 days', auto: true },
  { id: 'staffing', label: "Raised bench members' staffing with my manager", auto: false },
  { id: 'report', label: 'Sent the weekly report', auto: false },
  { id: 'workload', label: 'Checked workload signals and acted', auto: false },
  { id: 'promises', label: 'Kept my promises due this week', auto: true },
  { id: 'learning', label: '1 hour of my own learning', auto: false },
  { id: 'reflection', label: 'Weekly reflection done', auto: true },
];

/** The scorecard for the week starting `ws` (as of today, or the week's end for past weeks). */
export function habitsForWeek(d: TeamData, ws: ISODate): { habits: Habit[]; score: number } {
  const we = addDays(ws, 6);
  const asOf = d.today < we ? d.today : we;
  const refl = d.reflections.find(r => r.weekStart === ws);
  const mgr = managerIds(d.stakeholders);
  const name = (m: Member) => m.shortName || m.name;

  const overdue = d.members.filter(m => {
    const t = oneOnOneTiming(m, d.oneOnOnes.filter(o => o.date <= asOf), asOf);
    // like rule R01: someone added in the last few days is not due yet
    if (!t.last) return daysBetween(m.createdAt.slice(0, 10), asOf) >= ONE_ON_ONE_GRACE;
    return t.overdueBy > ONE_ON_ONE_GRACE;
  });
  const from = addDays(asOf, -13);
  const unrecognised = d.members.filter(m => !d.wins.some(w => w.memberIds.includes(m.id) && w.date >= from && w.date <= asOf));
  const staleMgr = d.points.filter(p => isOpen(p) && isManagerPoint(p, mgr) && daysWithoutUpdate(p, asOf) > MANAGER_FOLLOW_UP_DAYS);
  const brokenPromises = d.points.filter(p => isOpen(p) && isPromise(p) && p.due && p.due >= ws && p.due < asOf);

  const auto: Record<string, { done: boolean; detail?: string }> = {
    oneOnOnes: { done: d.members.length > 0 && !overdue.length, detail: overdue.length ? `Due: ${overdue.map(name).join(', ')}` : undefined },
    recognised: { done: d.members.length > 0 && !unrecognised.length, detail: unrecognised.length ? `Not yet: ${unrecognised.map(name).join(', ')}` : undefined },
    managerPoints: { done: !staleMgr.length, detail: staleMgr.length ? `${staleMgr.length} waiting for a follow-up` : undefined },
    promises: { done: !brokenPromises.length, detail: brokenPromises.length ? `${brokenPromises.length} past due` : undefined },
    reflection: { done: !!refl?.done },
  };
  const habits = HABITS.map(h => h.auto
    ? { ...h, ...auto[h.id] }
    : { ...h, done: !!refl?.habits[h.id] });
  return { habits, score: Math.round((habits.filter(h => h.done).length / habits.length) * 100) };
}

// ---------------- text the app writes
const listOwner = (p: OpenPoint, member: Member, stakeholders: Stakeholder[]) =>
  p.owner.kind === 'me' ? 'me' : p.owner.kind === 'member' ? (p.owner.id === member.id ? 'you' : 'team') : stakeholders.find(s => s.id === (p.owner as { id: string }).id)?.name ?? 'someone';

/** A short, friendly recap for the member after a 1:1 (ONE-09). */
export function followUpMessage(o: { member: Member; points: OpenPoint[]; wins: Win[]; nextDate?: ISODate; stakeholders: Stakeholder[] }): string {
  const lines = [`Hi ${o.member.shortName || o.member.name}, thanks for our 1:1 today.`];
  if (o.points.length) {
    lines.push('', 'What we agreed:');
    for (const p of o.points) lines.push(`• ${p.title} (${listOwner(p, o.member, o.stakeholders)}${p.due ? `, by ${formatDate(p.due, { weekday: true, year: false })}` : ''})`);
  }
  if (o.wins.length) {
    lines.push('', 'Well done on this, it really helps:');
    for (const w of o.wins) lines.push(`• ${w.title}`);
  }
  if (o.nextDate) lines.push('', `Next 1:1: ${formatDate(o.nextDate, { weekday: true, year: false })}.`);
  return lines.join('\n');
}

const lowerFirst = (s: string) => (s && s[0] === s[0].toUpperCase() && s[1] !== s[1]?.toUpperCase() ? s[0].toLowerCase() + s.slice(1) : s);

/** "Say thanks" (WIN-05): to the member, or a short shout-out for the team channel. */
export function thanksMessage(w: Win, members: Member[], kind: 'member' | 'team'): string {
  const names = members.map(m => m.shortName || m.name);
  const who = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] ?? '';
  if (kind === 'member') {
    return `Hi ${who}, I noticed ${lowerFirst(w.title)}${w.detail ? `: ${lowerFirst(w.detail)}` : ''}. That made a real difference. Thank you!`;
  }
  return `Shout-out to ${who}: ${w.title}${w.detail ? `. ${w.detail}` : ''}. Thank you! 👏`;
}

export function agendaText(title: string, points: OpenPoint[], nameOf: (p: OpenPoint) => string): string {
  return [title, ...points.slice().sort(sortPoints).map(p => `• ${p.title}${nameOf(p) ? ` (${nameOf(p)})` : ''}${p.due ? `, due ${formatDate(p.due, { year: false })}` : ''}`)].join('\n');
}

/** Manager 1:1 prep pack (LEAD-07): what to bring to your manager, as sections of text lines. */
export function managerPrep(d: TeamData): { title: string; lines: string[] }[] {
  const mgr = managerIds(d.stakeholders);
  const name = (id: string) => { const m = d.members.find(x => x.id === id); return m ? m.shortName || m.name : ''; };
  const open = d.points.filter(p => isOpen(p) && isManagerPoint(p, mgr)).sort(sortPoints);
  const from = addDays(d.today, -14);
  const wins = d.wins.filter(w => w.date >= from).sort((a, b) => (b.size === 'big' ? 2 : b.size === 'medium' ? 1 : 0) - (a.size === 'big' ? 2 : a.size === 'medium' ? 1 : 0) || b.date.localeCompare(a.date)).slice(0, 5);
  const risks: string[] = [];
  for (const m of d.members) {
    const recent = d.oneOnOnes.filter(o => o.withMemberId === m.id && o.status === 'done' && o.date >= addDays(d.today, -28));
    const heavy = recent.filter(o => (o.pulse.workload ?? 0) >= 4 || (o.pulse.stress ?? 0) >= 4);
    if (heavy.length) risks.push(`${name(m.id)}: workload or stress high in ${heavy.length} recent 1:1${heavy.length === 1 ? '' : 's'}`);
  }
  return [
    { title: 'Open points for my manager', lines: open.map(p => `${p.title}${p.memberIds.length ? ` (${p.memberIds.map(name).filter(Boolean).join(', ')})` : ''} · ${daysBetween(p.createdAt.slice(0, 10), d.today)} d open${p.due ? ` · due ${formatDate(p.due, { year: false })}` : ''}`) },
    { title: 'Staffing asks', lines: staffingAsks(d, mgr, name) },
    { title: 'Pipeline questions', lines: (d.pipeline?.opportunities ?? []).filter(isOpenOpp)
      .sort((a, b) => (a.expectedStart ?? '9999').localeCompare(b.expectedStart ?? '9999'))
      .map(o => `Any news on ${o.name}? (${OPPORTUNITY_STATUS_LABELS[o.status].toLowerCase()}${o.expectedStart ? `, start ${formatDate(o.expectedStart, { year: false })}` : ''}${o.roles.length && !o.candidateIds.length ? ', no candidate yet' : o.candidateIds.length ? `, proposing ${o.candidateIds.map(name).filter(Boolean).join(', ')}` : ''})`) },
    { title: 'Wins to mention', lines: wins.map(w => `${w.memberIds.map(name).filter(Boolean).join(', ')}: ${w.title}`) },
    { title: 'Risks', lines: risks },
    { title: 'What I need', lines: ['Decisions or support I need: …'] },
  ];
}

/** Bench members with readiness and the best matching opportunity (PIP-04 in the prep pack). */
function staffingAsks(d: TeamData, mgr: Set<string>, name: (id: string) => string): string[] {
  if (!d.alloc || !d.growth) return [];
  const ws = weekStartOf(d.today, d.settings.weekStart);
  const opps = (d.pipeline?.opportunities ?? []).filter(isOpenOpp);
  return d.members.filter(m => !m.isMe && weekAlloc(m, ws, d.alloc!).confirmed < BENCH_PCT).map(m => {
    const r = readiness(m, d.today, { growth: d.growth!, points: d.points, managers: mgr });
    const best = opps.map(o => ({ o, fit: o.candidateIds.includes(m.id) ? 101 : bestFit(m.id, o, d.growth!.assessments) })).filter(x => x.fit >= 50).sort((a, b) => b.fit - a.fit)[0];
    return `${name(m.id)}: on bench, readiness ${r.score}/100${best ? `; propose for ${best.o.name}${best.o.expectedStart ? ` from ${formatDate(best.o.expectedStart, { year: false })}` : ''}` : '; what is coming up that fits?'}`;
  });
}

export function prepText(sections: { title: string; lines: string[] }[]): string {
  return sections.map(s => [s.title, ...(s.lines.length ? s.lines.map(l => `• ${l}`) : ['• (nothing)'])].join('\n')).join('\n\n');
}

/** A one-line summary of a finished 1:1, shown in history lists. */
export function oneOnOneSummary(o: OneOnOne, created: { points: number; wins: number; notes: number }, closed: number): string {
  const parts: string[] = [];
  if (created.points) parts.push(`${created.points} point${created.points === 1 ? '' : 's'}`);
  if (created.wins) parts.push(`${created.wins} win${created.wins === 1 ? '' : 's'}`);
  if (closed) parts.push(`${closed} closed`);
  const risk = (o.projects ?? []).filter(p => p.health === 'risk').length, concern = (o.projects ?? []).filter(p => p.health === 'concern').length;
  if (risk) parts.push(`${risk} project${risk === 1 ? '' : 's'} at risk`);
  if (concern) parts.push(`${concern} with concerns`);
  const firstLine = o.notes.split('\n').map(l => l.replace(/^[-•*]\s*/, '').trim()).find(Boolean);
  if (firstLine) parts.push(firstLine.length > 80 ? firstLine.slice(0, 79) + '…' : firstLine);
  return parts.join(' · ');
}
