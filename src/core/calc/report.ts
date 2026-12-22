// Reports (PRD §6.18): the weekly and monthly one-pagers and a member's year in review, as frozen snapshots.
// Pure: TeamData in, ReportSnapshot out. Wellbeing stays in the app: never stress scores, at most load bands (REP-07).
import { addDays, daysBetween, formatDate, fromISODate, toISODate, type ISODate } from '../dates';
import {
  OPPORTUNITY_STATUS_LABELS, SKILL_LEVEL_LABELS, type Member, type Report, type ReportKpi, type ReportSnapshot, type ReportStaffRow, type Win,
} from '../model/types';
import { BENCH_PCT, FULL_PCT, OVERLOAD_PCT, benchWeeks, dataFrom, rollOff, utilization, weekAlloc, weekLoad } from './alloc';
import { activeGoals, goalView } from './goals';
import { certifications, hoursIn } from './learning';
import { coverageRange, leaveDays, redStretches } from './leave';
import { isManagerPoint, isOpen, managerIds, weekStartOf, winsBetween, type TeamData } from './people';
import { isOpenOpp, needCandidates, readiness } from './pipeline';
import { compliance, dueDates } from './timesheets';

/** Hard limits that keep it one page (REP-02). */
export const MAX_LINES = 3;

// ---------------- periods
export const monthStart = (d: ISODate) => `${d.slice(0, 7)}-01`;
export function monthEnd(d: ISODate): ISODate { const x = fromISODate(monthStart(d)); x.setMonth(x.getMonth() + 1, 0); return toISODate(x); }
export function addMonths(d: ISODate, n: number): ISODate { const x = fromISODate(monthStart(d)); x.setMonth(x.getMonth() + n); return toISODate(x); }
export const monthLabel = (d: ISODate) => fromISODate(d).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthShort = (d: ISODate) => MONTHS[Number(d.slice(5, 7)) - 1];
/** ISO 8601 week number */
export function isoWeek(d: ISODate): number {
  const x = fromISODate(d);
  const day = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - day + 3);
  const first = new Date(x.getFullYear(), 0, 4);
  return 1 + Math.round(((x.getTime() - first.getTime()) / 86400000 - 3 + ((first.getDay() + 6) % 7)) / 7);
}
export const weekPeriod = (d: ISODate, weekStart: number) => { const s = weekStartOf(d, weekStart); return { start: s, end: addDays(s, 6) }; };
export const weekLabel = (start: ISODate) => `Week ${isoWeek(addDays(start, 3))} · ${formatDate(start, { year: false })} – ${formatDate(addDays(start, 6))}`;

/** The last working day of the month (the monthly report's due date), from the timesheet rules. */
export function monthDue(d: ISODate, td: TeamData): ISODate {
  if (!td.alloc) return monthEnd(d);
  return dueDates(monthStart(d), monthEnd(d), td.alloc).find(x => x.kinds.includes('month-end'))?.date ?? monthEnd(d);
}

// ---------------- pieces
const nameOf = (td: TeamData, id: string) => { const m = [...td.members, ...(td.me ? [td.me] : [])].find(x => x.id === id); return m ? m.shortName || m.name : ''; };
const team = (td: TeamData) => td.members.filter(m => !m.isMe);
const SIZE: Record<string, number> = { big: 2, medium: 1, small: 0 };
const winLine = (td: TeamData, w: Win) => `${w.memberIds.map(id => nameOf(td, id)).filter(Boolean).join(', ')}${w.memberIds.length ? ': ' : ''}${w.title}`;
function topWins(td: TeamData, from: ISODate, to: ISODate, n = MAX_LINES): string[] {
  return winsBetween(td.wins, from, to).filter(w => w.inReport)
    .sort((a, b) => SIZE[b.size] - SIZE[a.size] || b.date.localeCompare(a.date)).slice(0, n).map(w => winLine(td, w));
}
const round1 = (n: number) => Math.round(n * 10) / 10;
const pctText = (n: number | undefined) => (n === undefined ? '—' : `${Math.round(n)}%`);

/** Weeks whose start falls in [from, to] */
function weeksIn(from: ISODate, to: ISODate, weekStart: number): ISODate[] {
  const out: ISODate[] = [];
  for (let ws = weekStartOf(from, weekStart); ws <= to; ws = addDays(ws, 7)) if (ws >= from || addDays(ws, 6) >= from) out.push(ws);
  return out;
}

