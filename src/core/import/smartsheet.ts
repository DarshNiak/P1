// Smartsheet allocation import (PRD ALC-04, ALC-05): table → column mapping → rows → name matching →
// preview diff → changes (one atomic command) → import batch that can be undone.
// Two layouts are understood:
//   range: one row per person and project with start, end and % (or hours per week)
//   weeks: one row per person and project, one column per week (or month) with the % or hours in it
import { addDays, makeISODate, MONTHS_LONG, type ISODate } from '../dates';
import { weekStartOf } from '../calc/people';
import type { Change } from '../commands/commands';
import type { Allocation, ImportBatch, ImportMapping, Member, Project, ProjectKind } from '../model/types';
import { excelSerialToISO, type Cell } from './xlsx';

export const CONNECTOR = 'smartsheet-file';
export const connectorConfigId = (c = CONNECTOR) => `connector-${c}`;

export interface RawTable { name: string; headers: string[]; rows: Cell[][]; headerRow: number }

const isBlank = (c: Cell) => c === null || c === undefined || String(c).trim() === '';
const text = (c: Cell) => (isBlank(c) ? '' : String(c).trim());

/** The header row is the first of the first 15 rows with 2+ filled cells, mostly text. */
export function toTable(name: string, rows: Cell[][]): RawTable | null {
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const r = rows[i] ?? [];
    const filled = r.filter(c => !isBlank(c));
    if (filled.length >= 2 && filled.filter(c => typeof c === 'string').length >= filled.length / 2) {
      const headers = r.map((c, j) => text(c) || `Column ${j + 1}`);
      const body = rows.slice(i + 1).filter(x => x && x.some(c => !isBlank(c)));
      return { name, headers, rows: body, headerRow: i + 1 };
    }
  }
  return null;
}

// ---------------- dates, months, numbers
const MONTHS = new Map<string, number>();
MONTHS_LONG.forEach((m, i) => { MONTHS.set(m.toLowerCase(), i + 1); MONTHS.set(m.slice(0, 3).toLowerCase(), i + 1); });
MONTHS.set('sept', 9);
const year = (y: string) => (y.length === 2 ? 2000 + +y : +y);

export function parseDate(c: Cell, order: 'DMY' | 'MDY'): ISODate | null {
  if (c === null || isBlank(c)) return null;
  if (typeof c === 'number') return c > 20_000 && c < 80_000 ? excelSerialToISO(c) : null;
  const s = c.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(s);
  if (m) return makeISODate(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})$/.exec(s);
  if (m) return order === 'DMY' ? makeISODate(year(m[3]), +m[2], +m[1]) : makeISODate(year(m[3]), +m[1], +m[2]);
  m = /^(\d{1,2})[\s./-]+([A-Za-z]{3,9})\.?[\s.,/-]+(\d{4}|\d{2})$/.exec(s);
  if (m && MONTHS.has(m[2].toLowerCase())) return makeISODate(year(m[3]), MONTHS.get(m[2].toLowerCase())!, +m[1]);
  m = /^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4}|\d{2})$/.exec(s);
  if (m && MONTHS.has(m[1].toLowerCase())) return makeISODate(year(m[3]), MONTHS.get(m[1].toLowerCase())!, +m[2]);
  return null;
}

