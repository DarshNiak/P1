// The assistant's replies: answers from the app's own data, and actions (a confirm card that saves, a form to fill
// in, a page to open). Uses parse() for the sentence; no AI and no network.
import { addDays, formatDate, todayISO, weekday, WEEKDAYS_SHORT, type ISODate } from '../../core/dates';
import { parse, type Intent, type Parsed } from '../../core/assistant/parse';
import { leaveFraction, utilization, allocationPct } from '../../core/calc/alloc';
import { byOneOnOneUrgency, isOpen, oneOnOneTiming, pointFlag, pointsOfMember, sortPoints, weekStartOf, winsOf } from '../../core/calc/people';
import { homeOn, swapChanges, upcomingChanges, wfhOn, wfhWeek } from '../../core/calc/wfh';
import { activeGoals } from '../../core/calc/goals';
import { PROJECT_HEALTH_LABELS, type LinkItem, type Member } from '../../core/model/types';
import { allOneOnOnes, allPoints, allWins, allocCtx, coverageCtx, memberById, projectName, realAllocations, wfhChanges } from '../../app/data';
import { ulid } from '../../core/ids';
import { app, me, members, run, settings } from '../../app/state';
import type { IconName } from '../../ui/icons';

export type FormReq =
  | { form: 'win'; memberIds: string[]; title?: string; date?: ISODate }
  | { form: 'point'; memberIds: string[]; title?: string; due?: ISODate }
  | { form: 'note'; memberIds: string[]; text?: string }
  | { form: 'leave'; memberId?: string; start?: ISODate; end?: ISODate; sick?: boolean }
  | { form: 'wfh'; memberId?: string }
  | { form: 'learning'; memberId?: string; hours?: number };

export type Act =
  | { kind: 'go'; label: string; icon: IconName; path: string; primary?: boolean }
  | { kind: 'form'; label: string; icon: IconName; req: FormReq; primary?: boolean }
  | { kind: 'say'; label: string; icon?: IconName; text: string; send?: boolean }
  | { kind: 'link'; link: LinkItem };

export interface Confirm {
  title: string;
  rows: [string, string][];
  save: () => Promise<{ ok: boolean; problems?: string[] }>;
  saveLabel: string;
  edit?: FormReq;
}

export interface Reply {
  text: string;
  /** Short lines under the text (a list answer) */
  lines?: { t: string; s?: string; path?: string }[];
  confirm?: Confirm;
  acts: Act[];
}

const nm = (m: Member) => m.shortName || m.name;
/** How to @-mention someone: the short name if nobody else has it, else the full name. */
export function handle(m: Member): string {
  const s = m.shortName || m.name;
  return everyone().filter(x => (x.shortName || x.name).toLowerCase() === s.toLowerCase()).length > 1 ? m.name : s;
}
const d = (s: ISODate) => formatDate(s, { weekday: true, year: false });
const span = (a: ISODate, b?: ISODate) => (!b || a === b ? d(a) : `${d(a)} – ${d(b)}`);
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const team = () => members({ withMe: false });
const everyone = () => members({ withMe: true });

/** What to offer for a person: the things one does most with someone. */
export function personActs(m: Member): Act[] {
  const h = handle(m);
  return [
    ...(m.isMe ? [] : [{ kind: 'go', label: `Start 1:1`, icon: 'chat', path: `/one-on-one/start/${m.id}` } as Act]),
    { kind: 'say', label: 'Log a win', icon: 'star', text: `@${h} win: ` },
    { kind: 'say', label: 'Add a to-do', icon: 'checklist', text: `@${h} to-do: ` },
    { kind: 'say', label: 'Park a note', icon: 'note', text: `@${h} note: ` },
    { kind: 'say', label: 'Log leave', icon: 'sun', text: `@${h} on leave ` },
    { kind: 'say', label: 'WFH change', icon: 'home', text: `@${h} wfh ` },
    { kind: 'say', label: 'Summary', icon: 'user', text: `@${h}`, send: true },
    { kind: 'say', label: 'Projects', icon: 'grid', text: `what is @${h} working on`, send: true },
    { kind: 'say', label: 'Open points', icon: 'target', text: `@${h} open points`, send: true },
    { kind: 'go', label: 'Set a goal', icon: 'flag', path: `/goals/new/${m.id}` },
    { kind: 'go', label: 'Edit profile', icon: 'edit', path: `/member/${m.id}/edit` },
  ];
}

