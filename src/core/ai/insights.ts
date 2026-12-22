// AI insights import (PRD §6.19, AIX-04/05/06): validate the answer file, map codes back, and turn an accepted
// suggestion into ordinary changes (tagged "ai:<exchangeId>") that can be undone one by one or as a batch.
// Never deletes and never touches master data (names, members, stakeholders).
import { addDays, daysBetween, isValidISODate, type ISODate } from '../dates';
import { ulid } from '../ids';
import type { Change } from '../commands/commands';
import { stripBase } from '../commands/commands';
import { checkRecord } from '../model/validate';
import type { AiApplied, AiExchange, AiForecast, AiKind, AiSuggestion, AnyRecord, Goal, LearningItem, RecordOf, RecordType, Skill } from '../model/types';
import { AI_KINDS } from '../model/types';
import { applyCheckIn } from '../calc/goals';
import { assess, assessmentId } from '../calc/learning';
import { INSIGHTS_FORMAT } from './pack';

export const STALE_DAYS = 14;
/** Kinds that change nothing but a list, so "accept all" is safe (AIX-05) */
export const LOW_RISK: AiKind[] = ['lead.tip', 'forecast', 'nudge.create'];

export interface Lookup {
  find<T extends RecordType>(type: T, id: string): RecordOf<T> | undefined;
  list<T extends RecordType>(type: T): RecordOf<T>[];
}

/** Pulls the JSON out of a file or a pasted answer (also from a ```json block or surrounding chat text). */
export function extractJson(text: string): unknown {
  const s = text.trim().replace(/^\uFEFF/, '');
  try { return JSON.parse(s); } catch { /* try harder */ }
  const block = s.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (block) { try { return JSON.parse(block[1]); } catch { /* next */ } }
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(s.slice(a, b + 1)); } catch { /* fall through */ } }
  throw new Error('This is not a JSON answer. Ask the AI for the JSON file described in the pack, then try again.');
}

const str = (v: unknown, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const date = (v: unknown): ISODate | undefined => (isValidISODate(v) ? v : undefined);
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined);
const strs = (v: unknown, max = 10) => (Array.isArray(v) ? v : []).map(x => str(x)).filter(Boolean).slice(0, max);

export interface Parsed {
  exportRec: AiExchange;
  exchange: Pick<AiExchange, 'summary' | 'forecasts' | 'risks' | 'leadCoaching' | 'warnings' | 'counts'>;
  suggestions: Omit<AiSuggestion, 'id' | 'type' | 'createdAt' | 'updatedAt' | 'rev' | 'dev' | 'exchangeId'>[];
  rejected: { title: string; why: string }[];
}