const hasAlloc = (td: TeamData) => !!td.alloc && td.alloc.allocations.some(a => !a.deletedAt);
function staffing(td: TeamData, ws: ISODate, today: ISODate, showLoad: boolean): ReportStaffRow[] {
  if (!td.alloc || !hasAlloc(td)) return [];
  const from = dataFrom(td.alloc, (td.batches ?? []).filter(b => !b.undoneAt).map(b => b.window.from));
  const mgr = managerIds(td.stakeholders);
  return team(td).map(m => {
    const w = weekAlloc(m, ws, td.alloc!);
    const status: ReportStaffRow['status'] = w.confirmed < BENCH_PCT ? 'bench' : w.confirmed < FULL_PCT ? 'partial' : 'on project';
    const parts = w.parts.filter(p => p.allocation.layer !== 'plan' && p.allocation.confidence === 'confirmed');
    const row: ReportStaffRow = { memberId: m.id, name: m.shortName || m.name, projects: parts.map(p => ({ name: p.project?.name ?? 'Project', pct: Math.round(p.pct) })), pct: Math.round(w.confirmed), status };
    if (status === 'bench') {
      const b = benchWeeks(m, today < addDays(ws, 6) ? today : addDays(ws, 6), td.alloc!, from);
      if (b) row.benchWeeks = b.weeks;
      if (td.growth) row.readiness = readiness(m, today, { growth: td.growth, points: td.points, managers: mgr }).score;
    }
    if (showLoad) {
      const l = weekLoad(m, ws, td.alloc!).load;
      if (l !== undefined) row.load = l >= OVERLOAD_PCT ? 'high' : l < 60 ? 'light' : 'normal';
    }
    return row;
  });
}

function utilKpis(td: TeamData, weeks: ISODate[]) {
  if (!td.alloc || !hasAlloc(td) || !weeks.length) return { billable: undefined, bench: undefined };
  const u = weeks.map(ws => utilization(team(td), ws, td.alloc!));
  return { billable: Math.round(u.reduce((s, x) => s + x.billable, 0) / u.length), bench: u.at(-1)!.bench.length };
}
function tsPct(td: TeamData, from: ISODate, to: ISODate) {
  return compliance(td.timesheetChecks ?? [], team(td).map(m => m.id), from, to).pct;
}
function learning(td: TeamData, from: ISODate, to: ISODate, withMoves: boolean): ReportSnapshot['learning'] {
  const g = td.growth;
  if (!g) return { hours: 0, itemsDone: 0, certs: [], levelMoves: [] };
  const ids = team(td).map(m => m.id);
  const hours = round1(ids.reduce((s, id) => s + hoursIn(g.logs, id, from, to), 0));
  const itemsDone = g.items.filter(i => ids.includes(i.memberId) && i.status === 'done' && i.doneOn && i.doneOn >= from && i.doneOn <= to).length;
  const certs = certifications(g.items).filter(c => ids.includes(c.memberId) && c.cert?.result === 'pass' && (c.cert.resultOn ?? c.doneOn ?? '') >= from && (c.cert.resultOn ?? c.doneOn ?? '') <= to)
    .map(c => `${nameOf(td, c.memberId)}: ${c.title}`);
  const levelMoves: string[] = [];
  if (withMoves) {
    for (const a of g.assessments.filter(x => ids.includes(x.memberId))) {
      const before = [...a.history].reverse().find(h => h.on < from)?.level ?? 0;
      const inside = a.history.filter(h => h.on >= from && h.on <= to);
      const after = inside.at(-1)?.level;
      if (after !== undefined && after > before) {
        const skill = td.pipeline?.skills.find(s => s.id === a.skillId)?.name ?? 'a skill';
        levelMoves.push(`${nameOf(td, a.memberId)}: ${skill} ${SKILL_LEVEL_LABELS[before]} → ${SKILL_LEVEL_LABELS[after]}`);
      }
    }
  }
  return { hours, itemsDone, certs, levelMoves };
}