/** Example sentences with the team's real names (first two people), so they work when tapped. */
export function examples(): string[] {
  const t = team();
  const a = t[0] ? handle(t[0]) : 'Ravi', b = t[1] ? handle(t[1]) : a;
  return [
    `${a} did a great demo to the client`,
    `remind me to send ${b} the course link by Friday`,
    `${b} is on leave from next Monday for 3 days`,
    'swap my WFH Thursday to Tuesday',
    'who is on leave next week?',
    'who is working from home tomorrow?',
    `what is ${a} working on`,
    'any overdue 1:1s?',
    'who is on the bench',
    'projects at risk',
    'upcoming birthdays',
    'plan coverage next week',
  ];
}

const ACTIONS_HELP: Act[] = [
  { kind: 'go', label: 'Plan coverage', icon: 'shield', path: '/leave' },
  { kind: 'go', label: 'Import Smartsheet', icon: 'upload', path: '/allocation/import/new' },
  { kind: 'go', label: 'Weekly report', icon: 'file', path: '/reports/new/weekly' },
  { kind: 'go', label: 'What-if scenario', icon: 'layers', path: '/allocation/scenarios/new' },
  { kind: 'go', label: 'Team event', icon: 'users', path: '/events/new' },
  { kind: 'go', label: 'Manager 1:1 prep', icon: 'clipboard', path: '/lead/prep' },
];

/** The app-wide commands offered after "/". */
export const SLASH: { label: string; text: string; icon: IconName }[] = [
  { label: 'Log a win', text: 'win: ', icon: 'star' },
  { label: 'Add a to-do', text: 'to-do: ', icon: 'checklist' },
  { label: 'Park a note for a 1:1', text: 'note: ', icon: 'note' },
  { label: 'Log leave', text: 'leave ', icon: 'sun' },
  { label: 'Work from home change', text: 'wfh ', icon: 'home' },
  { label: 'Who is on leave…', text: 'who is on leave this week?', icon: 'calendar' },
  { label: 'Who works from home…', text: 'who is working from home today?', icon: 'home' },
  { label: 'Overdue 1:1s', text: 'any overdue 1:1s?', icon: 'chat' },
  { label: 'Open points', text: 'open points', icon: 'target' },
  { label: 'Bench', text: 'who is on the bench', icon: 'grid' },
  { label: 'Projects at risk', text: 'projects at risk', icon: 'alert' },
  { label: 'Birthdays & anniversaries', text: 'upcoming birthdays', icon: 'star' },
  { label: 'Plan coverage', text: 'plan coverage next week', icon: 'shield' },
  { label: 'Weekly report', text: 'weekly report', icon: 'file' },
  { label: 'What-if scenario', text: 'new what-if scenario', icon: 'layers' },
  { label: 'Plan a team event', text: 'plan a team event', icon: 'users' },
  { label: 'Help', text: 'help', icon: 'info' },
];

const LABEL: Record<Intent, string> = {
  win: 'log a win', point: 'add a to-do', note: 'park a note', leave: 'leave', wfh: 'work from home', oneOnOne: '1:1s', goal: 'goals',
  learning: 'learning', allocation: 'allocation', bench: 'the bench', profile: 'edit a profile', links: 'links', report: 'a report',
  coverage: 'coverage', scenario: 'a what-if scenario', event: 'a team event', points: 'open points', birthday: 'birthdays', risk: 'projects at risk',
  summary: 'a summary', help: 'help',
};

export function respond(raw: string, now = todayISO()): Reply {
  const st = settings();
  const people = everyone().map(m => ({ id: m.id, name: m.name, shortName: m.shortName, aliases: m.aliases, isMe: m.isMe }));
  const p = parse(raw, people, { today: now, weekStart: st.weekStart, workingDays: st.workingDays });
  const who = p.people.map(id => memberById(id)).filter((m): m is Member => !!m);
  const m = who[0];
  try {
    return route(p, m, who, now, raw);
  } catch (e) {
    return { text: `Something went wrong: ${e instanceof Error ? e.message : String(e)}`, acts: [] };
  }
}