export function parseInsights(raw: unknown, exports: AiExchange[], look: Lookup, today: ISODate): Parsed {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('The answer is not a JSON object.');
  const r = raw as Record<string, any>;
  if (r.format === 'team-compass.ai-pack') throw new Error('This is the pack you exported, not the AI\'s answer. Give the pack to the AI and import what it sends back.');
  if (r.format !== INSIGHTS_FORMAT) throw new Error(`Unknown file: "format" should be "${INSIGHTS_FORMAT}".`);
  if (r.version !== 1) throw new Error(`Version ${String(r.version)} is not supported (expected 1).`);
  const exportRec = exports.find(x => x.direction === 'export' && x.exportId === r.basedOnExportId);
  if (!exportRec) throw new Error('This answer belongs to a pack this app did not make, or its export was deleted. Export a new pack and ask again.');
  const codes = exportRec.pseudonyms ?? {};
  const warnings: string[] = [];
  const age = daysBetween(exportRec.createdAt.slice(0, 10), today);
  if (age > STALE_DAYS) warnings.push(`The pack is ${age} days old: the suggestions may not fit your data any more.`);

  const memberName = (id: string) => { const m = look.find('member', id); return m ? m.shortName || m.name : undefined; };
  const nameFor = (code: string): string | undefined => {
    const id = codes[code];
    if (!id) return undefined;
    if (code.startsWith('P') || code === 'ME') return code === 'ME' ? 'me' : memberName(id);
    if (code.startsWith('S')) return look.find('stakeholder', id)?.name;
    if (code.startsWith('J')) return look.find('project', id)?.name;
    if (code.startsWith('OP')) return look.find('opportunity', id)?.name;
    if (code.startsWith('G')) return look.find('goal', id)?.title;
    return undefined;
  };
  const unmask = (s: string) => s.replace(/\b(OP\d+|P\d+|S\d+|J\d+|G\d+|ME)\b/g, c => nameFor(c) ?? c);
  const deep = (v: unknown): unknown => typeof v === 'string' ? unmask(v) : Array.isArray(v) ? v.map(deep) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k.endsWith('Ref') ? x : deep(x)])) : v;
  const member = (code: unknown): string | undefined => {
    const id = typeof code === 'string' ? codes[code.trim()] : undefined;
    return id && (code === 'ME' || String(code).startsWith('P')) && look.find('member', id) ? id : undefined;
  };
  const skills = look.list('skill');
  const skill = (name: unknown): Skill | undefined => skills.find(s => s.name.toLowerCase() === str(name).toLowerCase());

  const suggestions: Parsed['suggestions'] = [];
  const rejected: Parsed['rejected'] = [];
  for (const s of (Array.isArray(r.suggestions) ? r.suggestions : []).slice(0, 60)) {
    const title = unmask(str(s?.title)) || '(no title)';
    const kind = s?.kind as AiKind;
    if (!AI_KINDS.includes(kind)) { rejected.push({ title, why: `"${String(s?.kind)}" is not an allowed kind.` }); continue; }
    const p = (s.payload && typeof s.payload === 'object' && !Array.isArray(s.payload)) ? s.payload as Record<string, any> : {};
    const who = s.personRef ? member(s.personRef) : undefined;
    if (s.personRef && !who && kind !== 'forecast' && kind !== 'lead.tip') { rejected.push({ title, why: `Unknown person "${String(s.personRef)}".` }); continue; }
    const problem = checkPayload(kind, p, who, codes, look, skill);
    if (problem) { rejected.push({ title, why: problem }); continue; }
    suggestions.push({
      kind, subjectRef: who, title, rationale: unmask(str(s.rationale, 2000)), priority: ['high', 'medium', 'low'].includes(s.priority) ? s.priority : 'medium',
      payload: deep(p) as Record<string, unknown>, status: 'new',
    });
  }
  const forecasts: AiForecast[] = (Array.isArray(r.forecasts) ? r.forecasts : []).slice(0, 40).map((f: any) => ({
    kind: str(f?.kind, 60) || 'forecast', memberId: member(f?.personRef), horizon: str(f?.horizon, 20) || undefined,
    items: (Array.isArray(f?.items) ? f.items : []).slice(0, 30).map((i: any) => ({
      title: unmask(str(i?.title)) || undefined, eta: str(i?.eta, 20) || undefined, expected: str(i?.expected, 20) || undefined,
      confidence: str(i?.confidence, 20) || undefined, why: unmask(str(i?.why, 500)) || undefined, memberId: member(i?.personRef),
    })),
  }));
  const risks = (Array.isArray(r.risks) ? r.risks : []).slice(0, 20).map((x: any) => ({ title: unmask(str(x?.title)), memberId: member(x?.personRef), severity: str(x?.severity, 10) || undefined, mitigation: unmask(str(x?.mitigation, 500)) || undefined })).filter((x: { title: string }) => x.title);
  const leadCoaching = (Array.isArray(r.leadCoaching) ? r.leadCoaching : []).slice(0, 20).map((x: any) => ({ title: unmask(str(x?.title)), why: unmask(str(x?.why, 500)) || undefined, tryThisWeek: unmask(str(x?.tryThisWeek, 500)) || undefined })).filter((x: { title: string }) => x.title);
  if (!suggestions.length && !forecasts.length && !leadCoaching.length && !risks.length) warnings.push('The answer has no suggestions, forecasts, risks or coaching tips.');
  return {
    exportRec,
    exchange: { summary: unmask(str(r.summary, 2000)) || undefined, forecasts, risks, leadCoaching, warnings, counts: { suggestions: suggestions.length, rejected: rejected.length, forecasts: forecasts.length } },
    suggestions, rejected,
  };
}