/** Computed risks for the period ahead: coverage, overload, roll-offs, opportunities without a candidate. */
function risks(td: TeamData, from: ISODate, to: ISODate, ws: ISODate): string[] {
  const out: string[] = [];
  if (td.alloc) {
    const ctx = { ...td.alloc, leaves: td.alloc.leaves ?? [], dutyDays: td.dutyDays ?? [] };
    for (const st of redStretches(coverageRange(from, to, team(td), ctx))) {
      const worst = st.slice().sort((a, b) => a.pct - b.pct)[0];
      out.push(`Low coverage ${formatDate(st[0].date, { year: false })}${st.length > 1 ? ` – ${formatDate(st[st.length - 1].date, { year: false })}` : ''} (${worst.pct}% at work)`);
    }
    for (const m of team(td)) {
      const w = weekAlloc(m, ws, td.alloc);
      if (w.confirmed > OVERLOAD_PCT) out.push(`${m.shortName || m.name} allocated ${Math.round(w.confirmed)}%`);
      const r = rollOff(m, from, td.alloc);
      if (r && r.allocation.end <= to) out.push(`${m.shortName || m.name} rolls off ${r.project?.name ?? 'a project'} on ${formatDate(r.allocation.end, { year: false })} with nothing next`);
    }
  }
  for (const o of needCandidates(td.pipeline?.opportunities ?? [], from)) out.push(`${o.name} starts ${formatDate(o.expectedStart!, { year: false })} without a candidate`);
  return out;
}

/** Points flagged "in report": manager points become asks, the others risks. */
function flagged(td: TeamData) {
  const mgr = managerIds(td.stakeholders);
  const list = td.points.filter(p => p.inReport && isOpen(p));
  return { asks: list.filter(p => isManagerPoint(p, mgr)).map(p => p.title), risks: list.filter(p => !isManagerPoint(p, mgr)).map(p => p.title) };
}

/** Day-to-day reminders that do not belong in a report's focus */
const DAILY_RULES = ['R07', 'R16', 'R17', 'R18', 'R22', 'R24', 'R25'];
/** Next focus starts from the current nudges (passed in by the caller: the rules live in nudges.ts). */
export interface SnapOpts { showLoad?: boolean; generatedAt?: string; nudges?: { title: string; rule: string; priority: string }[] }
function nextFocus(opts: SnapOpts): string[] {
  return (opts.nudges ?? []).filter(n => n.priority !== 'fyi' && !DAILY_RULES.includes(n.rule)).slice(0, MAX_LINES).map(n => n.title);
}

// ---------------- the reports
export function weeklySnapshot(td: TeamData, start: ISODate, opts: SnapOpts = {}): ReportSnapshot {
  const end = addDays(start, 6);
  const u = utilKpis(td, [start]);
  const staff = staffing(td, start, td.today, !!opts.showLoad);
  const bench = staff.filter(r => r.status === 'bench');
  const longest = Math.max(0, ...bench.map(r => r.benchWeeks ?? 0));
  const wins = winsBetween(td.wins, start, end).length;
  const kpis: ReportKpi[] = [
    { label: 'Billable utilization', value: pctText(u.billable), num: u.billable, unit: '%' },
    { label: 'On bench', value: staff.length ? String(bench.length) : '—', num: staff.length ? bench.length : undefined, sub: bench.length && longest ? `longest ${longest} wk` : undefined },
    { label: 'Timesheets on time', value: pctText(tsPct(td, start, end)), num: tsPct(td, start, end), unit: '%' },
    { label: 'Wins this week', value: String(wins), num: wins },
  ];
  const f = flagged(td);
  return {
    team: td.settings.teamName || 'Team', periodLabel: weekLabel(start), preparedBy: td.me?.name, generatedAt: opts.generatedAt ?? new Date().toISOString(),
    kpis, staffing: staff, learning: learning(td, start, end, false),
    suggest: {
      highlights: topWins(td, start, end),
      risks: [...f.risks, ...risks(td, addDays(end, 1), addDays(end, 14), addDays(start, 7))].slice(0, MAX_LINES),
      asks: f.asks.slice(0, MAX_LINES), nextFocus: nextFocus(opts),
    },
  };
}