function route(p: Parsed, m: Member | undefined, who: Member[], now: ISODate, raw: string): Reply {
  switch (p.intent) {
    case 'help': return help();
    case 'summary': return m ? summary(m, now) : notSure(p, raw);
    case 'win': return win(p, who, now, raw);
    case 'point': return point(p, who, raw);
    case 'note': return note(p, who, raw);
    case 'leave': return p.question || !m ? leaveQ(p, m, now) : leave(p, m, now);
    case 'wfh': return p.question || !m ? wfhQ(p, m, now) : wfh(p, m, now);
    case 'oneOnOne': return m && !p.question && !p.flags.overdue ? { text: `Start the 1:1 with ${nm(m)}?`, acts: [{ kind: 'go', label: `Start 1:1 with ${nm(m)}`, icon: 'chat', path: `/one-on-one/start/${m.id}`, primary: true }, ...personActs(m).slice(1, 4)] } : oneOnOnes(now, m);
    case 'points': return points(m, now);
    case 'goal': return goals(m);
    case 'learning': return { text: m ? `Log learning hours for ${nm(m)}?` : 'Learning: plans and hours per person.', acts: m ? [{ kind: 'form', label: p.hours ? `Log ${p.hours} h` : 'Log learning hours', icon: 'cap', primary: true, req: { form: 'learning', memberId: m.id, hours: p.hours } }, { kind: 'go', label: 'Their learning', icon: 'book', path: `/learning/member/${m.id}` }] : [{ kind: 'go', label: 'Open Learning', icon: 'cap', path: '/learning', primary: true }] };
    case 'allocation': return m ? projectsOf(m, now) : { text: 'Allocation: the grid, projects and imports.', acts: [{ kind: 'go', label: 'Open Allocation', icon: 'grid', path: '/allocation', primary: true }, { kind: 'say', label: 'Who is on the bench?', text: 'who is on the bench', send: true }] };
    case 'bench': return bench(now);
    case 'risk': return risks();
    case 'profile': return m ? { text: `Edit ${nm(m)}'s profile.`, acts: [{ kind: 'go', label: `Edit ${nm(m)}`, icon: 'edit', path: `/member/${m.id}/edit`, primary: true }] } : notSure(p, raw);
    case 'links': return m ? linksOf(m) : { text: 'Your own links live in the side panel: "Add link group". Each person can have useful links on their profile.', acts: [] };
    case 'report': return /month/i.test(raw) ? { text: 'Make the monthly report?', acts: [{ kind: 'go', label: 'Monthly report', icon: 'file', path: '/reports/new/monthly', primary: true }] }
      : m && /year|review|annual/i.test(raw) ? { text: `Year in review for ${nm(m)}?`, acts: [{ kind: 'go', label: 'Year in review', icon: 'file', path: `/reports/new/year/${m.id}`, primary: true }] }
        : { text: 'Make the weekly report?', acts: [{ kind: 'go', label: 'Weekly report', icon: 'file', path: '/reports/new/weekly', primary: true }, { kind: 'go', label: 'Monthly report', icon: 'file', path: '/reports/new/monthly' }, { kind: 'go', label: 'All reports', icon: 'file', path: '/reports' }] };
    case 'coverage': { const a = p.start ?? now, b = p.end ?? (p.start ? p.start : addDays(now, 13)); return { text: `Plan who covers ${span(a, b)}.`, acts: [{ kind: 'go', label: 'Open the coverage plan', icon: 'shield', path: `/leave/plan/${a}/${b}`, primary: true }] }; }
    case 'scenario': return { text: 'Start a what-if allocation plan? Nothing changes in the real plan.', acts: [{ kind: 'go', label: 'New scenario', icon: 'layers', path: '/allocation/scenarios/new', primary: true }, { kind: 'go', label: 'All scenarios', icon: 'layers', path: '/allocation/scenarios' }] };
    case 'event': return { text: 'Plan a team event?', acts: [{ kind: 'go', label: 'Plan an event', icon: 'users', path: '/events/new', primary: true }] };
    case 'birthday': return birthdays(now);
    default: return m ? summary(m, now) : notSure(p, raw);
  }
}

function help(): Reply {
  return {
    text: 'Type like you would to a colleague. I find the person (type @ for names), the dates and what you want, then ask before saving anything. A few things to try:',
    lines: examples().map(t => ({ t })),
    acts: [...examples().slice(0, 4).map(t => ({ kind: 'say', label: t, text: t } as Act)), ...ACTIONS_HELP],
  };
}

function notSure(p: Parsed, raw: string): Reply {
  const guesses = [p.intent, ...p.also].filter((x): x is Intent => !!x);
  return {
    text: guesses.length ? `I'm not sure what to do with that. Did you mean ${guesses.map(g => LABEL[g]).join(' or ')}? Add a little more, e.g. who and when.` : `I didn't understand "${raw.trim()}". Type @ to pick a person, / to see what I can do, or try:`,
    lines: guesses.length ? undefined : examples().slice(0, 5).map(t => ({ t })),
    acts: guesses.length ? guesses.map(g => ({ kind: 'say', label: LABEL[g], text: `${raw.trim()} ${g === 'point' ? 'to-do' : g === 'oneOnOne' ? '1:1' : LABEL[g]}` } as Act))
      : examples().slice(0, 6).map(t => ({ kind: 'say', label: t, text: t } as Act)),
  };
}

/** Ask who, offering each person as a chip that re-sends the sentence with them. */
function askWho(q: string, raw: string): Reply {
  return { text: `${q} Type @ and the name, e.g. "@${everyone()[0] ? handle(everyone()[0]) : 'Ravi'} ${raw.trim()}".`, acts: everyone().map(x => ({ kind: 'say', label: x.isMe ? `${nm(x)} (me)` : nm(x), text: `@${handle(x)} ${raw.trim()}`, send: true } as Act)) };
}

