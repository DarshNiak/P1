// Normalise and validate records before they are stored (commands, imports and sync all pass through here).
// normalise() fills defaults and trims; validate() returns human-readable problems (empty = fine).
import { DEFAULTS, MEMBER_COLOURS } from '../../config';
import { isValidISODate, isValidMMDD } from '../dates';
import type { AnyRecord, HolidayCalendar, Member, PersonalItem, Settings, Stakeholder } from './types';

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
  };
}
export function validateSettings(s: Fields<Settings>): string[] {
  const e: string[] = [];
  if (!s.workingDays.length) e.push('Pick at least one working day.');
  if (!(s.hoursPerDay > 0 && s.hoursPerDay <= 24)) e.push('Hours per day must be between 1 and 24.');
  return e;
}

/** Normalise + validate any known record. Unknown types (from a newer app) pass through untouched. */
export function checkRecord(r: AnyRecord): { record: AnyRecord; errors: string[] } {
  if (r.deletedAt) return { record: r, errors: [] }; // tombstones are not validated
  const base = { id: r.id, type: r.type, createdAt: r.createdAt, updatedAt: r.updatedAt, rev: r.rev, deletedAt: r.deletedAt, dev: r.dev, src: r.src };
  switch (r.type) {
    case 'member': { const f = normaliseMember(r); return { record: { ...base, ...f } as AnyRecord, errors: validateMember(f) }; }
    case 'stakeholder': { const f = normaliseStakeholder(r); return { record: { ...base, ...f } as AnyRecord, errors: validateStakeholder(f) }; }
    case 'holidayCalendar': { const f = normaliseCalendar(r); return { record: { ...base, ...f } as AnyRecord, errors: validateCalendar(f) }; }
    case 'settings': { const f = normaliseSettings(r); return { record: { ...base, ...f } as AnyRecord, errors: validateSettings(f) }; }
    default: return { record: r, errors: [] };
  }
}

/** Basic shape every record must have (used by import and sync). */
export function isRecordShape(x: any): x is AnyRecord {
  return !!x && typeof x === 'object' && typeof x.id === 'string' && x.id.length > 0 && x.id.length <= 64
    && typeof x.type === 'string' && typeof x.updatedAt === 'string' && typeof x.createdAt === 'string'
    && Number.isInteger(x.rev) && x.rev >= 0;
}