export function monthlySnapshot(td: TeamData, anyDay: ISODate, opts: SnapOpts = {}): ReportSnapshot {
  const start = monthStart(anyDay), end = monthEnd(anyDay);
  const ws = td.settings.weekStart;
  // a month still running is measured up to this week
  const lastWs = weekStartOf(end < td.today ? end : td.today, ws);
  const months = Array.from({ length: 6 }, (_, i) => addMonths(start, i - 5));
  const series = months.map(m => {
    const e = monthEnd(m);
    const weeks = weeksIn(m, e < td.today ? e : td.today, ws).filter(w => w >= weekStartOf(m, ws));
    const u = utilKpis(td, weeks.length ? weeks : [weekStartOf(m, ws)]);
    return { m, billable: u.billable, bench: u.bench, ts: tsPct(td, m, e), wins: winsBetween(td.wins, m, e).length };
  });
  const cur = series[5], prev = series[4];
  const d = (a?: number, b?: number) => (a === undefined || b === undefined ? undefined : a - b);
  const staff = staffing(td, lastWs, td.today, !!opts.showLoad);
  const kpis: ReportKpi[] = [
    { label: 'Billable utilization', value: pctText(cur.billable), num: cur.billable, unit: '%', delta: d(cur.billable, prev.billable), spark: series.map(s => s.billable ?? 0) },
    { label: 'On bench', value: cur.bench === undefined ? '—' : String(cur.bench), num: cur.bench, delta: d(cur.bench, prev.bench), spark: series.map(s => s.bench ?? 0) },
    { label: 'Timesheets on time', value: pctText(cur.ts), num: cur.ts, unit: '%', delta: d(cur.ts, prev.ts), spark: series.map(s => s.ts ?? 0) },
    { label: 'Wins this month', value: String(cur.wins), num: cur.wins, delta: cur.wins - prev.wins, spark: series.map(s => s.wins) },
  ];
  const goals = td.growth ? team(td).map(m => {
    const views = activeGoals(td.growth!.goals, m.id).map(g => ({ g, v: goalView(g, td.growth!, end < td.today ? end : td.today) }));
    const rank = { 'off-track': 0, 'at-risk': 1, 'on-track': 2 } as Record<string, number>;
    const key = views.slice().sort((a, b) => rank[a.v.health] - rank[b.v.health])[0];
    return { name: m.shortName || m.name, onTrack: views.filter(x => x.v.health === 'on-track').length, atRisk: views.filter(x => x.v.health === 'at-risk').length,
      offTrack: views.filter(x => x.v.health === 'off-track').length, key: key ? `${key.g.title} (${key.v.progress}%)` : undefined };
  }) : undefined;
  const opps = td.pipeline?.opportunities ?? [];
  const inPlay = opps.filter(o => isOpenOpp(o) || ((o.status === 'started' || o.status === 'lost') && o.updatedAt.slice(0, 10) >= start && o.updatedAt.slice(0, 10) <= end));
  const byStatus = (Object.keys(OPPORTUNITY_STATUS_LABELS) as (keyof typeof OPPORTUNITY_STATUS_LABELS)[])
    .map(s => ({ status: OPPORTUNITY_STATUS_LABELS[s], count: inPlay.filter(o => o.status === s).length })).filter(x => x.count);
  const expected = round1(opps.filter(isOpenOpp).reduce((s, o) => s + (o.probability / 100) * o.roles.reduce((n, r) => n + r.count, 0), 0));
  // people next month
  const ns = addMonths(start, 1), ne = monthEnd(ns);
  const leave: string[] = [];
  if (td.alloc) for (const l of (td.alloc.leaves ?? []).filter(l => l.status !== 'cancelled' && l.end >= ns && l.start <= ne)) {
    const m = team(td).find(x => x.id === l.memberId);
    if (!m) continue;
    const days = leaveDays(l, m, td.alloc, l.start < ns ? ns : l.start, l.end > ne ? ne : l.end);
    if (days > 0) leave.push(`${m.shortName || m.name}: ${formatDate(l.start, { year: false })}${l.end !== l.start ? ` – ${formatDate(l.end, { year: false })}` : ''} (${days} d)`);
  }
  const coverage = risks(td, ns, ne, weekStartOf(ns, ws)).filter(r => r.startsWith('Low coverage'));
  const f = flagged(td);
  const ahead = risks(td, td.today > end ? addDays(end, 1) : td.today, addDays(end, 28), weekStartOf(addDays(end, 1), ws));
  return {
    team: td.settings.teamName || 'Team', periodLabel: monthLabel(start), preparedBy: td.me?.name, generatedAt: opts.generatedAt ?? new Date().toISOString(),
    kpis, staffing: staff, learning: learning(td, start, end, true), goals,
    pipeline: { byStatus, expected, benchTrend: series.map(s => s.bench ?? 0), benchLabels: months.map(monthShort) },
    people: { leave: leave.slice(0, 8), coverage: coverage.slice(0, MAX_LINES) },
    suggest: {
      highlights: topWins(td, start, end), risks: [...f.risks, ...ahead.filter(r => !r.startsWith('Low coverage') || !coverage.includes(r))].slice(0, MAX_LINES),
      asks: f.asks.slice(0, MAX_LINES), nextFocus: nextFocus(opts),
    },
  };
}