// ---------------- summary of a person
function summary(m: Member, now: ISODate): Reply {
  const lines: Reply['lines'] = [];
  if (!m.isMe) {
    const t = oneOnOneTiming(m, allOneOnOnes(), now);
    lines.push({ t: '1:1', s: t.last ? `last ${formatDate(t.last, { year: false })} · ${t.overdueBy > 0 ? `overdue by ${plural(t.overdueBy, 'day')}` : `next ${formatDate(t.dueOn, { year: false })}`}` : 'never met 1:1 yet', path: `/one-on-one/start/${m.id}` });
  }
  const pts = pointsOfMember(allPoints(), m.id).filter(isOpen);
  if (pts.length) lines.push({ t: 'Open points', s: `${pts.length}${pts.some(x => pointFlag(x, now) === 'overdue') ? ' · some overdue' : ''}`, path: '/points' });
  const w = winsOf(allWins(), m.id)[0];
  lines.push({ t: 'Last win', s: w ? `${w.title} · ${formatDate(w.date, { year: false })}` : 'none logged yet' });
  const proj = currentProjects(m, now);
  if (proj.length) lines.push({ t: 'Projects', s: proj.map(x => `${x.name}${x.pct ? ` ${x.pct}%` : ''}`).join(', '), path: `/allocation/member/${m.id}` });
  const lv = coverageCtx().leaves.filter(l => l.memberId === m.id && l.status !== 'cancelled' && l.end >= now).sort((a, b) => a.start.localeCompare(b.start))[0];
  if (lv) lines.push({ t: 'Leave', s: span(lv.start, lv.end) });
  const st = settings();
  const home = wfhWeek(m, weekStartOf(now, st.weekStart), st.workingDays, wfhChanges()).filter(x => x.d.home).map(x => WEEKDAYS_SHORT[weekday(x.date)]);
  if (home.length || m.wfhDays?.length) lines.push({ t: 'WFH this week', s: home.join(', ') || 'none' });
  const g = activeGoals(app.repo.list('goal'), m.id);
  if (g.length) lines.push({ t: 'Goals', s: g.map(x => x.title).join(', ') });
  const fav = (m.links ?? []).filter(l => l.fav);
  return { text: `${m.name}${m.role ? ` · ${m.role}` : ''}`, lines, acts: [...fav.map(link => ({ kind: 'link', link } as Act)), ...personActs(m)] };
}

function currentProjects(m: Member, now: ISODate) {
  const s = settings();
  const by = new Map<string, { name: string; pct: number; end: ISODate }>();
  for (const a of realAllocations()) {
    if (a.memberId !== m.id || a.start > now || a.end < now) continue;
    const cur = by.get(a.projectId) ?? { name: projectName(a.projectId), pct: 0, end: a.end };
    cur.pct += Math.round(allocationPct(a, m, s)); if (a.end > cur.end) cur.end = a.end;
    by.set(a.projectId, cur);
  }
  return [...by.values()];
}

function projectsOf(m: Member, now: ISODate): Reply {
  const p = currentProjects(m, now);
  return {
    text: p.length ? `${nm(m)} is on ${plural(p.length, 'project')} now:` : `${nm(m)} has no project allocated today.`,
    lines: p.map(x => ({ t: x.name, s: `${x.pct ? `${x.pct}% · ` : ''}until ${formatDate(x.end, { year: false })}` })),
    acts: [{ kind: 'go', label: 'Their allocation', icon: 'grid', path: `/allocation/member/${m.id}`, primary: true }],
  };
}

// ---------------- wins, to-dos, notes: a confirm card that saves
function win(p: Parsed, who: Member[], now: ISODate, raw: string): Reply {
  const people = who.filter(x => !x.isMe);
  if (!people.length) return askWho('Who is the win for?', raw);
  const date = p.start && p.start <= now ? p.start : now;
  if (!p.text) return { text: `What did ${people.map(nm).join(' and ')} do well?`, acts: [{ kind: 'form', label: 'Open the win form', icon: 'star', primary: true, req: { form: 'win', memberIds: people.map(x => x.id), date } }] };
  return {
    text: 'Log this win?',
    confirm: {
      title: p.text, saveLabel: 'Log win',
      rows: [['Who', people.map(x => x.name).join(', ')], ['When', d(date)], ['Size', 'Small (change in the form)']],
      save: () => save('Win logged', 'win', { memberIds: people.map(x => x.id), title: p.text, date, size: 'small', category: 'delivery', inReport: false, sharedWithMember: false }),
      edit: { form: 'win', memberIds: people.map(x => x.id), title: p.text, date },
    },
    acts: [],
  };
}

