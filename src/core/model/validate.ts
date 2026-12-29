// Normalise and validate records before they are stored (commands, imports and sync all pass through here).
// normalise() fills defaults and trims; validate() returns human-readable problems (empty = fine).
import { DEFAULTS, MEMBER_COLOURS } from '../../config';
import { isValidISODate, isValidMMDD } from '../dates';
import { ulid } from '../ids';
import type {
  Allocation, AnyRecord, AssessSource, Opportunity, Report, Objective, TeamKeyResult, Reminder, AiExchange, AiSuggestion, TeamEvent, BuddyPair, TeamIdea, LeadAssessment, Scenario, WfhChange, LinkGroup, LinkItem, AutoMetric, CheckIn, Goal, KeyResult, LearningItem, LearningLog, LearningTopic, Skill, SkillAssessment, SkillLevel, ConnectorConfig, DutyDay, Leave, TimesheetCheck, HolidayCalendar, ImportBatch, ImportMapping, Project, Workload, LeadReflection, Member, Note, NudgeState, OneOnOne, OpenPoint, PersonalItem, PointOwner, Pulse, Scale5, Settings, Stakeholder, Win,
} from './types';

const str = (v: unknown, max = 200): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const optStr = (v: unknown, max = 200): string | undefined => str(v, max) || undefined;
const optDate = (v: unknown): string | undefined => (isValidISODate(v) ? v : undefined);
const list = (v: unknown, max = 50): string[] =>
  Array.isArray(v) ? [...new Set(v.map(x => str(x, 80)).filter(Boolean))].slice(0, max) : [];

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  const first = words[0][0], last = words.length > 1 ? words[words.length - 1][0] : (words[0][1] ?? '');
  return (first + last).toUpperCase();
}

export function defaultShortName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? '';
}

function personalItems(v: unknown): PersonalItem[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((x: any) => ({
      id: str(x?.id, 40) || cryptoId(),
      text: str(x?.text, 200),
      lastAskedOn: optDate(x?.lastAskedOn),
      updates: Array.isArray(x?.updates)
        ? x.updates.filter((u: any) => isValidISODate(u?.on) && str(u?.text, 500)).map((u: any) => ({ on: u.on, text: str(u.text, 500) }))
        : [],
    }))
    .filter(x => x.text)
    .slice(0, 30);
}
const cryptoId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('');

export function pickColour(used: string[]): string {
  const count = new Map(MEMBER_COLOURS.map(c => [c, 0]));
  for (const c of used) if (count.has(c)) count.set(c, count.get(c)! + 1);
  return [...count.entries()].sort((a, b) => a[1] - b[1])[0][0];
}

type Fields<T> = Omit<T, 'id' | 'type' | 'createdAt' | 'updatedAt' | 'rev' | 'deletedAt' | 'dev' | 'src'>;

export function normaliseMember(r: Partial<Member>): Fields<Member> {
  const name = str(r.name, 80);
  const hpd = Number(r.hoursPerDay);
  const cadence = Math.round(Number(r.oneOnOneCadenceDays));
  return {
    name,
    shortName: str(r.shortName, 30) || defaultShortName(name),
    aliases: list(r.aliases),
    role: optStr(r.role, 80),
    level: optStr(r.level, 40),
    track: str(r.track, 40) || 'new-to-sap',
    location: optStr(r.location, 80),
    holidayCalendarId: optStr(r.holidayCalendarId, 40),
    hoursPerDay: Number.isFinite(hpd) && hpd > 0 ? hpd : undefined,
    links: Array.isArray(r.links) && r.links.length ? normaliseLinks(r.links) : undefined,
    wfhDays: Array.isArray(r.wfhDays) && r.wfhDays.length ? [...new Set(r.wfhDays.map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : undefined,
    joinedCompanyOn: optDate(r.joinedCompanyOn),
    joinedTeamOn: optDate(r.joinedTeamOn),
    sapSince: optDate(r.sapSince),
    employeeId: optStr(r.employeeId, 40),
    email: optStr(r.email, 120),
    oneOnOneCadenceDays: Number.isFinite(cadence) && cadence > 0 ? cadence : DEFAULTS.oneOnOneCadenceDays,
    colour: str(r.colour, 20) || MEMBER_COLOURS[0],
    tags: list(r.tags),
    isMe: r.isMe ? true : undefined,
    status: r.status === 'archived' ? 'archived' : 'active',
    archivedOn: r.status === 'archived' ? optDate(r.archivedOn) : undefined,
    readiness: r.readiness && typeof r.readiness === 'object' ? r.readiness : {},
    personal: {
      hobbies: personalItems(r.personal?.hobbies),
      goals: personalItems(r.personal?.goals),
      birthdayMMDD: isValidMMDD(r.personal?.birthdayMMDD) ? r.personal!.birthdayMMDD : undefined,
      recognition: (['public', 'private', 'written'] as const).find(x => x === r.personal?.recognition),
      notes: optStr(r.personal?.notes, 2000),
    },
    notes: optStr(r.notes, 4000),
  };
}

export function validateMember(m: Fields<Member>): string[] {
  const e: string[] = [];
  if (!m.name) e.push('Name is required.');
  if (m.hoursPerDay !== undefined && !(m.hoursPerDay > 0 && m.hoursPerDay <= 24)) e.push('Hours per day must be between 1 and 24.');
  if (!(m.oneOnOneCadenceDays >= 1 && m.oneOnOneCadenceDays <= 120)) e.push('1:1 cadence must be between 1 and 120 days.');
  if (m.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m.email)) e.push('Email does not look right.');
  if (m.joinedTeamOn && m.joinedCompanyOn && m.joinedTeamOn < m.joinedCompanyOn) e.push('Joined the team before joining the company?');
  return e;
}

export function normaliseStakeholder(r: Partial<Stakeholder>): Fields<Stakeholder> {
  const relations = ['manager', 'leadership', 'pm', 'staffing', 'client', 'other'] as const;
  return {
    name: str(r.name, 80),
    role: optStr(r.role, 80),
    relation: relations.find(x => x === r.relation) ?? 'manager',
    email: optStr(r.email, 120),
    notes: optStr(r.notes, 4000),
    status: r.status === 'archived' ? 'archived' : 'active',
  };
}
export function validateStakeholder(s: Fields<Stakeholder>): string[] {
  const e: string[] = [];
  if (!s.name) e.push('Name is required.');
  if (s.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.email)) e.push('Email does not look right.');
  return e;
}