function checkPayload(kind: AiKind, p: Record<string, any>, who: string | undefined, codes: Record<string, string>, look: Lookup, skill: (n: unknown) => Skill | undefined): string | null {
  const needWho = ['goal.create', 'learning.create', 'learningPath.create', 'skill.target', 'pipeline.candidate'];
  if (needWho.includes(kind) && !who) return 'It does not say who it is for.';
  switch (kind) {
    case 'goal.create':
      if (!str(p.title)) return 'The goal has no title.';
      if (!date(p.due)) return 'The goal has no due date.';
      return null;
    case 'goal.keyResult.update': {
      const g = look.find('goal', codes[str(p.goalRef)] ?? '');
      if (!g) return `Unknown goal "${str(p.goalRef)}".`;
      if (!g.keyResults.some(k => k.id === p.keyResultId)) return 'Unknown key result.';
      return num(p.value) === undefined ? 'No value.' : null;
    }
    case 'learning.create': return str(p.title) ? null : 'The learning item has no title.';
    case 'learningPath.create': return str(p.path) && Array.isArray(p.items) && p.items.some((i: any) => str(i?.title)) ? null : 'The path needs a name and steps.';
    case 'skill.target': {
      if (!skill(p.skill)) return `Unknown skill "${str(p.skill)}". Add it to your skill list first.`;
      const t = num(p.target);
      return t !== undefined && t >= 0 && t <= 4 ? null : 'The target level must be 0–4.';
    }
    case 'openPoint.create': return str(p.title) ? null : 'The point has no title.';
    case 'nudge.create': return date(p.on) ? null : 'The reminder has no date.';
    case 'pipeline.candidate': return look.find('opportunity', codes[str(p.opportunityRef)] ?? '') ? null : `Unknown opportunity "${str(p.opportunityRef)}".`;
    case 'teamEvent.create': return date(p.date) ? null : 'The event has no date.';
    case 'report.narrative': return ['headline', 'highlights', 'risks', 'asks', 'nextFocus'].some(k => p[k]) ? null : 'No report text.';
    default: return null;
  }
}

// ---------------- apply
export interface Edits { title?: string; date?: ISODate; hours?: number }
export interface Plan { changes: Change[]; applied: AiApplied; label: string }

const LEARN_KINDS = ['course', 'certification', 'hands-on', 'reading', 'session-given', 'session-attended', 'mentoring'];
const learnKind = (k: unknown) => (LEARN_KINDS.includes(str(k)) ? str(k) : str(k).toLowerCase().includes('cert') ? 'certification' : str(k).toLowerCase().includes('project') ? 'hands-on' : 'course');