function point(p: Parsed, who: Member[], raw: string): Reply {
  const ids = who.filter(x => !x.isMe).map(x => x.id);
  if (!p.text) return { text: 'What is the to-do?', acts: [{ kind: 'form', label: 'Open the to-do form', icon: 'checklist', primary: true, req: { form: 'point', memberIds: ids, due: p.start } }] };
  void raw;
  return {
    text: 'Add this to-do?',
    confirm: {
      title: p.text, saveLabel: 'Add to-do',
      rows: [['Owner', 'Me'], ['About', ids.length ? ids.map(id => memberById(id)!.name).join(', ') : '—'], ['Due', p.start ? d(p.start) : 'no date']],
      save: () => save('To-do added', 'openPoint', { title: p.text, owner: { kind: 'me' }, audience: ids.length ? 'member' : 'private', memberIds: ids, due: p.start, priority: 'normal', status: 'open', source: 'self' }),
      edit: { form: 'point', memberIds: ids, title: p.text, due: p.start },
    },
    acts: [],
  };
}

function note(p: Parsed, who: Member[], raw: string): Reply {
  const ids = who.filter(x => !x.isMe).map(x => x.id);
  if (!p.text) return { text: 'What should the note say?', acts: [{ kind: 'form', label: 'Open the note form', icon: 'note', primary: true, req: { form: 'note', memberIds: ids } }] };
  void raw;
  return {
    text: ids.length ? 'Park this for the next 1:1?' : 'Save this note?',
    confirm: {
      title: p.text, saveLabel: ids.length ? 'Park for 1:1' : 'Save note',
      rows: [['About', ids.length ? ids.map(id => memberById(id)!.name).join(', ') : '—'], ['Shows', ids.length ? 'on the agenda of their next 1:1' : 'in notes']],
      save: () => save(ids.length ? 'Parked for the next 1:1' : 'Note saved', 'note', { memberIds: ids, text: p.text, forOneOnOne: ids.length > 0, date: todayISO() }),
      edit: { form: 'note', memberIds: ids, text: p.text },
    },
    acts: [],
  };
}

async function save(label: string, type: 'win' | 'openPoint' | 'note' | 'leave', fields: Record<string, unknown>) {
  const res = await run(label, () => app.cmd.create(type, fields as never, label));
  return res.ok ? { ok: true } : { ok: false, problems: res.problems };
}

// ---------------- leave
function leave(p: Parsed, m: Member, now: ISODate): Reply {
  const start = p.start ?? (p.flags.sick ? now : undefined);
  if (!start) return { text: `When is ${nm(m)} off? Add the dates, e.g. "@${handle(m)} on leave tomorrow" or "from 3 Mar to 5 Mar".`, acts: [
    { kind: 'say', label: 'Tomorrow', text: `@${handle(m)} on leave tomorrow`, send: true },
    { kind: 'say', label: 'Next week', text: `@${handle(m)} on leave next week`, send: true },
    { kind: 'form', label: 'Pick dates in the form', icon: 'sun', req: { form: 'leave', memberId: m.id } },
  ] };
  const end = p.end ?? start;
  const ctx = coverageCtx();
  const clash = ctx.leaves.filter(l => l.memberId !== m.id && l.status !== 'cancelled' && l.start <= end && l.end >= start).map(l => memberById(l.memberId)).filter((x): x is Member => !!x);
  return {
    text: `Log ${p.flags.sick ? 'sick leave' : 'leave'} for ${nm(m)}?`,
    confirm: {
      title: `${m.name}: ${span(start, end)}`, saveLabel: 'Log leave',
      rows: [['Kind', p.flags.sick ? 'Sick' : 'Planned'], ['Status', 'Approved'], ...(p.half && start === end ? [['Half day', 'yes (afternoon off)'] as [string, string]] : []),
        ...(clash.length ? [['Also away', [...new Set(clash.map(nm))].join(', ')] as [string, string]] : [])],
      save: () => save(`Leave logged for ${nm(m)}`, 'leave', { memberId: m.id, kind: p.flags.sick ? 'sick' : 'planned', start, end, halfStart: p.half && start === end ? true : undefined, status: 'approved' }),
      edit: { form: 'leave', memberId: m.id, start, end, sick: p.flags.sick },
    },
    acts: [{ kind: 'go', label: 'Plan cover for it', icon: 'shield', path: `/leave/plan/${start}/${end}` }],
  };
}

