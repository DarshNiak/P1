// Readable export (PRD M9): the team's data as plain tables for Excel or CSV, with names instead of ids.
// The backup (JSON) stays the way to move or restore data; this is for reading, sorting and sharing.
import { addDays, type ISODate } from '../dates';
import { weekAlloc } from '../calc/alloc';
import { weekStartOf, type TeamData } from '../calc/people';
import { AUDIENCE_LABELS, POINT_STATUS_LABELS, SKILL_LEVEL_LABELS, type Member } from '../model/types';

/** A clickable link: Excel shows `text` and opens `url`; CSV gets the address. */
export interface LinkCell { text: string; url: string }
export type Cell = string | number | LinkCell | undefined;
/** `wrap`: long text wraps inside its cell (notes). */
export interface Sheet { name: string; rows: Cell[][]; wrap?: boolean }
export const isLinkCell = (c: Cell): c is LinkCell => typeof c === 'object' && c !== null && 'url' in c;

export function readableSheets(td: TeamData, all: { leaves?: boolean } = {}): Sheet[] {
  const people = [...(td.me ? [td.me] : []), ...td.members];
  const nameOf = (id?: string) => people.find(m => m.id === id)?.name ?? (id ? 'someone' : '');
  const stake = (id: string) => td.stakeholders.find(s => s.id === id)?.name ?? '';
  const g = td.growth;
  const skills = td.pipeline?.skills ?? [];
  const skillName = (id: string) => skills.find(s => s.id === id)?.name ?? '';
  const sheets: Sheet[] = [];

  sheets.push({ name: 'Team', rows: [['Name', 'Short name', 'Role', 'Track', 'In the company since', 'In the team since', 'With SAP since', 'Location', '1:1 every (days)', 'Last 1:1'],
    ...td.members.map(m => [m.name, m.shortName, m.role, m.track, m.joinedCompanyOn, m.joinedTeamOn, m.sapSince, m.location, m.oneOnOneCadenceDays,
      td.oneOnOnes.filter(o => o.withMemberId === m.id && o.status === 'done').map(o => o.date).sort().at(-1)])] });

  const a = td.alloc;
  if (a && a.allocations.length) {
    const ws0 = weekStartOf(td.today, td.settings.weekStart);
    const weeks = Array.from({ length: 12 }, (_, i) => addDays(ws0, 7 * i));
    sheets.push({ name: 'Allocation', rows: [['Name (confirmed %, tentative in brackets)', ...weeks],
      ...td.members.map((m: Member) => [m.name, ...weeks.map(w => { const x = weekAlloc(m, w, a); return x.tentative ? `${x.confirmed} (+${x.tentative})` : x.confirmed; })])] });
    const proj = (id: string) => a.projects.find(p => p.id === id)?.name ?? '';
    sheets.push({ name: 'Assignments', rows: [['Name', 'Project', 'From', 'To', '%', 'Hours per week', 'Confidence', 'Role'],
      ...a.allocations.filter(x => people.some(m => m.id === x.memberId)).sort((x, y) => nameOf(x.memberId).localeCompare(nameOf(y.memberId)) || x.start.localeCompare(y.start))
        .map(x => [nameOf(x.memberId), proj(x.projectId), x.start, x.end, x.percent, x.hoursPerWeek, x.confidence, x.role])] });
  }
  if (a?.leaves?.length || all.leaves) {
    sheets.push({ name: 'Leave', rows: [['Name', 'Kind', 'From', 'To', 'Status'],
      ...(a?.leaves ?? []).slice().sort((x, y) => x.start.localeCompare(y.start)).map(l => [nameOf(l.memberId), l.kind, l.start, l.end, l.status])] });
  }
  sheets.push({ name: 'Wins', rows: [['Date', 'Who', 'Win', 'Size', 'Category', 'In report'],
    ...td.wins.slice().sort((x, y) => y.date.localeCompare(x.date)).map(w => [w.date, w.memberIds.map(nameOf).join(', '), w.title, w.size, w.category, w.inReport ? 'yes' : ''])] });
  sheets.push({ name: 'Open points', rows: [['Point', 'Who does it', 'Kind', 'About', 'Due', 'Priority', 'Status', 'Delegated (level)', 'Closed on'],
    ...td.points.filter(p => p.audience !== 'private').map(p => [p.title, p.owner.kind === 'me' ? 'Me' : p.owner.kind === 'member' ? nameOf(p.owner.id) : stake(p.owner.id),
      AUDIENCE_LABELS[p.audience], p.memberIds.map(nameOf).join(', '), p.due, p.priority, POINT_STATUS_LABELS[p.status], p.delegation?.level, p.closedOn])] });
  if (g) {
    sheets.push({ name: 'Goals', rows: [['Who', 'Goal', 'Category', 'Start', 'Due', 'Status', 'Key results', 'Last check-in'],
      ...g.goals.map(x => [nameOf(x.memberId), x.title, x.category, x.start, x.due, x.status,
        x.keyResults.map(k => `${k.metric}: ${k.current}/${k.target}`).join('; '), x.checkIns.map(c => c.on).sort().at(-1)])] });
    const used = skills.filter(s => g.assessments.some(x => x.skillId === s.id));
    if (used.length) sheets.push({ name: 'Skills', rows: [['Skill', 'Category', ...td.members.map(m => m.shortName || m.name)],
      ...used.map(s => [s.name, s.category, ...td.members.map(m => { const x = g.assessments.find(y => y.memberId === m.id && y.skillId === s.id); return x ? `${x.level} ${SKILL_LEVEL_LABELS[x.level]}${x.target !== undefined && x.target > x.level ? ` → ${x.target}` : ''}` : ''; })])] });
    sheets.push({ name: 'Learning', rows: [['Who', 'Item', 'Kind', 'Path', 'Skills', 'Status', 'Planned hours', 'Hours logged', 'Due', 'Done on'],
      ...g.items.map(i => [nameOf(i.memberId), i.title, i.kind, i.path, i.skillIds.map(skillName).filter(Boolean).join(', '), i.status, i.plannedHours,
        g.logs.filter(l => l.itemId === i.id).reduce((s, l) => s + l.hours, 0) || undefined, i.due, i.doneOn])] });
  }
  if (td.pipeline?.opportunities.length) sheets.push({ name: 'Pipeline', rows: [['Opportunity', 'Client', 'Expected start', 'Weeks', 'Probability %', 'Status', 'Candidates', 'Follow up'],
    ...td.pipeline.opportunities.map(o => [o.name, o.client, o.expectedStart, o.weeks, o.probability, o.status, o.candidateIds.map(nameOf).join(', '), o.followUpOn])] });
  if (td.events?.length) sheets.push({ name: 'Team events', rows: [['Date', 'Event', 'Kind', 'Status', 'Presenter', 'Topic', 'People', 'Liked (1-5)'],
    ...td.events.slice().sort((x, y) => y.date.localeCompare(x.date)).map(e => [e.date, e.title, e.kind, e.status, nameOf(e.presenterId), e.topic, e.attendeeIds.length, e.pulse])] });
  return sheets.map(s => ({ ...s, rows: s.rows.map(r => r.map(c => (c === null ? undefined : c))) }));
}

// ---------------- CSV
const csvCell = (c: Cell) => {
  if (c === undefined) return '';
  let s = isLinkCell(c) ? c.url : String(c);
  // spreadsheet formula injection: a cell that starts with = + - @ is read as text
  if (/^[=+\-@\t\r]/.test(s) && typeof c !== 'number') s = `'${s}`;
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
/** CSV with a BOM so Excel reads UTF-8 (umlauts, accents) correctly. */
export const toCsv = (s: Sheet) => '\uFEFF' + s.rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';

export const readableFileName = (today: ISODate, ext: string, sheet?: string) => `team-compass-${sheet ? `${sheet.toLowerCase().replace(/\s+/g, '-')}-` : ''}${today}.${ext}`;