export function normaliseCalendar(r: Partial<HolidayCalendar>): Fields<HolidayCalendar> {
  const byDate = new Map<string, { date: string; name: string; optional?: boolean }>();
  for (const h of Array.isArray(r.holidays) ? r.holidays : []) {
    if (!isValidISODate(h?.date)) continue;
    byDate.set(h.date, { date: h.date, name: str(h.name, 80) || 'Holiday', optional: h.optional ? true : undefined });
  }
  const peaks = (Array.isArray(r.peaks) ? r.peaks : [])
    .filter(p => isValidISODate(p?.start) && isValidISODate(p?.end) && p.start <= p.end)
    .map(p => ({ name: str(p.name, 80) || 'Peak period', start: p.start, end: p.end }));
  return {
    name: str(r.name, 80),
    location: optStr(r.location, 80),
    holidays: [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)),
    peaks,
  };
}
export function validateCalendar(c: Fields<HolidayCalendar>): string[] {
  return c.name ? [] : ['Calendar name is required.'];
}

export function normaliseSettings(r: Partial<Settings>): Fields<Settings> {
  const days = Array.isArray(r.workingDays)
    ? [...new Set(r.workingDays.map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort()
    : DEFAULTS.workingDays;
  const hpd = Number(r.hoursPerDay);
  return {
    teamName: str(r.teamName, 80),
    workingDays: days,
    hoursPerDay: Number.isFinite(hpd) && hpd > 0 ? hpd : DEFAULTS.hoursPerDay,
    weekStart: r.weekStart === 0 || r.weekStart === 6 ? r.weekStart : 1,
    defaultCalendarId: optStr(r.defaultCalendarId, 40),
    setupDone: !!r.setupDone,
    countMeInMetrics: !!r.countMeInMetrics,
    coverageMinPct: num(r.coverageMinPct, 0, 100),
    monthEndRule: r.monthEndRule === 'last-calendar' ? 'last-calendar' : r.monthEndRule === 'last-working' ? 'last-working' : undefined,
    timesheetHour: num(r.timesheetHour, 0, 23),
    timesheetDeadline: optStr(r.timesheetDeadline, 40),
    learningHoursTarget: num(r.learningHoursTarget, 0, 40),
    rotaWeeks: num(r.rotaWeeks, 1, 26),
    first90: r.first90 && typeof r.first90 === 'object' ? Object.fromEntries(Object.entries(r.first90).filter(([k, v]) => /^[a-z0-9-]{1,30}$/.test(k) && v === true).slice(0, 30)) as Record<string, boolean> : undefined,
    first90Hidden: r.first90Hidden === true ? true : undefined,
    benchLearningHours: num(r.benchLearningHours, 0, 40),
  };
}
export function validateSettings(s: Fields<Settings>): string[] {
  const e: string[] = [];
  if (!s.workingDays.length) e.push('Pick at least one working day.');
  if (!(s.hoursPerDay > 0 && s.hoursPerDay <= 24)) e.push('Hours per day must be between 1 and 24.');
  return e;
}

// ---- M1 records
const scale = (v: unknown): Scale5 | undefined => { const n = Number(v); return Number.isInteger(n) && n >= 1 && n <= 5 ? (n as Scale5) : undefined; };
const ids = (v: unknown, max = 50): string[] => (Array.isArray(v) ? [...new Set(v.filter(x => typeof x === 'string' && x.length <= 64))].slice(0, max) : []);
const oneOf = <T extends string>(v: unknown, all: readonly T[], dflt: T): T => (all.includes(v as T) ? (v as T) : dflt);

export function normaliseOneOnOne(r: Partial<OneOnOne>): Fields<OneOnOne> {
  const p: Partial<Pulse> = r.pulse ?? {};
  const hours = Number(p.actualHours);
  const minutes = Math.round(Number(r.minutes));
  return {
    withMemberId: optStr(r.withMemberId, 64),
    withStakeholderId: optStr(r.withStakeholderId, 64),
    date: optDate(r.date) ?? '',
    startedAt: optStr(r.startedAt, 40),
    minutes: Number.isFinite(minutes) && minutes > 0 ? Math.min(minutes, 600) : undefined,
    status: r.status === 'done' ? 'done' : r.status === 'missed' ? 'missed' : 'draft',
    missedBy: r.status === 'missed' ? oneOf(r.missedBy, ['member', 'me', 'both', 'other'] as const, 'other') : undefined,
    pulse: { mood: scale(p.mood), workload: scale(p.workload), stress: scale(p.stress), actualHours: Number.isFinite(hours) && hours >= 0 && hours <= 120 && p.actualHours !== undefined ? hours : undefined },
    notes: typeof r.notes === 'string' ? r.notes.slice(0, 20000) : '',
    createdIds: ids(r.createdIds, 200),
    closedIds: ids(r.closedIds, 200),
    nextDate: optDate(r.nextDate),
    summary: optStr(r.summary, 2000),
    projects: Array.isArray(r.projects) && r.projects.length ? r.projects.slice(0, 40)
      .map(p => ({ projectId: str(p?.projectId, 64), health: (['good', 'concern', 'risk'] as const).find(h => h === p?.health), note: optStr(p?.note, 4000) }))
      .filter(p => p.projectId && (p.health || p.note)) : undefined,
  };
}
export function validateOneOnOne(o: Fields<OneOnOne>): string[] {
  const e: string[] = [];
  if (!o.withMemberId && !o.withStakeholderId) e.push('A 1:1 needs a person.');
  if (!o.date) e.push('Date is required.');
  if (o.nextDate && o.date && o.nextDate < o.date) e.push('The next 1:1 cannot be before this one.');
  return e;
}

const WIN_CATS = ['learning', 'delivery', 'helping', 'initiative', 'feedback', 'certification', 'behaviour', 'other'] as const;
export function normaliseWin(r: Partial<Win>): Fields<Win> {
  const size = oneOf(r.size, ['small', 'medium', 'big'] as const, 'small');
  return {
    memberIds: ids(r.memberIds, 30),
    date: optDate(r.date) ?? '',
    title: str(r.title, 160),
    detail: optStr(r.detail, 2000),
    link: optStr(r.link, 500),
    size,
    category: oneOf(r.category, WIN_CATS, 'other'),
    inReport: typeof r.inReport === 'boolean' ? r.inReport : size !== 'small',
    sharedWithMember: !!r.sharedWithMember,
    goalId: optStr(r.goalId, 64),
  };
}
export function validateWin(w: Fields<Win>): string[] {
  const e: string[] = [];
  if (!w.title) e.push('What was the win?');
  if (!w.memberIds.length) e.push('Pick who it is for.');
  if (!w.date) e.push('Date is required.');
  if (w.link && !/^https?:\/\//i.test(w.link)) e.push('Link must start with http:// or https://');
  return e;
}

function owner(v: any): PointOwner {
  if (v?.kind === 'member' && typeof v.id === 'string') return { kind: 'member', id: v.id };
  if (v?.kind === 'stakeholder' && typeof v.id === 'string') return { kind: 'stakeholder', id: v.id };
  return { kind: 'me' };
}
export function normaliseOpenPoint(r: Partial<OpenPoint>): Fields<OpenPoint> {
  const status = oneOf(r.status, ['open', 'waiting', 'done', 'dropped'] as const, 'open');
  const closed = status === 'done' || status === 'dropped';
  return {
    title: str(r.title, 200),
    detail: optStr(r.detail, 4000),
    owner: owner(r.owner),
    audience: oneOf(r.audience, ['team', 'manager', 'member', 'private'] as const, 'team'),
    memberIds: ids(r.memberIds, 30),
    due: optDate(r.due),
    priority: r.priority === 'high' ? 'high' : 'normal',
    status,
    source: oneOf(r.source, ['oneOnOne', 'managerOneOnOne', 'meeting', 'self', 'ai'] as const, 'self'),
    sourceId: optStr(r.sourceId, 64),
    followedUpOn: optDate(r.followedUpOn),
    closedOn: closed ? optDate(r.closedOn) : undefined,
    resolution: optStr(r.resolution, 1000),
    inReport: r.inReport === true ? true : undefined,
    delegation: r.delegation && typeof r.delegation.to === 'string' && r.delegation.to && [1, 2, 3, 4, 5].includes(Number(r.delegation.level))
      ? { level: Number(r.delegation.level) as 1 | 2 | 3 | 4 | 5, to: str(r.delegation.to, 64), on: optDate(r.delegation.on) ?? new Date().toISOString().slice(0, 10) } : undefined,
  };
}
export function validateOpenPoint(p: Fields<OpenPoint>): string[] {
  return p.title ? [] : ['What is the point about?'];
}

export function normaliseNote(r: Partial<Note>): Fields<Note> {
  return {
    memberIds: ids(r.memberIds, 30),
    date: optDate(r.date) ?? '',
    text: typeof r.text === 'string' ? r.text.trim().slice(0, 8000) : '',
    forOneOnOne: !!r.forOneOnOne,
    discussedIn: optStr(r.discussedIn, 64),
  };
}
export function validateNote(n: Fields<Note>): string[] {
  const e: string[] = [];
  if (!n.text) e.push('The note is empty.');
  if (!n.date) e.push('Date is required.');
  if (n.forOneOnOne && !n.memberIds.length) e.push('Pick whose 1:1 it is for.');
  return e;
}

export function normaliseReflection(r: Partial<LeadReflection>): Fields<LeadReflection> {
  const habits: Record<string, boolean> = {};
  if (r.habits && typeof r.habits === 'object') for (const [k, v] of Object.entries(r.habits)) if (typeof v === 'boolean' && k.length <= 40) habits[k] = v;
  return {
    weekStart: optDate(r.weekStart) ?? '',
    wentWell: typeof r.wentWell === 'string' ? r.wentWell.slice(0, 4000) : '',
    avoided: typeof r.avoided === 'string' ? r.avoided.slice(0, 4000) : '',
    nextWeek: typeof r.nextWeek === 'string' ? r.nextWeek.slice(0, 4000) : '',
    energy: scale(r.energy),
    habits,
    mindsetTried: !!r.mindsetTried,
    done: !!r.done,
  };
}
export function validateReflection(r: Fields<LeadReflection>): string[] { return r.weekStart ? [] : ['Week is required.']; }

export function normaliseNudgeState(r: Partial<NudgeState>): Fields<NudgeState> {
  return { key: str(r.key, 120), snoozedUntil: optDate(r.snoozedUntil), dismissedOn: optDate(r.dismissedOn), reason: optStr(r.reason, 200) };
}

// ---- M3 records
const num = (v: unknown, min: number, max: number): number | undefined => {
  if (v === undefined || v === null || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? Math.round(n * 100) / 100 : undefined;
};
const KINDS = ['billable', 'internal', 'presales', 'bench'] as const;
export function normaliseProject(r: Partial<Project>): Fields<Project> {
  return {
    name: str(r.name, 120), code: optStr(r.code, 40), client: optStr(r.client, 80),
    kind: oneOf(r.kind, KINDS, 'billable'), start: optDate(r.start), end: optDate(r.end),
    status: r.status === 'closed' ? 'closed' : 'active', aliases: list(r.aliases, 20),
  };
}
export function validateProject(p: Fields<Project>): string[] {
  const e: string[] = [];
  if (!p.name) e.push('Project name is required.');
  if (p.start && p.end && p.end < p.start) e.push('The project cannot end before it starts.');
  return e;
}

export function normaliseAllocation(r: Partial<Allocation>): Fields<Allocation> {
  return {
    memberId: str(r.memberId, 64), projectId: str(r.projectId, 64),
    start: optDate(r.start) ?? '', end: optDate(r.end) ?? '',
    percent: num(r.percent, 0, 300), hoursPerWeek: num(r.hoursPerWeek, 0, 120),
    layer: oneOf(r.layer, ['smartsheet', 'manual', 'plan'] as const, 'manual'),
    confidence: r.confidence === 'tentative' ? 'tentative' : 'confirmed',
    batchId: optStr(r.batchId, 64), role: optStr(r.role, 80), note: optStr(r.note, 500), scenarioId: optStr(r.scenarioId, 64),
  };
}
/** A web address as typed → a safe one ("intranet.example.com/x" gets https://), or '' if not allowed. */
export function cleanUrl(raw: unknown): string {
  let u = typeof raw === 'string' ? raw.trim() : '';
  if (!u) return '';
  if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = (/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(u) ? 'mailto:' : 'https://') + u;
  try {
    const p = new URL(u);
    if (!['http:', 'https:', 'mailto:', 'tel:'].includes(p.protocol)) return '';
    if ((p.protocol === 'http:' || p.protocol === 'https:') && !p.hostname) return '';
    return u.slice(0, 2000);
  } catch { return ''; }
}
export const linkLabel = (l: { label?: string; url: string }) => l.label?.trim() || l.url.replace(/^(https?:\/\/|mailto:|tel:)/, '').replace(/\/$/, '');
/** Links as stored: each with an id, a safe address and a label; rows with no usable address are dropped. */
export function normaliseLinks(r: unknown): LinkItem[] {
  if (!Array.isArray(r)) return [];
  return r.slice(0, 100).map((l: any) => ({ id: str(l?.id, 64) || ulid(), label: str(l?.label, 80), url: cleanUrl(l?.url), ...(l?.fav === true ? { fav: true } : {}) })).filter(l => l.url);
}
export function normaliseLinkGroup(r: Partial<LinkGroup>): Fields<LinkGroup> {
  const order = Number(r.order);
  return { name: str(r.name, 40), order: Number.isFinite(order) ? order : 0, links: normaliseLinks(r.links) };
}
export function validateLinkGroup(g: Fields<LinkGroup>): string[] { return g.name ? [] : ['Give the group a name.']; }

export function normaliseWfh(r: Partial<WfhChange>): Fields<WfhChange> {
  const start = optDate(r.start) ?? '';
  return { memberId: str(r.memberId, 64), start, end: optDate(r.end) ?? start, mode: r.mode === 'office' ? 'office' : 'home',
    kind: oneOf(r.kind, ['swap', 'temporary', 'office'] as const, 'temporary'), swapId: optStr(r.swapId, 64), note: optStr(r.note, 300) };
}
export function validateWfh(w: Fields<WfhChange>): string[] {
  const e: string[] = [];
  if (!w.memberId) e.push('Pick who.');
  if (!w.start) e.push('Pick the date.');
  else if (w.end < w.start) e.push('The last day cannot be before the first.');
  else if (daysBetweenISO(w.start, w.end) > 366) e.push('Longer than a year: change their usual days instead.');
  return e;
}
export function normaliseScenario(r: Partial<Scenario>): Fields<Scenario> {
  return { name: str(r.name, 120), note: optStr(r.note, 2000), hiddenIds: ids(r.hiddenIds, 2000), status: r.status === 'applied' ? 'applied' : 'open', appliedOn: optDate(r.appliedOn) };
}
export const validateScenario = (s: Fields<Scenario>) => (s.name ? [] : ['Name the scenario.']);
export function validateAllocation(a: Fields<Allocation>): string[] {
  const e: string[] = [];
  if (!a.memberId) e.push('Pick a member.');
  if (!a.projectId) e.push('Pick a project.');
  if (!a.start || !a.end) e.push('Start and end dates are required.');
  else if (a.end < a.start) e.push('The end date cannot be before the start.');
  if (a.percent === undefined && a.hoursPerWeek === undefined) e.push('Give a % of time or hours per week.');
  return e;
}

export function normaliseImportBatch(r: Partial<ImportBatch>): Fields<ImportBatch> {
  const d: any = r.diff ?? {};
  const n = (v: unknown) => Math.max(0, Math.round(Number(v)) || 0);
  return {
    connector: str(r.connector, 40), fileName: optStr(r.fileName, 200), at: str(r.at, 40), rows: n(r.rows),
    window: { from: optDate(r.window?.from) ?? '', to: optDate(r.window?.to) ?? '' },
    memberIds: ids(r.memberIds, 200),
    diff: { added: n(d.added), changed: n(d.changed), removed: n(d.removed), unchanged: n(d.unchanged) },
    createdIds: ids(r.createdIds, 5000),
    replaced: (Array.isArray(r.replaced) ? r.replaced : []).filter(x => typeof x?.id === 'string' && x.fields && typeof x.fields === 'object').slice(0, 5000),
    projectIds: ids(r.projectIds, 500),
    undoneAt: optStr(r.undoneAt, 40),
  };
}

export function normaliseWorkload(r: Partial<Workload>): Fields<Workload> {
  return {
    memberId: str(r.memberId, 64), weekStart: optDate(r.weekStart) ?? '',
    actualHours: num(r.actualHours, 0, 120), overtimeHours: num(r.overtimeHours, 0, 80),
    load: scale(r.load), stress: scale(r.stress),
    source: oneOf(r.source, ['oneOnOne', 'timesheet', 'manual'] as const, 'manual'), note: optStr(r.note, 500),
  };
}
export function validateWorkload(w: Fields<Workload>): string[] {
  const e: string[] = [];
  if (!w.memberId) e.push('Pick a member.');
  if (!w.weekStart) e.push('Week is required.');
  if (w.actualHours === undefined && w.load === undefined && w.stress === undefined) e.push('Enter hours, load or stress.');
  return e;
}

function normaliseMapping(m: any): ImportMapping | undefined {
  if (!m || typeof m !== 'object' || !str(m.member, 120) || !str(m.project, 120)) return undefined;
  const o = (k: string) => optStr(m[k], 120);
  return {
    layout: m.layout === 'weeks' ? 'weeks' : 'range', member: str(m.member, 120), project: str(m.project, 120),
    start: o('start'), end: o('end'), percent: o('percent'), hours: o('hours'), client: o('client'), code: o('code'),
    status: o('status'), role: o('role'), weekValue: m.weekValue === 'hours' ? 'hours' : 'percent', dateOrder: m.dateOrder === 'MDY' ? 'MDY' : 'DMY',
  };
}
export function normaliseConnectorConfig(r: Partial<ConnectorConfig>): Fields<ConnectorConfig> {
  return { connector: str(r.connector, 40), mapping: normaliseMapping(r.mapping), ignoredNames: list(r.ignoredNames, 200) };
}

// ---- M4 records
export function normaliseLeave(r: Partial<Leave>): Fields<Leave> {
  const start = optDate(r.start) ?? '';
  const end = optDate(r.end) ?? start;
  const oneDay = start && start === end;
  return {
    memberId: str(r.memberId, 64), kind: oneOf(r.kind, ['planned', 'sick', 'comp-off', 'other'] as const, 'planned'),
    start, end,
    // a one-day leave is a half day when either flag is set; keep one flag for it
    halfStart: r.halfStart || (oneDay && r.halfEnd) ? true : undefined,
    halfEnd: !oneDay && r.halfEnd ? true : undefined,
    status: oneOf(r.status, ['planned', 'approved', 'taken', 'cancelled'] as const, 'approved'),
    note: optStr(r.note, 300),
  };
}
export function validateLeave(l: Fields<Leave>): string[] {
  const e: string[] = [];
  if (!l.memberId) e.push('Pick a member.');
  if (!l.start) e.push('Pick the first day.');
  else if (l.end < l.start) e.push('The last day cannot be before the first.');
  else if (l.start && daysBetweenISO(l.start, l.end) > 366) e.push('Leave longer than a year: split it.');
  return e;
}
const daysBetweenISO = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

const names = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string').map(x => x.trim().slice(0, 80)).filter(Boolean))].slice(0, 20) : []);
export function normaliseDutyDay(r: Partial<DutyDay>): Fields<DutyDay> {
  const others = names(r.others);
  const byProject = (Array.isArray(r.byProject) ? r.byProject : []).map((b: any) => ({ projectId: str(b?.projectId, 64), memberIds: ids(b?.memberIds, 50), others: names(b?.others), tentative: b?.tentative === true ? true : undefined }))
    .filter(b => b.projectId && (b.memberIds.length || b.others.length)).slice(0, 50);
  return { date: optDate(r.date) ?? '', memberIds: ids(r.memberIds, 50), others: others.length ? others : undefined, byProject: byProject.length ? byProject : undefined, note: optStr(r.note, 300) };
}
export function normaliseTimesheetCheck(r: Partial<TimesheetCheck>): Fields<TimesheetCheck> {
  const kinds = Array.isArray(r.kinds) ? [...new Set(r.kinds.filter(k => k === 'weekly' || k === 'month-end'))] : [];
  return {
    memberId: str(r.memberId, 64), due: optDate(r.due) ?? '', kinds: kinds.length ? kinds : ['weekly'],
    status: oneOf(r.status, ['submitted', 'late', 'missing', 'excused'] as const, 'missing'), checkedAt: str(r.checkedAt, 40),
  };
}

// ---- M5 records
const level = (v: unknown): SkillLevel | undefined => { const n = Number(v); return v !== undefined && v !== null && v !== '' && Number.isInteger(n) && n >= 0 && n <= 4 ? (n as SkillLevel) : undefined; };
const urlOrUndef = (v: unknown) => optStr(v, 500);
const isUrl = (u: string | undefined) => !u || /^https?:\/\//i.test(u);
const GOAL_CATS = ['project-readiness', 'skill', 'certification', 'visibility', 'delivery', 'personal', 'lead'] as const;
const AUTO = ['learning-hours', 'skill-level', 'cert-passed', 'items-done', 'wins'] as const;

function keyResult(x: any): KeyResult | null {
  const metric = str(x?.metric, 160);
  if (!metric) return null;
  const unit = oneOf(x?.unit, ['%', 'hours', 'count', 'level', 'bool'] as const, 'count');
  const n = (v: unknown, d: number) => { const k = Number(v); return Number.isFinite(k) ? Math.round(k * 100) / 100 : d; };
  const bool = unit === 'bool';
  const auto = AUTO.includes(x?.auto?.metric) ? { metric: x.auto.metric as AutoMetric, skillId: optStr(x.auto.skillId, 64), itemId: optStr(x.auto.itemId, 64) } : undefined;
  return {
    id: str(x?.id, 40) || cryptoId(), metric, unit,
    baseline: bool ? 0 : n(x?.baseline, 0), target: bool ? 1 : n(x?.target, 0), current: bool ? (Number(x?.current) ? 1 : 0) : n(x?.current, n(x?.baseline, 0)),
    direction: x?.direction === 'down' ? 'down' : 'up', auto,
  };
}
function checkIn(x: any): CheckIn | null {
  if (!isValidISODate(x?.on)) return null;
  const values: Record<string, number> = {};
  if (x.values && typeof x.values === 'object') for (const [k, v] of Object.entries(x.values)) { const n = Number(v); if (Number.isFinite(n) && k.length <= 40) values[k] = Math.round(n * 100) / 100; }
  return { on: x.on, values, confidence: scale(x.confidence), note: optStr(x.note, 1000) };
}
export function normaliseGoal(r: Partial<Goal>): Fields<Goal> {
  const status = oneOf(r.status, ['draft', 'active', 'achieved', 'missed', 'dropped'] as const, 'draft');
  return {
    memberId: str(r.memberId, 64), title: str(r.title, 200), why: optStr(r.why, 1000),
    category: oneOf(r.category, GOAL_CATS, 'skill'), start: optDate(r.start) ?? '', due: optDate(r.due) ?? '', status,
    keyResults: (Array.isArray(r.keyResults) ? r.keyResults : []).map(keyResult).filter((k): k is KeyResult => !!k).slice(0, 4),
    checkIns: (Array.isArray(r.checkIns) ? r.checkIns : []).map(checkIn).filter((c): c is CheckIn => !!c).sort((a, b) => a.on.localeCompare(b.on)).slice(-200),
    skillIds: ids(r.skillIds, 20),
    closedOn: status === 'achieved' || status === 'missed' || status === 'dropped' ? optDate(r.closedOn) : undefined,
  };
}
export function validateGoal(g: Fields<Goal>): string[] {
  const e: string[] = [];
  if (!g.memberId) e.push('Pick whose goal it is.');
  if (!g.title) e.push('What is the goal?');
  if (!g.start || !g.due) e.push('Start and due dates are required.');
  else if (g.due <= g.start) e.push('The due date must be after the start.');
  if (g.status !== 'draft' && !g.keyResults.length) e.push('Add at least one key result: a goal must be measurable.');
  for (const k of g.keyResults) if (k.unit !== 'bool' && !k.auto && k.target === k.baseline) e.push(`"${k.metric}": the target must differ from the starting value.`);
  return e;
}

export function normaliseSkill(r: Partial<Skill>): Fields<Skill> {
  return { name: str(r.name, 80), category: str(r.category, 60) || 'Other', description: optStr(r.description, 500), pack: optStr(r.pack, 40) };
}
export function validateSkill(s: Fields<Skill>): string[] { return s.name ? [] : ['Skill name is required.']; }

export function normaliseAssessment(r: Partial<SkillAssessment>): Fields<SkillAssessment> {
  const src = (v: unknown): AssessSource => oneOf(v, ['self', 'lead', 'evidence'] as const, 'lead');
  const history = (Array.isArray(r.history) ? r.history : [])
    .filter(h => isValidISODate(h?.on) && level(h?.level) !== undefined)
    .map(h => ({ on: h.on, level: level(h.level)!, source: src(h.source) }))
    .sort((a, b) => a.on.localeCompare(b.on)).slice(-50);
  return {
    memberId: str(r.memberId, 64), skillId: str(r.skillId, 64), level: level(r.level) ?? 0, target: level(r.target),
    targetBy: optDate(r.targetBy), assessedOn: optDate(r.assessedOn) ?? '', source: src(r.source), history,
  };
}
export function validateAssessment(a: Fields<SkillAssessment>): string[] {
  const e: string[] = [];
  if (!a.memberId || !a.skillId) e.push('Pick a member and a skill.');
  if (!a.assessedOn) e.push('Date is required.');
  return e;
}

const LEARN_KINDS = ['course', 'certification', 'hands-on', 'reading', 'session-given', 'session-attended', 'mentoring'] as const;
export function normaliseLearningItem(r: Partial<LearningItem>): Fields<LearningItem> {
  const status = oneOf(r.status, ['planned', 'in-progress', 'done', 'dropped'] as const, 'planned');
  const kind = oneOf(r.kind, LEARN_KINDS, 'course');
  const c: any = r.cert ?? {};
  const cert = kind === 'certification' ? {
    examDate: optDate(c.examDate), result: c.result === 'pass' || c.result === 'fail' ? c.result as 'pass' | 'fail' : undefined,
    resultOn: optDate(c.resultOn), credentialUrl: urlOrUndef(c.credentialUrl),
  } : undefined;
  const ord = Number(r.order);
  return {
    memberId: str(r.memberId, 64), title: str(r.title, 200), topicId: optStr(r.topicId, 64), kind, provider: optStr(r.provider, 80), url: urlOrUndef(r.url),
    skillIds: ids(r.skillIds, 20), goalId: optStr(r.goalId, 64), path: optStr(r.path, 80),
    order: Number.isFinite(ord) && r.order !== undefined ? Math.round(ord) : undefined, plannedHours: num(r.plannedHours, 0, 1000),
    status, start: optDate(r.start), due: optDate(r.due), doneOn: status === 'done' ? optDate(r.doneOn) : undefined,
    evidenceUrl: urlOrUndef(r.evidenceUrl), cert, note: optStr(r.note, 2000),
  };
}
export function normaliseLearningTopic(r: Partial<LearningTopic>): Fields<LearningTopic> {
  return {
    title: str(r.title, 200), order: num(r.order, 0, 99999), area: optStr(r.area, 60), kind: oneOf(r.kind, LEARN_KINDS, 'course'), source: optStr(r.source, 80),
    links: normaliseLinks(r.links).map(({ fav: _f, ...l }) => l), hours: num(r.hours, 0, 1000), skillIds: ids(r.skillIds, 20), note: optStr(r.note, 4000),
  };
}
export function validateLearningTopic(t: Fields<LearningTopic>): string[] { return t.title ? [] : ['Give the topic a name.']; }

export function validateLearningItem(i: Fields<LearningItem>): string[] {
  const e: string[] = [];
  if (!i.memberId) e.push('Pick a member.');
  if (!i.title) e.push('What is it?');
  if (i.start && i.due && i.due < i.start) e.push('The due date cannot be before the start.');
  if (!isUrl(i.url) || !isUrl(i.evidenceUrl) || !isUrl(i.cert?.credentialUrl)) e.push('Links must start with http:// or https://');
  return e;
}

export function normaliseLearningLog(r: Partial<LearningLog>): Fields<LearningLog> {
  return { memberId: str(r.memberId, 64), on: optDate(r.on) ?? '', hours: num(r.hours, 0, 24) ?? 0, itemId: optStr(r.itemId, 64), note: optStr(r.note, 500) };
}
export function validateLearningLog(l: Fields<LearningLog>): string[] {
  const e: string[] = [];
  if (!l.memberId) e.push('Pick a member.');
  if (!l.on) e.push('Date is required.');
  if (!(l.hours > 0)) e.push('Hours must be more than 0 (at most 24 a day).');
  return e;
}

const OPP_STATUS = ['heard', 'likely', 'confirmed', 'staffing', 'started', 'lost'] as const;
export function normaliseOpportunity(r: Partial<Opportunity>): Fields<Opportunity> {
  const status = oneOf(r.status, OPP_STATUS, 'heard');
  const p = Number(r.probability);
  const w = Number(r.weeks);
  const roles = (Array.isArray(r.roles) ? r.roles : []).slice(0, 12).map((x: any, i: number) => ({
    id: str(x?.id, 40) || `r${i + 1}`, title: optStr(x?.title, 80), skillIds: ids(x?.skillIds, 12),
    level: (Math.min(4, Math.max(1, Math.round(Number(x?.level) || 3)))) as 1 | 2 | 3 | 4,
    count: Math.min(20, Math.max(1, Math.round(Number(x?.count) || 1))),
  }));
  const log = (Array.isArray(r.log) ? r.log : []).filter(l => isValidISODate(l?.on) && typeof l?.text === 'string' && l.text.trim())
    .map(l => ({ on: l.on, text: l.text.trim().slice(0, 2000) })).sort((a, b) => a.on.localeCompare(b.on)).slice(-200);
  return {
    name: str(r.name, 120), client: optStr(r.client, 120), sourceStakeholderId: optStr(r.sourceStakeholderId, 64), log,
    expectedStart: optDate(r.expectedStart), weeks: Number.isFinite(w) && w > 0 ? Math.min(520, Math.round(w)) : undefined,
    probability: Number.isFinite(p) ? Math.min(100, Math.max(0, Math.round(p))) : 20, status, roles,
    candidateIds: ids(r.candidateIds, 30), followUpOn: optDate(r.followUpOn), projectId: optStr(r.projectId, 64),
  };
}
export function validateOpportunity(o: Fields<Opportunity>): string[] {
  const e: string[] = [];
  if (!o.name) e.push('Name the opportunity.');
  return e;
}

const lines3 = (v: unknown, max = 3): string[] => (Array.isArray(v) ? v : []).filter((x): x is string => typeof x === 'string')
  .map(x => x.trim().slice(0, 300)).filter(Boolean).slice(0, max);
export function normaliseReport(r: Partial<Report>): Fields<Report> {
  const n: any = r.narrative ?? {};
  const kind = oneOf(r.kind, ['weekly', 'monthly', 'yearInReview'] as const, 'weekly');
  const status = r.status === 'final' ? 'final' : 'draft';
  return {
    kind, periodStart: optDate(r.periodStart) ?? '', periodEnd: optDate(r.periodEnd) ?? '', memberId: optStr(r.memberId, 64),
    // the snapshot is generated by the app; it is kept as it is (frozen numbers)
    snapshot: (r.snapshot && typeof r.snapshot === 'object' ? r.snapshot : { team: '', periodLabel: '', generatedAt: '', kpis: [], staffing: [], learning: { hours: 0, itemsDone: 0, certs: [], levelMoves: [] }, suggest: { highlights: [], risks: [], asks: [], nextFocus: [] } }) as Report['snapshot'],
    narrative: {
      headline: optStr(n.headline, 200),
      highlights: lines3(n.highlights, kind === 'yearInReview' ? 10 : 3), risks: lines3(n.risks), asks: lines3(n.asks), nextFocus: lines3(n.nextFocus),
    },
    status, sentOn: optDate(r.sentOn), showLoad: r.showLoad === true ? true : undefined,
  };
}
export function validateReport(r: Fields<Report>): string[] {
  const e: string[] = [];
  if (!r.periodStart || !r.periodEnd) e.push('The report needs a period.');
  else if (r.periodEnd < r.periodStart) e.push('The period ends before it starts.');
  if (r.kind === 'yearInReview' && !r.memberId) e.push('Pick whose year in review it is.');
  return e;
}

// ---------------- M8
const TEAM_METRICS = ['bench-headcount', 'billable-util', 'skill-strength', 'wins-per-member-month', 'certified-members', 'timesheet-compliance', 'overload-share', 'reports-sent', 'learning-hours', 'lead-assessment', 'manual'] as const;
const finite = (v: unknown): number | undefined => { const n = Number(v); return v !== '' && v !== null && v !== undefined && Number.isFinite(n) ? n : undefined; };
export function normaliseObjective(r: Partial<Objective>): Fields<Objective> {
  const krs = (Array.isArray(r.keyResults) ? r.keyResults : []).slice(0, 6).map((k: any, i): TeamKeyResult => ({
    id: str(k?.id, 40) || `k${i + 1}`, metric: oneOf(k?.metric, TEAM_METRICS, 'manual'), label: str(k?.label, 200),
    target: finite(k?.target) ?? 0, direction: k?.direction === 'down' ? 'down' : 'up', baseline: finite(k?.baseline), current: finite(k?.current),
    skillId: optStr(k?.skillId, 64),
  }));
  const y = Math.round(Number(r.year));
  return {
    code: optStr(r.code, 8), title: str(r.title, 200), why: optStr(r.why, 1000), year: y >= 2020 && y <= 2100 ? y : new Date().getFullYear(),
    keyResults: krs, status: oneOf(r.status, ['active', 'achieved', 'dropped'] as const, 'active'),
  };
}
export function validateObjective(o: Fields<Objective>): string[] {
  const e: string[] = [];
  if (!o.title) e.push('Name the objective.');
  if (!o.keyResults.length) e.push('Add at least one key result.');
  if (o.keyResults.some(k => k.metric === 'skill-strength' && !k.skillId)) e.push('Pick the skill for the key result.');
  return e;
}
export function normaliseReminder(r: Partial<Reminder>): Fields<Reminder> {
  return { title: str(r.title, 200), why: optStr(r.why, 1000), on: optDate(r.on) ?? '', memberIds: ids(r.memberIds, 30), doneOn: optDate(r.doneOn) };
}
export const validateReminder = (r: Fields<Reminder>) => [...(r.title ? [] : ['What is the reminder about?']), ...(r.on ? [] : ['Pick a date.'])];

/** JSON-safe plain data, capped in size (AI payloads, forecasts) */
function plain<T>(v: unknown, maxChars: number, dflt: T): T {
  if (v === undefined || v === null) return dflt;
  try { const s = JSON.stringify(v); return s && s.length <= maxChars ? JSON.parse(s) as T : dflt; } catch { return dflt; }
}
const AI_KIND_LIST = ['goal.create', 'goal.keyResult.update', 'learning.create', 'learningPath.create', 'skill.target', 'openPoint.create', 'nudge.create', 'pipeline.candidate', 'teamEvent.create', 'report.narrative', 'lead.tip', 'forecast'] as const;
export function normaliseAiExchange(r: Partial<AiExchange>): Fields<AiExchange> {
  return {
    direction: r.direction === 'import' ? 'import' : 'export', exportId: str(r.exportId, 64), options: plain(r.options, 4000, undefined),
    pseudonyms: plain(r.pseudonyms, 200_000, undefined), counts: plain(r.counts, 4000, {}), fileName: optStr(r.fileName, 200), summary: optStr(r.summary, 2000),
    forecasts: plain(r.forecasts, 100_000, undefined), risks: plain(r.risks, 50_000, undefined), leadCoaching: plain(r.leadCoaching, 50_000, undefined),
    warnings: plain(r.warnings, 10_000, undefined),
  };
}
export const validateAiExchange = (x: Fields<AiExchange>) => (x.exportId ? [] : ['The exchange has no export id.']);
export function normaliseAiSuggestion(r: Partial<AiSuggestion>): Fields<AiSuggestion> {
  return {
    exchangeId: str(r.exchangeId, 64), kind: oneOf(r.kind, AI_KIND_LIST, 'lead.tip'), subjectRef: optStr(r.subjectRef, 64), title: str(r.title, 300),
    rationale: str(r.rationale, 2000), payload: plain(r.payload, 50_000, {}), priority: oneOf(r.priority, ['high', 'medium', 'low'] as const, 'medium'),
    status: oneOf(r.status, ['new', 'accepted', 'edited', 'dismissed'] as const, 'new'), applied: plain(r.applied, 200_000, undefined), decidedOn: optDate(r.decidedOn),
  };
}
export const validateAiSuggestion = (x: Fields<AiSuggestion>) => (x.title ? [] : ['The suggestion has no title.']);

// ---------------- M9
const EVENT_KINDS = ['team building', 'knowledge share', 'celebration', 'offsite', 'other'] as const;
export function normaliseTeamEvent(r: Partial<TeamEvent>): Fields<TeamEvent> {
  const pulse = Math.round(Number(r.pulse));
  return {
    title: str(r.title, 200), kind: oneOf(r.kind, EVENT_KINDS, 'team building'), date: optDate(r.date) ?? '', attendeeIds: ids(r.attendeeIds, 50),
    presenterId: optStr(r.presenterId, 64), topic: optStr(r.topic, 200), notes: optStr(r.notes, 4000), worked: optStr(r.worked, 2000),
    pulse: pulse >= 1 && pulse <= 5 ? pulse : undefined, status: oneOf(r.status, ['planned', 'held', 'cancelled'] as const, 'planned'),
  };
}
export const validateTeamEvent = (e: Fields<TeamEvent>) => [...(e.title ? [] : ['What is the event?']), ...(e.date ? [] : ['Pick a date.'])];
export function normaliseBuddyPair(r: Partial<BuddyPair>): Fields<BuddyPair> {
  return { mentorId: str(r.mentorId, 64), menteeId: str(r.menteeId, 64), start: optDate(r.start) ?? '', end: optDate(r.end), focus: optStr(r.focus, 200) };
}
export function validateBuddyPair(b: Fields<BuddyPair>): string[] {
  const e: string[] = [];
  if (!b.mentorId || !b.menteeId) e.push('Pick both buddies.');
  else if (b.mentorId === b.menteeId) e.push('Pick two different people.');
  if (!b.start) e.push('Pick a start date.');
  if (b.end && b.start && b.end < b.start) e.push('The pair ends before it starts.');
  return e;
}
export function normaliseTeamIdea(r: Partial<TeamIdea>): Fields<TeamIdea> {
  return { title: str(r.title, 200), kind: oneOf(r.kind, EVENT_KINDS, 'team building'), cost: oneOf(r.cost, ['free', 'low', 'medium', 'high'] as const, 'low'),
    effort: oneOf(r.effort, ['low', 'medium', 'high'] as const, 'low'), notes: optStr(r.notes, 1000), usedOn: optDate(r.usedOn) };
}
export const validateTeamIdea = (i: Fields<TeamIdea>) => (i.title ? [] : ['What is the idea?']);
const COMP_IDS = ['coaching', 'recognition', 'feedback', 'delegation', 'planning', 'upward', 'protecting', 'growth'];
export function normaliseLeadAssessment(r: Partial<LeadAssessment>): Fields<LeadAssessment> {
  const scores: LeadAssessment['scores'] = {};
  for (const k of COMP_IDS) { const n = Math.round(Number((r.scores as any)?.[k])); if (n >= 1 && n <= 5) (scores as any)[k] = n; }
  return { on: optDate(r.on) ?? '', scores, notes: optStr(r.notes, 2000), fromOthers: optStr(r.fromOthers, 2000) };
}
export const validateLeadAssessment = (a: Fields<LeadAssessment>) => [...(a.on ? [] : ['The assessment needs a date.']), ...(Object.keys(a.scores).length ? [] : ['Score at least one competency.'])];

/** Normalise + validate any known record. Unknown types (from a newer app) pass through untouched. */
export function checkRecord(r: AnyRecord): { record: AnyRecord; errors: string[] } {
  if (r.deletedAt) return { record: r, errors: [] }; // tombstones are not validated
  const base = { id: r.id, type: r.type, createdAt: r.createdAt, updatedAt: r.updatedAt, rev: r.rev, deletedAt: r.deletedAt, dev: r.dev, src: r.src };
  switch (r.type) {
    case 'member': { const f = normaliseMember(r); return { record: { ...base, ...f } as AnyRecord, errors: validateMember(f) }; }
    case 'stakeholder': { const f = normaliseStakeholder(r); return { record: { ...base, ...f } as AnyRecord, errors: validateStakeholder(f) }; }
    case 'holidayCalendar': { const f = normaliseCalendar(r); return { record: { ...base, ...f } as AnyRecord, errors: validateCalendar(f) }; }
    case 'settings': { const f = normaliseSettings(r); return { record: { ...base, ...f } as AnyRecord, errors: validateSettings(f) }; }
    case 'oneOnOne': { const f = normaliseOneOnOne(r); return { record: { ...base, ...f } as AnyRecord, errors: validateOneOnOne(f) }; }
    case 'win': { const f = normaliseWin(r); return { record: { ...base, ...f } as AnyRecord, errors: validateWin(f) }; }
    case 'openPoint': { const f = normaliseOpenPoint(r); return { record: { ...base, ...f } as AnyRecord, errors: validateOpenPoint(f) }; }
    case 'note': { const f = normaliseNote(r); return { record: { ...base, ...f } as AnyRecord, errors: validateNote(f) }; }
    case 'leadReflection': { const f = normaliseReflection(r); return { record: { ...base, ...f } as AnyRecord, errors: validateReflection(f) }; }
    case 'project': { const f = normaliseProject(r); return { record: { ...base, ...f } as AnyRecord, errors: validateProject(f) }; }
    case 'allocation': { const f = normaliseAllocation(r); return { record: { ...base, ...f } as AnyRecord, errors: validateAllocation(f) }; }
    case 'importBatch': { const f = normaliseImportBatch(r); return { record: { ...base, ...f } as AnyRecord, errors: f.connector ? [] : ['Missing connector.'] }; }
    case 'workload': { const f = normaliseWorkload(r); return { record: { ...base, ...f } as AnyRecord, errors: validateWorkload(f) }; }
    case 'connectorConfig': { const f = normaliseConnectorConfig(r); return { record: { ...base, ...f } as AnyRecord, errors: f.connector ? [] : ['Missing connector.'] }; }
    case 'leave': { const f = normaliseLeave(r); return { record: { ...base, ...f } as AnyRecord, errors: validateLeave(f) }; }
    case 'dutyDay': { const f = normaliseDutyDay(r); return { record: { ...base, ...f } as AnyRecord, errors: f.date ? [] : ['Missing date.'] }; }
    case 'timesheetCheck': { const f = normaliseTimesheetCheck(r); return { record: { ...base, ...f } as AnyRecord, errors: f.memberId && f.due ? [] : ['Missing member or date.'] }; }
    case 'goal': { const f = normaliseGoal(r); return { record: { ...base, ...f } as AnyRecord, errors: validateGoal(f) }; }
    case 'skill': { const f = normaliseSkill(r); return { record: { ...base, ...f } as AnyRecord, errors: validateSkill(f) }; }
    case 'skillAssessment': { const f = normaliseAssessment(r); return { record: { ...base, ...f } as AnyRecord, errors: validateAssessment(f) }; }
    case 'learningItem': { const f = normaliseLearningItem(r); return { record: { ...base, ...f } as AnyRecord, errors: validateLearningItem(f) }; }
    case 'learningTopic': { const f = normaliseLearningTopic(r); return { record: { ...base, ...f } as AnyRecord, errors: validateLearningTopic(f) }; }
    case 'learningLog': { const f = normaliseLearningLog(r); return { record: { ...base, ...f } as AnyRecord, errors: validateLearningLog(f) }; }
    case 'opportunity': { const f = normaliseOpportunity(r); return { record: { ...base, ...f } as AnyRecord, errors: validateOpportunity(f) }; }
    case 'objective': { const f = normaliseObjective(r); return { record: { ...base, ...f } as AnyRecord, errors: validateObjective(f) }; }
    case 'reminder': { const f = normaliseReminder(r); return { record: { ...base, ...f } as AnyRecord, errors: validateReminder(f) }; }
    case 'aiExchange': { const f = normaliseAiExchange(r); return { record: { ...base, ...f } as AnyRecord, errors: validateAiExchange(f) }; }
    case 'aiSuggestion': { const f = normaliseAiSuggestion(r); return { record: { ...base, ...f } as AnyRecord, errors: validateAiSuggestion(f) }; }
    case 'linkGroup': { const f = normaliseLinkGroup(r); return { record: { ...base, ...f } as AnyRecord, errors: validateLinkGroup(f) }; }
    case 'wfh': { const f = normaliseWfh(r); return { record: { ...base, ...f } as AnyRecord, errors: validateWfh(f) }; }
    case 'scenario': { const f = normaliseScenario(r); return { record: { ...base, ...f } as AnyRecord, errors: validateScenario(f) }; }
    case 'teamEvent': { const f = normaliseTeamEvent(r); return { record: { ...base, ...f } as AnyRecord, errors: validateTeamEvent(f) }; }
    case 'buddyPair': { const f = normaliseBuddyPair(r); return { record: { ...base, ...f } as AnyRecord, errors: validateBuddyPair(f) }; }
    case 'teamIdea': { const f = normaliseTeamIdea(r); return { record: { ...base, ...f } as AnyRecord, errors: validateTeamIdea(f) }; }
    case 'leadAssessment': { const f = normaliseLeadAssessment(r); return { record: { ...base, ...f } as AnyRecord, errors: validateLeadAssessment(f) }; }
    case 'report': { const f = normaliseReport(r); return { record: { ...base, ...f } as AnyRecord, errors: validateReport(f) }; }
    case 'nudgeState': { const f = normaliseNudgeState(r); return { record: { ...base, ...f } as AnyRecord, errors: f.key ? [] : ['Missing key.'] }; }
    default: return { record: r, errors: [] };
  }
}

/** Basic shape every record must have (used by import and sync). */
export function isRecordShape(x: any): x is AnyRecord {
  return !!x && typeof x === 'object' && typeof x.id === 'string' && x.id.length > 0 && x.id.length <= 64
    && typeof x.type === 'string' && typeof x.updatedAt === 'string' && typeof x.createdAt === 'string'
    && Number.isInteger(x.rev) && x.rev >= 0;
}