function leaveQ(p: Parsed, m: Member | undefined, now: ISODate): Reply {
  const ctx = coverageCtx();
  if (m) {
    const list = ctx.leaves.filter(l => l.memberId === m.id && l.status !== 'cancelled' && l.end >= (p.start ?? now) && (!p.end || l.start <= p.end)).sort((a, b) => a.start.localeCompare(b.start));
    return { text: list.length ? `${nm(m)}'s leave coming up:` : `${nm(m)} has no leave planned${p.start ? ` ${span(p.start, p.end)}` : ''}.`, lines: list.slice(0, 8).map(l => ({ t: span(l.start, l.end), s: `${l.kind}${l.status !== 'approved' ? ` · ${l.status}` : ''}` })),
      acts: [{ kind: 'say', label: 'Log leave', icon: 'sun', text: `@${handle(m)} on leave ` }, { kind: 'go', label: 'Team calendar', icon: 'calendar', path: '/leave' }] };
  }
  const a = p.start ?? now, b = p.end ?? a;
  const days: ISODate[] = []; for (let x = a; x <= b && days.length < 31; x = addDays(x, 1)) if (settings().workingDays.includes(weekday(x))) days.push(x);
  const out = everyone().map(x => ({ m: x, days: days.filter(day => leaveFraction(x.id, day, ctx.leaves) > 0) })).filter(x => x.days.length);
  return {
    text: out.length ? `Away ${span(a, b === a ? undefined : b)}:` : `Nobody is on leave ${span(a, b === a ? undefined : b)}.`,
    lines: out.map(x => ({ t: x.m.name, s: x.days.length === days.length ? (days.length > 1 ? 'all days' : 'off') : x.days.map(day => WEEKDAYS_SHORT[weekday(day)] + ' ' + +day.slice(8)).join(', '), path: `/member/${x.m.id}` })),
    acts: [{ kind: 'go', label: 'Team calendar', icon: 'calendar', path: '/leave' }, { kind: 'go', label: 'Plan coverage', icon: 'shield', path: `/leave/plan/${a}/${b}` }],
  };
}

// ---------------- work from home
function wfh(p: Parsed, m: Member, now: ISODate): Reply {
  const st = settings();
  const all = wfhChanges();
  if (p.swap) {
    const { from, to } = p.swap;
    if (weekStartOf(from, st.weekStart) !== weekStartOf(to, st.weekStart)) return { text: `A swap stays in one week; ${d(from)} and ${d(to)} are in different weeks.`, acts: [{ kind: 'form', label: 'Open the WFH form', icon: 'home', req: { form: 'wfh', memberId: m.id } }] };
    if (!wfhOn(m, from, all).home) return { text: `${d(from)} is not a work-from-home day for ${nm(m)} (usual: ${(m.wfhDays ?? []).map(x => WEEKDAYS_SHORT[x]).join(', ') || 'none'}).`, acts: [{ kind: 'say', label: `WFH on ${d(to)} instead`, text: `@${handle(m)} wfh ${to}`, send: true }, { kind: 'form', label: 'Open the WFH form', icon: 'home', req: { form: 'wfh', memberId: m.id } }] };
    const sid = ulid();
    return {
      text: `Swap ${nm(m)}'s WFH day for that week?`,
      confirm: {
        title: `${m.name}: ${d(from)} → ${d(to)}`, saveLabel: 'Swap', rows: [['In the office', d(from)], ['From home', d(to)], ['After that week', 'usual days again']],
        save: () => apply('Swapped the WFH day', swapChanges(m.id, from, to, sid)),
        edit: { form: 'wfh', memberId: m.id },
      },
      acts: [],
    };
  }
  const start = p.start;
  if (!start) return { text: `Which day${p.flags.office ? ' in the office' : ' from home'}? Add it, e.g. "@${handle(m)} ${p.flags.office ? 'in office' : 'wfh'} tomorrow".`, acts: [
    { kind: 'say', label: 'Today', text: `@${handle(m)} ${p.flags.office ? 'in office' : 'wfh'} today`, send: true },
    { kind: 'say', label: 'Tomorrow', text: `@${handle(m)} ${p.flags.office ? 'in office' : 'wfh'} tomorrow`, send: true },
    { kind: 'form', label: 'Swap, temporary or office (form)', icon: 'home', req: { form: 'wfh', memberId: m.id } },
  ] };
  const end = p.end ?? start;
  if (p.flags.office) return {
    text: `${nm(m)} in the office instead of from home?`,
    confirm: { title: `${m.name}: in the office ${d(start)}`, saveLabel: 'Save', rows: [['Usual WFH that day', wfhOn(m, start, all).home ? 'yes' : 'no (already in the office)']],
      save: () => apply('In the office that day', [{ memberId: m.id, start, end: start, mode: 'office', kind: 'office' }]), edit: { form: 'wfh', memberId: m.id } },
    acts: [],
  };
  return {
    text: `${nm(m)} from home ${span(start, end)}?`,
    confirm: { title: `${m.name}: from home ${span(start, end)}`, saveLabel: 'Save', rows: [['Kind', start === end ? 'one day' : 'temporary stretch'], ['Usual days', (m.wfhDays ?? []).map(x => WEEKDAYS_SHORT[x]).join(', ') || 'none']],
      save: () => apply('Temporary WFH saved', [{ memberId: m.id, start, end, mode: 'home', kind: 'temporary' }]), edit: { form: 'wfh', memberId: m.id } },
    acts: [],
  };
}