/** "Jan 2027", "January 2027", "Jan-27", "2027-01", "01/2027" → first day of the month. */
export function parseMonth(c: Cell): ISODate | null {
  if (c === null || isBlank(c) || typeof c === "number") return null;
  const s = c.trim();
  let m = /^([A-Za-z]{3,9})\.?[\s'/-]*(\d{4}|\d{2})$/.exec(s);
  if (m && MONTHS.has(m[1].toLowerCase())) return makeISODate(year(m[2]), MONTHS.get(m[1].toLowerCase())!, 1);
  m = /^(\d{4})-(\d{1,2})$/.exec(s) ?? null;
  if (m) return makeISODate(+m[1], +m[2], 1);
  m = /^(\d{1,2})\/(\d{4})$/.exec(s);
  if (m) return makeISODate(+m[2], +m[1], 1);
  return null;
}
const monthEnd = (first: ISODate) => addDays(makeISODate(+first.slice(0, 4) + (first.slice(5, 7) === '12' ? 1 : 0), first.slice(5, 7) === '12' ? 1 : +first.slice(5, 7) + 1, 1)!, -1);

export function parseNumber(c: Cell): { n: number; pct: boolean } | null {
  if (c === null || isBlank(c)) return null;
  if (typeof c === 'number') return { n: c, pct: false };
  const s = c.trim().replace(/\s/g, '');
  const m = /^(-?\d+(?:[.,]\d+)?)(%?)$/.exec(s);
  return m ? { n: Number(m[1].replace(',', '.')), pct: m[2] === '%' } : null;
}

/** DMY or MDY, from dates in the given cells that can only be read one way; null when undecided. */
export function detectDateOrder(cells: Cell[]): 'DMY' | 'MDY' | null {
  for (const c of cells) {
    const m = typeof c === 'string' ? /^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/.exec(c.trim()) : null;
    if (!m) continue;
    if (+m[1] > 12) return 'DMY';
    if (+m[2] > 12) return 'MDY';
  }
  return null;
}

// ---------------- mapping
export interface DateColumn { index: number; start: ISODate; end: ISODate }

/** Columns whose header is a date (a week) or a month. */
export function dateColumns(t: RawTable, order: 'DMY' | 'MDY', weekStart: number): DateColumn[] {
  const out: DateColumn[] = [];
  t.headers.forEach((h, index) => {
    const month = parseMonth(h);
    if (month) { out.push({ index, start: month, end: monthEnd(month) }); return; }
    const raw: Cell = /^\d{5}$/.test(h) ? Number(h) : h;
    const d = parseDate(raw, order);
    if (d) { const ws = weekStartOf(d, weekStart); out.push({ index, start: ws, end: addDays(ws, 6) }); }
  });
  return out;
}

const FIELDS: { key: keyof ImportMapping; re: RegExp; not?: RegExp }[] = [
  { key: 'member', re: /resource|employee|member|person|people|assignee|consultant|associate|^name$|full ?name|team ?member/i, not: /project|client|manager|account/i },
  { key: 'project', re: /project|engagement|assignment|account|opportunit|^work$/i, not: /manager|code|\bid\b|number|status|type|start|end|date|%|hours|role/i },
  { key: 'start', re: /start|from|begin|roll.?on/i },
  { key: 'end', re: /end|finish|until|roll.?off|^to$/i },
  { key: 'percent', re: /%|percent|alloc|fte|utili[sz]/i, not: /hour|start|end|date/i },
  { key: 'hours', re: /hours|hrs/i },
  { key: 'client', re: /client|customer/i },
  { key: 'code', re: /code|wbs|project ?(id|number|no)/i },
  { key: 'status', re: /status|confidence|booking|stage|state/i },
  { key: 'role', re: /role|position|designation/i },
];

export function guessMapping(t: RawTable, weekStart: number, saved?: ImportMapping): ImportMapping {
  if (saved && [saved.member, saved.project, saved.start, saved.end, saved.percent, saved.hours].every(h => !h || t.headers.includes(h))) {
    return { ...saved, dateOrder: detectDateOrder(sampleDates(t, saved)) ?? saved.dateOrder };
  }
  const used = new Set<string>();
  const m: Partial<ImportMapping> = {};
  for (const f of FIELDS) {
    const h = t.headers.find(x => !used.has(x) && f.re.test(x) && !(f.not?.test(x)));
    if (h) { (m as Record<string, string>)[f.key] = h; used.add(h); }
  }
  const order0 = detectDateOrder([...t.headers, ...sampleDates(t, m)]) ?? 'DMY';
  const weeks = dateColumns(t, order0, weekStart).length >= 2;
  const mapping: ImportMapping = {
    layout: weeks ? 'weeks' : 'range',
    member: m.member ?? t.headers[0], project: m.project ?? t.headers[1] ?? t.headers[0],
    start: m.start, end: m.end, percent: m.percent, hours: m.hours, client: m.client, code: m.code, status: m.status, role: m.role,
    weekValue: 'percent', dateOrder: order0,
  };
  if (weeks) mapping.weekValue = guessWeekValue(t, dateColumns(t, order0, weekStart));
  return mapping;
}

function sampleDates(t: RawTable, m: Partial<ImportMapping>): Cell[] {
  const cols = [m.start, m.end].filter(Boolean).map(h => t.headers.indexOf(h!)).filter(i => i >= 0);
  return t.rows.slice(0, 200).flatMap(r => cols.map(i => r[i]));
}

/** Numbers like 40 or 16 under week columns are hours; 0.5, 1, 50 or "50%" are %. */
function guessWeekValue(t: RawTable, cols: DateColumn[]): 'percent' | 'hours' {
  const nums = t.rows.slice(0, 200).flatMap(r => cols.map(c => parseNumber(r[c.index]))).filter(Boolean) as { n: number; pct: boolean }[];
  if (!nums.length || nums.some(x => x.pct)) return 'percent';
  const max = Math.max(...nums.map(x => x.n));
  if (max <= 1.5) return 'percent';
  // values that are not multiples of 5 or 10 (e.g. 16, 24, 32, 36) are typical for hours
  return nums.some(x => x.n % 5 !== 0) && max <= 60 ? 'hours' : 'percent';
}

// ---------------- rows
export interface ImportRow {
  line: number;
  name: string;
  project: string;
  client?: string;
  code?: string;
  role?: string;
  start: ISODate;
  end: ISODate;
  percent?: number;
  hours?: number;
  tentative: boolean;
}
export interface ParsedRows { rows: ImportRow[]; problems: { line: number; text: string }[]; skipped: number }

const TENTATIVE = /tentative|proposed|pipeline|soft|pending|unconfirmed|planned|pencil/i;
const DROPPED = /cancel|declined|released|removed|lost|rejected/i;

export function parseRows(t: RawTable, m: ImportMapping, weekStart: number): ParsedRows {
  const col = (h?: string) => (h ? t.headers.indexOf(h) : -1);
  const ci = { member: col(m.member), project: col(m.project), start: col(m.start), end: col(m.end), percent: col(m.percent), hours: col(m.hours),
    client: col(m.client), code: col(m.code), status: col(m.status), role: col(m.role) };
  const get = (r: Cell[], i: number) => (i >= 0 ? r[i] ?? null : null);
  // a % column with only values up to 1.5 holds fractions (Excel's 50% is 0.5)
  const pctCols = m.layout === 'weeks' ? dateColumns(t, m.dateOrder, weekStart).map(c => c.index) : [ci.percent];
  const fractions = t.rows.flatMap(r => pctCols.map(i => parseNumber(get(r, i)))).filter(x => x && !x.pct).every(x => x!.n <= 1.5);
  const pctOf = (x: { n: number; pct: boolean }) => (x.pct ? x.n : fractions ? Math.round(x.n * 1000) / 10 : x.n);

  const out: ParsedRows = { rows: [], problems: [], skipped: 0 };
  const dcols = m.layout === 'weeks' ? dateColumns(t, m.dateOrder, weekStart) : [];
  t.rows.forEach((r, i) => {
    const line = t.headerRow + i + 1;
    const name = text(get(r, ci.member)).replace(/\s+/g, ' ');
    const project = text(get(r, ci.project)).replace(/\s+/g, ' ');
    if (!name && !project) { out.skipped++; return; }
    if (!name || !project) { out.problems.push({ line, text: !name ? `No name (project "${project}")` : `No project for ${name}` }); return; }
    const status = text(get(r, ci.status));
    if (status && DROPPED.test(status)) { out.skipped++; return; }
    const common = { line, name, project, client: text(get(r, ci.client)) || undefined, code: text(get(r, ci.code)) || undefined,
      role: text(get(r, ci.role)) || undefined, tentative: !!status && TENTATIVE.test(status) };

    if (m.layout === 'range') {
      const start = parseDate(get(r, ci.start), m.dateOrder), end = parseDate(get(r, ci.end), m.dateOrder);
      if (!start || !end) { out.problems.push({ line, text: `${name} · ${project}: ${!start ? 'start' : 'end'} date missing or not readable ("${text(get(r, !start ? ci.start : ci.end))}")` }); return; }
      if (end < start) { out.problems.push({ line, text: `${name} · ${project}: ends before it starts` }); return; }
      const p = parseNumber(get(r, ci.percent)), h = parseNumber(get(r, ci.hours));
      if (!p && !h) { out.problems.push({ line, text: `${name} · ${project}: no % or hours` }); return; }
      const percent = p ? pctOf(p) : undefined;
      if ((percent ?? h?.n ?? 0) <= 0) { out.skipped++; return; }
      out.rows.push({ ...common, start, end, ...(percent !== undefined ? { percent } : { hours: h!.n }) });
      return;
    }
    // weeks layout: join neighbouring periods with the same value into one range
    let open: ImportRow | null = null;
    let any = false;
    for (const c of dcols) {
      const x = parseNumber(get(r, c.index));
      const v = x ? (m.weekValue === 'hours' ? x.n : pctOf(x)) : 0;
      if (v > 0) any = true;
      const same = open && (m.weekValue === 'hours' ? open.hours === v : open.percent === v) && addDays(open.end, 1) >= c.start;
      if (same) { open!.end = c.end; continue; }
      if (open) out.rows.push(open);
      open = v > 0 ? { ...common, start: c.start, end: c.end, ...(m.weekValue === 'hours' ? { hours: v } : { percent: v }) } : null;
    }
    if (open) out.rows.push(open);
    if (!any) out.skipped++;
  });
  return out;
}

// ---------------- names and projects
export function normName(s: string): string {
  let v = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  // "Rao, Asha" → "asha rao"
  const comma = /^([^,]+),\s*([^,]+)$/.exec(v);
  if (comma) v = `${comma[2]} ${comma[1]}`;
  return v.replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9@. ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Find the member for a name in the file: full name, other spellings, email, or a first name only one member has. */
export function matchMember(name: string, members: Member[]): Member | undefined {
  const n = normName(name);
  if (!n) return undefined;
  const exact = members.filter(m => normName(m.name) === n || m.aliases.some(a => normName(a) === n)
    || (!!m.email && (m.email.toLowerCase() === n || normName(m.email.split('@')[0].replace(/[._]/g, ' ')) === n)));
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) return undefined;
  if (!n.includes(' ')) {
    const first = members.filter(m => normName(m.name).split(' ')[0] === n || normName(m.shortName) === n);
    if (first.length === 1) return first[0];
  }
  return undefined;
}

export function matchProject(row: { project: string; code?: string }, projects: Project[]): Project | undefined {
  const n = normName(row.project), code = row.code ? normName(row.code) : '';
  return (code ? projects.find(p => p.code && normName(p.code) === code) : undefined)
    ?? projects.find(p => normName(p.name) === n || p.aliases.some(a => normName(a) === n));
}

export function guessKind(name: string): ProjectKind {
  if (/bench|idle|available|unassigned|not allocated/i.test(name)) return 'bench';
  if (/pre.?sales|rfp|rfi|proposal|\bpoc\b|\bbid\b|demo/i.test(name)) return 'presales';
  if (/internal|training|learning|non.?billable|admin|knowledge|\bcoe\b|academy|upskill|certification/i.test(name)) return 'internal';
  return 'billable';
}

// ---------------- plan + diff
export interface NewProject { key: string; name: string; client?: string; code?: string; kind: ProjectKind }
export interface Proposed { memberId: string; projectKey: string; start: ISODate; end: ISODate; percent?: number; hoursPerWeek?: number; confidence: 'confirmed' | 'tentative'; role?: string }
export interface DiffLine { projectKey: string; start: ISODate; end: ISODate; percent?: number; hoursPerWeek?: number; confidence: 'confirmed' | 'tentative' }
export interface MemberDiff { memberId: string; added: DiffLine[]; removed: DiffLine[]; unchanged: number }

export interface ImportPlan {
  unknown: { name: string; rows: number }[];
  ignoredRows: number;
  proposed: Proposed[];
  newProjects: NewProject[];
  window: { from: ISODate; to: ISODate } | null;
  memberIds: string[];
  perMember: MemberDiff[];
  totals: { added: number; changed: number; removed: number; unchanged: number };
  /** Existing Smartsheet allocations kept as they are (identical in the file) */
  keep: Set<string>;
  /** Existing allocations that overlap the window and are not kept: removed, or cut to the part outside the window */
  replace: Allocation[];
}

export interface PlanInput {
  rows: ImportRow[];
  members: Member[];
  projects: Project[];
  allocations: Allocation[];
  /** normalised name → member id, or 'ignore' (choices made in the wizard) */
  names: Record<string, string>;
  ignoredNames: string[];
}

const sameValue = (a: { percent?: number; hoursPerWeek?: number }, b: { percent?: number; hoursPerWeek?: number }) =>
  (a.percent === undefined ? b.percent === undefined : b.percent !== undefined && Math.abs(a.percent - b.percent) < 0.05)
  && (a.hoursPerWeek === undefined ? b.hoursPerWeek === undefined : b.hoursPerWeek !== undefined && Math.abs(a.hoursPerWeek - b.hoursPerWeek) < 0.05);

export function planImport(inp: PlanInput): ImportPlan {
  const ignored = new Set(inp.ignoredNames.map(normName));
  const unknown = new Map<string, { name: string; rows: number }>();
  const newProjects = new Map<string, NewProject>();
  const proposed: Proposed[] = [];
  let ignoredRows = 0;
  for (const r of inp.rows) {
    const n = normName(r.name);
    const choice = inp.names[n];
    if (choice === 'ignore' || (!choice && ignored.has(n))) { ignoredRows++; continue; }
    const member = choice ? inp.members.find(m => m.id === choice) : matchMember(r.name, inp.members);
    if (!member) { const u = unknown.get(n) ?? { name: r.name, rows: 0 }; u.rows++; unknown.set(n, u); continue; }
    let projectKey = matchProject(r, inp.projects)?.id;
    if (!projectKey) {
      projectKey = `new:${r.code ? normName(r.code) : normName(r.project)}`;
      if (!newProjects.has(projectKey)) newProjects.set(projectKey, { key: projectKey, name: r.project, client: r.client, code: r.code, kind: guessKind(r.project) });
    }
    proposed.push({ memberId: member.id, projectKey, start: r.start, end: r.end, percent: r.percent, hoursPerWeek: r.hours,
      confidence: r.tentative ? 'tentative' : 'confirmed', role: r.role });
  }

  const memberIds = [...new Set(proposed.map(p => p.memberId))];
  const window = proposed.length ? { from: proposed.map(p => p.start).sort()[0], to: proposed.map(p => p.end).sort().at(-1)! } : null;
  const keep = new Set<string>();
  const replace: Allocation[] = [];
  const perMember = new Map<string, MemberDiff>(memberIds.map(id => [id, { memberId: id, added: [], removed: [], unchanged: 0 }]));
  const remaining = proposed.slice();

  if (window) {
    const existing = inp.allocations.filter(a => a.layer === 'smartsheet' && memberIds.includes(a.memberId) && a.end >= window.from && a.start <= window.to);
    for (const a of existing) {
      const clipped = { start: a.start < window.from ? window.from : a.start, end: a.end > window.to ? window.to : a.end };
      const twin = remaining.findIndex(p => p.memberId === a.memberId && p.projectKey === a.projectId && p.start === clipped.start && p.end === clipped.end
        && p.confidence === a.confidence && (p.role ?? '') === (a.role ?? '') && sameValue(p, a));
      if (twin >= 0) { remaining.splice(twin, 1); keep.add(a.id); perMember.get(a.memberId)!.unchanged++; continue; }
      replace.push(a);
      perMember.get(a.memberId)!.removed.push({ projectKey: a.projectId, ...clipped, percent: a.percent, hoursPerWeek: a.hoursPerWeek, confidence: a.confidence });
    }
  }
  for (const p of remaining) perMember.get(p.memberId)!.added.push({ projectKey: p.projectKey, start: p.start, end: p.end, percent: p.percent, hoursPerWeek: p.hoursPerWeek, confidence: p.confidence });

  const totals = { added: 0, changed: 0, removed: 0, unchanged: 0 };
  for (const d of perMember.values()) {
    totals.unchanged += d.unchanged;
    const byProject = new Map<string, [number, number]>();
    for (const l of d.added) { const x = byProject.get(l.projectKey) ?? [0, 0]; x[0]++; byProject.set(l.projectKey, x); }
    for (const l of d.removed) { const x = byProject.get(l.projectKey) ?? [0, 0]; x[1]++; byProject.set(l.projectKey, x); }
    for (const [a, r] of byProject.values()) { const c = Math.min(a, r); totals.changed += c; totals.added += a - c; totals.removed += r - c; }
  }
  return {
    unknown: [...unknown.values()], ignoredRows, proposed: remaining, newProjects: [...newProjects.values()], window, memberIds,
    perMember: [...perMember.values()].filter(d => d.added.length || d.removed.length || d.unchanged), totals, keep, replace,
  };
}

// ---------------- changes (apply) and undo
const BASE_KEYS = ['id', 'type', 'createdAt', 'updatedAt', 'rev', 'deletedAt', 'dev', 'src'];
export function fieldsOf(r: object): Record<string, unknown> {
  const o: Record<string, unknown> = { ...r };
  for (const k of BASE_KEYS) delete o[k];
  return o;
}

export interface ApplyInput {
  plan: ImportPlan;
  batchId: string;
  newId: () => string;
  fileName?: string;
  rows: number;
  now: string;
  /** Names in the file to remember as other spellings of a member */
  aliases: { member: Member; alias: string }[];
}

/** All changes of an import as one list (written atomically by the command layer). */
export function importChanges(inp: ApplyInput): { changes: Change[]; batch: Partial<ImportBatch> } {
  const { plan } = inp;
  if (!plan.window) throw new Error('Nothing to import.');
  const changes: Change[] = [];
  const projectIds = new Map<string, string>();
  for (const p of plan.newProjects) {
    const id = inp.newId();
    projectIds.set(p.key, id);
    changes.push({ id, type: 'project', next: { name: p.name, client: p.client, code: p.code, kind: p.kind, status: 'active', aliases: [] } });
  }
  const createdIds: string[] = [];
  const replaced: { id: string; fields: Record<string, unknown> }[] = [];
  for (const a of plan.replace) {
    replaced.push({ id: a.id, fields: fieldsOf(a) });
    const before = a.start < plan.window.from ? { start: a.start, end: addDays(plan.window.from, -1) } : null;
    const after = a.end > plan.window.to ? { start: addDays(plan.window.to, 1), end: a.end } : null;
    const pieces = [before, after].filter(Boolean) as { start: ISODate; end: ISODate }[];
    if (!pieces.length) { changes.push({ id: a.id, type: 'allocation', next: 'delete' }); continue; }
    changes.push({ id: a.id, type: 'allocation', next: { ...fieldsOf(a), ...pieces[0] } });
    if (pieces[1]) {
      const id = inp.newId();
      createdIds.push(id);
      changes.push({ id, type: 'allocation', next: { ...fieldsOf(a), ...pieces[1] } });
    }
  }
  for (const p of plan.proposed) {
    const id = inp.newId();
    createdIds.push(id);
    changes.push({ id, type: 'allocation', next: {
      memberId: p.memberId, projectId: projectIds.get(p.projectKey) ?? p.projectKey, start: p.start, end: p.end,
      percent: p.percent, hoursPerWeek: p.hoursPerWeek, layer: 'smartsheet', confidence: p.confidence, role: p.role, batchId: inp.batchId,
    } });
  }
  const byMember = new Map<string, { member: Member; add: string[] }>();
  for (const { member, alias } of inp.aliases) {
    const x = byMember.get(member.id) ?? { member, add: [] };
    if (!member.aliases.some(a => normName(a) === normName(alias)) && normName(member.name) !== normName(alias)) x.add.push(alias);
    byMember.set(member.id, x);
  }
  for (const { member, add } of byMember.values()) if (add.length) changes.push({ id: member.id, type: 'member', next: { ...fieldsOf(member), aliases: [...member.aliases, ...add] } });

  const batch: Partial<ImportBatch> = {
    connector: CONNECTOR, fileName: inp.fileName, at: inp.now, rows: inp.rows, window: plan.window, memberIds: plan.memberIds,
    diff: plan.totals, createdIds, replaced, projectIds: [...projectIds.values()],
  };
  changes.push({ id: inp.batchId, type: 'importBatch', next: batch as Record<string, unknown> });
  return { changes, batch };
}

/** Undo an import batch (only the latest one that is not undone yet). */
export function undoImportChanges(batch: ImportBatch, all: { batches: ImportBatch[]; allocations: Allocation[] }, now: string): Change[] {
  const later = all.batches.filter(b => b.id !== batch.id && !b.undoneAt && b.at > batch.at);
  if (later.length) throw new Error('Undo the newer imports first.');
  if (batch.undoneAt) throw new Error('This import is already undone.');
  const changes: Change[] = [];
  const created = new Set(batch.createdIds);
  for (const id of batch.createdIds) if (all.allocations.some(a => a.id === id)) changes.push({ id, type: 'allocation', next: 'delete' });
  for (const r of batch.replaced) changes.push({ id: r.id, type: 'allocation', next: r.fields });
  // projects made by this import go too, unless something else now uses them
  const restoredProjects = new Set(batch.replaced.map(r => String(r.fields.projectId)));
  for (const pid of batch.projectIds) {
    if (restoredProjects.has(pid)) continue;
    if (all.allocations.some(a => a.projectId === pid && !created.has(a.id))) continue;
    changes.push({ id: pid, type: 'project', next: 'delete' });
  }
  changes.push({ id: batch.id, type: 'importBatch', next: { ...fieldsOf(batch), undoneAt: now } });
  return changes;
}