/** The changes that accepting a suggestion makes (empty for tips and forecasts). Throws with a plain reason if it cannot apply now. */
export function planAccept(s: AiSuggestion, x: AiExchange | undefined, look: Lookup, today: ISODate, edits: Edits = {}): Plan {
  const p = s.payload as Record<string, any>;
  const codes = look.list('aiExchange').find(e => e.direction === 'export' && e.exportId === x?.exportId)?.pseudonyms ?? {};
  const changes: Change[] = [];
  const applied: AiApplied = { created: [], before: [] };
  const create = (type: RecordType, next: Record<string, unknown>) => { const id = ulid(); changes.push({ id, type, next }); applied.created.push({ type, id }); return id; };
  const change = (prev: AnyRecord, patch: Record<string, unknown>) => {
    const before = stripBase(prev);
    if (!applied.before.some(b => b.id === prev.id)) applied.before.push({ type: prev.type, id: prev.id, next: before });
    changes.push({ id: prev.id, type: prev.type, next: { ...before, ...patch } });
  };
  const title = edits.title?.trim() || str(p.title) || s.title;
  const skillIds = (names: unknown) => (Array.isArray(names) ? names : []).map(n => look.list('skill').find(k => k.name.toLowerCase() === str(n).toLowerCase())?.id).filter((v): v is string => !!v);
  let label = `AI: ${s.title}`;
  switch (s.kind) {
    case 'goal.create': {
      const krs = (Array.isArray(p.keyResults) ? p.keyResults : []).slice(0, 4).map((k: any, i: number) => {
        const unit = ['%', 'hours', 'count', 'level', 'bool'].includes(k?.unit) ? k.unit : 'count';
        const baseline = num(k?.baseline) ?? 0;
        return { id: `kr${i + 1}`, metric: str(k?.metric) || `Key result ${i + 1}`, unit, baseline, target: num(k?.target) ?? (unit === 'bool' ? 1 : baseline + 1), current: baseline, direction: (num(k?.target) ?? 1) < baseline ? 'down' : 'up' };
      }).filter((k: any) => k.unit === 'bool' || k.target !== k.baseline);
      const start = date(p.start) && p.start <= (edits.date ?? p.due) ? p.start : today;
      create('goal', { memberId: s.subjectRef, title, why: str(p.why, 1000) || s.rationale || undefined, category: p.category, start, due: edits.date ?? p.due,
        status: krs.length ? 'active' : 'draft', keyResults: krs, checkIns: [], skillIds: [] });
      break;
    }
    case 'goal.keyResult.update': {
      const g = look.find('goal', codes[str(p.goalRef)] ?? '');
      if (!g) throw new Error('That goal no longer exists.');
      const values = { [str(p.keyResultId)]: num(p.value)! };
      change(g, { keyResults: applyCheckIn(g as Goal, values), checkIns: [...g.checkIns, { on: today, values, note: 'From AI suggestion' }] });
      break;
    }
    case 'learning.create':
      create('learningItem', { memberId: s.subjectRef, title, kind: learnKind(p.kind), plannedHours: edits.hours ?? num(p.plannedHours), due: edits.date ?? date(p.due), skillIds: skillIds(p.skills),
        path: str(p.path, 80) || undefined, provider: str(p.provider, 80) || undefined, url: /^https?:\/\//.test(str(p.url, 500)) ? str(p.url, 500) : undefined, status: 'planned' } as Partial<LearningItem>);
      break;
    case 'learningPath.create': {
      const path = str(p.path, 80);
      (p.items as any[]).filter(i => str(i?.title)).slice(0, 15).forEach((i, n) => create('learningItem', {
        memberId: s.subjectRef, title: str(i.title), kind: learnKind(i.kind), plannedHours: num(i.plannedHours), due: date(i.due), skillIds: skillIds(i.skills), path, order: n + 1, status: 'planned',
      }));
      break;
    }
    case 'skill.target': {
      const sk = look.list('skill').find(k => k.name.toLowerCase() === str(p.skill).toLowerCase());
      if (!sk) throw new Error(`The skill "${str(p.skill)}" is not in your list.`);
      const id = assessmentId(s.subjectRef!, sk.id);
      const prev = look.find('skillAssessment', id);
      const target = Math.round(num(p.target)!) as 0 | 1 | 2 | 3 | 4;
      const by = edits.date ?? date(p.by);
      if (prev) change(prev, { target, targetBy: by });
      else { changes.push({ id, type: 'skillAssessment', next: { memberId: s.subjectRef, skillId: sk.id, ...assess(undefined, { level: 0, target, targetBy: by, source: 'lead', on: today }) } }); applied.created.push({ type: 'skillAssessment', id }); }
      break;
    }
    case 'openPoint.create':
      create('openPoint', { title, detail: str(p.detail, 4000) || s.rationale || undefined, owner: { kind: 'me' }, audience: ['team', 'manager', 'member', 'private'].includes(p.kind) ? p.kind : s.subjectRef ? 'member' : 'team',
        memberIds: s.subjectRef ? [s.subjectRef] : [], due: edits.date ?? date(p.due), priority: s.priority === 'high' ? 'high' : 'normal', status: 'open', source: 'ai', sourceId: s.id });
      break;
    case 'nudge.create':
      create('reminder', { title, why: str(p.why, 1000) || s.rationale || undefined, on: edits.date ?? p.on, memberIds: s.subjectRef ? [s.subjectRef] : [] });
      break;
    case 'teamEvent.create':
      create('teamEvent', { title, kind: ['team building', 'knowledge share', 'celebration', 'offsite', 'other'].includes(p.kind) ? p.kind : 'team building',
        date: edits.date ?? p.date, attendeeIds: [], notes: s.rationale || undefined, status: 'planned' });
      break;
    case 'pipeline.candidate': {
      const o = look.find('opportunity', codes[str(p.opportunityRef)] ?? '');
      if (!o) throw new Error('That opportunity no longer exists.');
      if (!o.candidateIds.includes(s.subjectRef!)) change(o, { candidateIds: [...o.candidateIds, s.subjectRef] });
      label = `AI: proposed for ${o.name}`;
      break;
    }
    case 'report.narrative': {
      const draft = look.list('report').filter(r => r.status === 'draft' && r.kind !== 'yearInReview').sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
      if (!draft) throw new Error('Generate this week\'s report first (Reports), then accept the text.');
      const n = draft.narrative;
      change(draft, { narrative: {
        headline: str(p.headline, 200) || n.headline,
        highlights: strs(p.highlights, 3).length ? strs(p.highlights, 3) : n.highlights, risks: strs(p.risks, 3).length ? strs(p.risks, 3) : n.risks,
        asks: strs(p.asks, 3).length ? strs(p.asks, 3) : n.asks, nextFocus: strs(p.nextFocus, 3).length ? strs(p.nextFocus, 3) : n.nextFocus,
      } });
      label = 'AI: text added to the draft report';
      break;
    }
    case 'lead.tip':
    case 'forecast':
      label = s.kind === 'lead.tip' ? 'Kept the lead tip' : 'Kept the forecast';
      break;
  }
  // every change must pass the normal record rules
  for (const c of changes) {
    if (c.next === 'delete' || c.next === 'purge') continue;
    const { errors } = checkRecord({ ...c.next, id: c.id, type: c.type, createdAt: '', updatedAt: '', rev: 0, dev: '' } as unknown as AnyRecord);
    if (errors.length) throw new Error(errors.join(' '));
  }
  const edited = !!(edits.title || edits.date || edits.hours !== undefined);
  changes.push({ id: s.id, type: 'aiSuggestion', next: { ...stripBase(s), status: edited ? 'edited' : 'accepted', applied, decidedOn: today } });
  return { changes, applied, label };
}

/** Undo every accepted suggestion of one import as a batch (AIX-05): created records go, changed ones go back. */
export function planBatchUndo(exchangeId: string, look: Lookup): Change[] {
  const out: Change[] = [];
  for (const s of look.list('aiSuggestion').filter(x => x.exchangeId === exchangeId && (x.status === 'accepted' || x.status === 'edited'))) {
    for (const c of s.applied?.created ?? []) if (look.find(c.type, c.id)) out.push({ id: c.id, type: c.type, next: 'delete' });
    for (const b of s.applied?.before ?? []) if (look.find(b.type, b.id)) out.push({ id: b.id, type: b.type, next: b.next });
    out.push({ id: s.id, type: 'aiSuggestion', next: { ...stripBase(s), status: 'new', applied: undefined, decidedOn: undefined } });
  }
  return out;
}

export const insightsAge = (x: AiExchange, today: ISODate) => daysBetween(x.createdAt.slice(0, 10), today);
export const latestImport = (all: AiExchange[]) => all.filter(x => x.direction === 'import').sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
export const dueSoon = (d: ISODate, today: ISODate) => d <= addDays(today, 7);