async function apply(label: string, list: Record<string, unknown>[]) {
  const res = await run(label, () => app.cmd.apply(label, list.map(n => ({ id: ulid(), type: 'wfh' as const, next: n }))));
  return res.ok ? { ok: true } : { ok: false, problems: res.problems };
}

function wfhQ(p: Parsed, m: Member | undefined, now: ISODate): Reply {
  const st = settings();
  const all = wfhChanges();
  if (m) {
    const ws = weekStartOf(p.start ?? now, st.weekStart);
    const wk = wfhWeek(m, ws, st.workingDays, all).filter(x => x.d.home);
    return { text: `${nm(m)}: usual WFH ${(m.wfhDays ?? []).map(x => WEEKDAYS_SHORT[x]).join(', ') || 'none'}.`, lines: [
      { t: `Week of ${formatDate(ws, { year: false })}`, s: wk.map(x => WEEKDAYS_SHORT[weekday(x.date)] + (x.d.why !== 'usual' ? ` (${x.d.why})` : '')).join(', ') || 'in the office all week' },
      ...upcomingChanges(all, now, m.id).slice(0, 4).map(c => ({ t: c.kind === 'swap' ? 'Swap' : c.kind === 'office' ? 'In the office' : 'Temporary', s: span(c.start, c.end) })),
    ], acts: [{ kind: 'say', label: 'WFH change', icon: 'home', text: `@${handle(m)} wfh ` }, { kind: 'go', label: 'WFH week view', icon: 'home', path: '/leave' }] };
  }
  const a = p.start ?? now, b = p.end ?? a;
  const ctx = coverageCtx();
  const lines: Reply['lines'] = [];
  for (let x = a; x <= b && lines.length < 10; x = addDays(x, 1)) {
    if (!st.workingDays.includes(weekday(x))) continue;
    const away = new Set(everyone().filter(y => leaveFraction(y.id, x, ctx.leaves) >= 1).map(y => y.id));
    const h = homeOn(everyone(), x, all, away);
    lines.push({ t: d(x), s: h.length ? h.map(y => nm(y.member) + (y.why !== 'usual' ? ` (${y.why})` : '')).join(', ') : 'everyone in the office' });
  }
  return { text: lines.length ? 'From home:' : 'No working days in that range.', lines, acts: [{ kind: 'go', label: 'WFH week view', icon: 'home', path: '/leave' }] };
}

// ---------------- lists
function oneOnOnes(now: ISODate, m?: Member): Reply {
  if (m) { const t = oneOnOneTiming(m, allOneOnOnes(), now); return { text: t.last ? `Last 1:1 with ${nm(m)}: ${d(t.last)}; next due ${d(t.dueOn)}.` : `No 1:1 with ${nm(m)} yet.`, acts: [{ kind: 'go', label: `Start 1:1 with ${nm(m)}`, icon: 'chat', path: `/one-on-one/start/${m.id}`, primary: true }] }; }
  const list = byOneOnOneUrgency(team(), allOneOnOnes(), now).filter(x => (!x.timing.last && !x.timing.missed) || x.timing.overdueBy >= -3);
  return {
    text: list.length ? '1:1s due or overdue:' : 'All 1:1s are on track.',
    lines: list.map(x => ({ t: x.member.name, s: !x.timing.last && !x.timing.missed ? 'never met 1:1' : x.timing.missed && x.timing.overdueBy <= 0 ? `missed, moved to ${formatDate(x.timing.dueOn, { year: false })}` : x.timing.overdueBy > 0 ? `overdue by ${plural(x.timing.overdueBy, 'day')}` : x.timing.overdueBy === 0 ? 'due today' : `due ${formatDate(x.timing.dueOn, { year: false })}`, path: `/one-on-one/start/${x.member.id}` })),
    acts: list.slice(0, 3).map(x => ({ kind: 'go', label: `1:1 with ${handle(x.member)}`, icon: 'chat', path: `/one-on-one/start/${x.member.id}` } as Act)),
  };
}