/** A member's year in review (MEM-07, REP-08) for any date range. */
export function yearSnapshot(td: TeamData, m: Member, from: ISODate, to: ISODate, opts: { generatedAt?: string } = {}): ReportSnapshot {
  const g = td.growth;
  const wins = td.wins.filter(w => w.memberIds.includes(m.id) && w.date >= from && w.date <= to)
    .sort((a, b) => SIZE[b.size] - SIZE[a.size] || a.date.localeCompare(b.date)).map(w => `${formatDate(w.date, { year: false })}: ${w.title}`);
  const goalsAchieved = (g?.goals ?? []).filter(x => x.memberId === m.id && x.status === 'achieved' && (x.closedOn ?? x.due) >= from && (x.closedOn ?? x.due) <= to).map(x => x.title);
  const goalsActive = g ? activeGoals(g.goals, m.id).map(x => `${x.title} (${goalView(x, g, to < td.today ? to : td.today).progress}%)`) : [];
  const skills: string[] = [];
  for (const a of (g?.assessments ?? []).filter(x => x.memberId === m.id)) {
    const before = [...a.history].reverse().find(h => h.on < from)?.level ?? 0;
    const after = [...a.history].reverse().find(h => h.on <= to)?.level;
    if (after !== undefined && after > before) skills.push(`${td.pipeline?.skills.find(s => s.id === a.skillId)?.name ?? 'Skill'}: ${SKILL_LEVEL_LABELS[before]} → ${SKILL_LEVEL_LABELS[after]}`);
  }
  const items = (g?.items ?? []).filter(i => i.memberId === m.id && i.status === 'done' && i.doneOn && i.doneOn >= from && i.doneOn <= to);
  const certs = certifications(g?.items ?? [], m.id).filter(c => c.cert?.result === 'pass' && (c.cert.resultOn ?? c.doneOn ?? '') >= from && (c.cert.resultOn ?? c.doneOn ?? '') <= to).map(c => c.title);
  const projects = new Map<string, { start: ISODate; end: ISODate }>();
  for (const a of (td.alloc?.allocations ?? []).filter(a => a.memberId === m.id && a.layer !== 'plan' && a.confidence === 'confirmed' && a.end >= from && a.start <= to)) {
    const p = td.alloc!.projects.find(x => x.id === a.projectId);
    if (!p || p.kind === 'bench') continue;
    const cur = projects.get(p.name);
    projects.set(p.name, { start: cur && cur.start < a.start ? cur.start : a.start, end: cur && cur.end > a.end ? cur.end : a.end });
  }
  const hours = g ? hoursIn(g.logs, m.id, from, to) : 0;
  const days = daysBetween(from, to) + 1;
  return {
    team: td.settings.teamName || 'Team', periodLabel: `${formatDate(from)} – ${formatDate(to)}`, preparedBy: td.me?.name, generatedAt: opts.generatedAt ?? new Date().toISOString(),
    kpis: [
      { label: 'Wins', value: String(wins.length), num: wins.length },
      { label: 'Goals achieved', value: String(goalsAchieved.length), num: goalsAchieved.length },
      { label: 'Learning hours', value: String(round1(hours)), num: hours, sub: days >= 28 ? `${round1(hours / (days / 7))} h a week` : undefined },
      { label: 'Certifications', value: String(certs.length), num: certs.length },
    ],
    staffing: [], learning: { hours: round1(hours), itemsDone: items.length, certs, levelMoves: skills },
    suggest: { highlights: wins.slice(0, 5).map(w => w.replace(/^[^:]+: /, '')), risks: [], asks: [], nextFocus: [] },
    year: {
      name: m.name, wins, goalsAchieved, goalsActive, skills, learningHours: round1(hours), itemsDone: items.map(i => i.title), certs,
      projects: [...projects].sort((a, b) => a[1].start.localeCompare(b[1].start)).map(([p, r]) => `${p} (${formatDate(r.start, { year: r.start.slice(0, 4) !== to.slice(0, 4) })} – ${formatDate(r.end, { year: false })})`),
    },
  };
}

/** A new report's narrative: the suggestions, cut to the one-page limits. */
export function startNarrative(s: ReportSnapshot): Report['narrative'] {
  return { highlights: s.suggest.highlights.slice(0, MAX_LINES), risks: s.suggest.risks.slice(0, MAX_LINES), asks: s.suggest.asks.slice(0, MAX_LINES), nextFocus: s.suggest.nextFocus.slice(0, MAX_LINES) };
}

/** R17: is the report for this period done (generated)? */
export const hasReport = (reports: Report[], kind: Report['kind'], periodStart: ISODate) => reports.some(r => r.kind === kind && r.periodStart === periodStart && !r.deletedAt);