function points(m: Member | undefined, now: ISODate): Reply {
  const list = (m ? pointsOfMember(allPoints(), m.id) : allPoints()).filter(isOpen).sort(sortPoints);
  return {
    text: list.length ? `${plural(list.length, 'open point')}${m ? ` with ${nm(m)}` : ''}:` : `No open points${m ? ` with ${nm(m)}` : ''}.`,
    lines: list.slice(0, 10).map(x => ({ t: x.title, s: [x.due ? `due ${formatDate(x.due, { year: false })}` : '', pointFlag(x, now) === 'overdue' ? 'overdue' : ''].filter(Boolean).join(' · ') || undefined, path: '/points' })),
    acts: [{ kind: 'go', label: 'All open points', icon: 'target', path: '/points' }, ...(m ? [{ kind: 'say', label: 'Add a to-do', icon: 'checklist', text: `@${handle(m)} to-do: ` } as Act] : [])],
  };
}

function goals(m?: Member): Reply {
  if (!m) return { text: 'Goals for the team.', acts: [{ kind: 'go', label: 'Open Goals', icon: 'flag', path: '/goals', primary: true }, { kind: 'go', label: 'New goal', icon: 'plus', path: '/goals/new' }] };
  const g = activeGoals(app.repo.list('goal'), m.id);
  return { text: g.length ? `${nm(m)}'s goals:` : `${nm(m)} has no active goal.`, lines: g.map(x => ({ t: x.title, path: `/goals/${x.id}` })), acts: [{ kind: 'go', label: 'Set a goal', icon: 'flag', path: `/goals/new/${m.id}`, primary: !g.length }] };
}

function bench(now: ISODate): Reply {
  const st = settings();
  const ws = weekStartOf(now, st.weekStart);
  const b = utilization(team(), ws, allocCtx()).bench;
  return { text: b.length ? `On the bench this week (under 20% allocated): ${b.map(nm).join(', ')}.` : 'Nobody is on the bench this week.', acts: [{ kind: 'go', label: 'Open Allocation', icon: 'grid', path: '/allocation' }, ...b.slice(0, 3).map(x => ({ kind: 'go', label: `${handle(x)}'s allocation`, icon: 'grid', path: `/allocation/member/${x.id}` } as Act))] };
}

function risks(): Reply {
  const lines: Reply['lines'] = [];
  for (const m of team()) {
    const last = allOneOnOnes().filter(o => o.withMemberId === m.id && o.status === 'done').sort((a, b) => b.date.localeCompare(a.date))[0];
    for (const c of last?.projects ?? []) if (c.health === 'risk' || c.health === 'concern') lines.push({ t: `${projectName(c.projectId)} · ${nm(m)}`, s: `${PROJECT_HEALTH_LABELS[c.health]} (1:1 ${formatDate(last.date, { year: false })})${c.note ? ` · ${c.note}` : ''}`, path: `/one-on-one/${last.id}` });
  }
  lines.sort((a, b) => (a.s!.startsWith('At risk') ? 0 : 1) - (b.s!.startsWith('At risk') ? 0 : 1));
  return { text: lines.length ? 'From the latest 1:1s:' : 'No project flagged at risk or with concerns in the latest 1:1s.', lines, acts: [] };
}

function birthdays(now: ISODate): Reply {
  const lines: Reply['lines'] = [];
  const y = +now.slice(0, 4);
  const next = (mmdd: string) => { let dd = `${y}-${mmdd}`; if (dd < now) dd = `${y + 1}-${mmdd}`; return dd; };
  for (const m of team()) {
    if (m.personal.birthdayMMDD) { const dd = next(m.personal.birthdayMMDD); if (dd <= addDays(now, 45)) lines.push({ t: `${m.name}: birthday`, s: d(dd) }); }
    if (m.joinedCompanyOn) { const dd = next(m.joinedCompanyOn.slice(5)); const yrs = +dd.slice(0, 4) - +m.joinedCompanyOn.slice(0, 4); if (yrs > 0 && dd <= addDays(now, 45)) lines.push({ t: `${m.name}: ${plural(yrs, 'year')} in the company`, s: d(dd) }); }
  }
  lines.sort((a, b) => a.s!.localeCompare(b.s!));
  return { text: lines.length ? 'In the next 45 days:' : 'No birthdays or work anniversaries in the next 45 days.', lines, acts: [{ kind: 'go', label: 'Team events', icon: 'users', path: '/events' }] };
}

function linksOf(m: Member): Reply {
  const l = m.links ?? [];
  return { text: l.length ? `${nm(m)}'s links:` : `${nm(m)} has no links yet.`, acts: [...l.map(link => ({ kind: 'link', link } as Act)), { kind: 'go', label: l.length ? 'Edit links' : 'Add links', icon: 'link', path: `/member/${m.id}/edit` }] };
}

export const meId = () => me()?.id;
