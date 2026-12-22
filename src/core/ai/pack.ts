// AI pack export (PRD §6.19, AIX-01/02/03): a self-explaining JSON file for an AI assistant.
// Pseudonymised by default: people P1…Pn, the lead ME, stakeholders S1…, projects J1…, opportunities OP1…, goals G1…;
// names inside texts are replaced too, clients are left out. The code → id map stays in the app.
import { addDays, daysBetween, type ISODate } from '../dates';
import type { AiPackOptions, Member } from '../model/types';
import { AI_KINDS } from '../model/types';
import { BENCH_PCT, benchWeeks, dataFrom, weekAlloc, weekLoad } from '../calc/alloc';
import { goalView } from '../calc/goals';
import { certifications, hoursIn, itemHours, pace } from '../calc/learning';
import { isOpen, managerIds, weekStartOf, type TeamData } from '../calc/people';
import { isOpenOpp, readiness } from '../calc/pipeline';
import { objectiveView } from '../calc/plan';
import { compliance } from '../calc/timesheets';

export const PACK_FORMAT = 'team-compass.ai-pack';
export const INSIGHTS_FORMAT = 'team-compass.ai-insights';
export const PROMPT = 'Please follow the instructions inside the attached file and reply with the JSON file it describes.';
export const DEFAULT_OPTIONS: AiPackOptions = { scope: 'team', horizonWeeks: 12, pseudonymise: true, freeText: false, purpose: 'full review' };

export const INSTRUCTIONS = `You are helping a team lead plan their team. This file contains their team data
(pseudonymised: P1..Pn are people, ME is the lead, S1.. stakeholders, J1.. projects, OP1.. opportunities, G1.. goals)
and a "purpose". Today's date is in "today".

Do:
1. Read "options.purpose" and focus on it. For "full review" cover staffing, learning paths, goals, workload balance,
   team building and lead coaching.
2. Base every suggestion on the data. Cite the numbers you used in "rationale".
3. Prefer small, concrete, measurable next steps with dates within the horizon ("options.horizonWeeks" from "today").
4. Give special attention to people on the bench: readiness gaps, learning steps, demos, and concrete asks the lead
   can bring to their manager.
5. For lead coaching, suggest specific behaviours to try this week.

Answer with ONE JSON document that validates against "responseSchema":
  format "${INSIGHTS_FORMAT}", version 1, basedOnExportId = this exportId, generatedAt, summary (<= 120 words),
  suggestions[], forecasts[], risks[], leadCoaching[]. Use only the allowed suggestion kinds and the payload fields
  listed in "suggestionKinds". Refer to people only by their codes (P1, ME), to goals by G-codes, to opportunities by
  OP-codes and to skills by their exact names from "skills". Dates are YYYY-MM-DD.
  Never suggest deleting data or changing names.
Return the JSON as a downloadable file named team-compass-ai-insights-<today>.json (or as a single JSON code block).`;

/** What each kind's payload holds (shown to the AI, checked on import). */
export const KIND_PAYLOADS: Record<string, string> = {
  'goal.create': 'personRef required. payload { title, why?, category? (project-readiness|skill|certification|visibility|delivery|personal|lead), start? , due, keyResults: [{ metric, unit (%|hours|count|level|bool), baseline, target }] }',
  'goal.keyResult.update': 'payload { goalRef: "G3", keyResultId, value }',
  'learning.create': 'personRef required. payload { title, kind (course|certification|hands-on|reading|session-given|session-attended|mentoring), plannedHours?, due?, skills?: [skill names], path?, provider?, url? }',
  'learningPath.create': 'personRef required. payload { path, items: [{ title, kind, plannedHours?, due?, skills? }] } (in order)',
  'skill.target': 'personRef required. payload { skill (exact name), target (0-4), by? }',
  'openPoint.create': 'payload { title, kind? (team|manager|member|private), due?, detail? }; personRef = who it is about (optional)',
  'nudge.create': 'payload { title, on (date to remind), why? }; personRef optional',
  'pipeline.candidate': 'personRef required. payload { opportunityRef: "OP2" }',
  'teamEvent.create': 'payload { title, date, kind? }',
  'report.narrative': 'payload { headline?, highlights?: [max 3], risks?: [max 3], asks?: [max 3], nextFocus?: [max 3] } for the current draft report',
  'lead.tip': 'payload { tryThisWeek? } (title = the tip, rationale = why)',
  forecast: 'payload { horizon?, items: [{ title?, eta?, expected?, confidence?, why? }] }',
};

export const RESPONSE_SCHEMA = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  type: 'object',
  required: ['format', 'version', 'basedOnExportId', 'suggestions'],
  properties: {
    format: { const: INSIGHTS_FORMAT },
    version: { const: 1 },
    basedOnExportId: { type: 'string' },
    generatedAt: { type: 'string' },
    summary: { type: 'string', maxLength: 1200 },
    suggestions: {
      type: 'array', maxItems: 60,
      items: {
        type: 'object', required: ['kind', 'title'],
        properties: {
          id: { type: 'string' }, kind: { enum: AI_KINDS }, personRef: { type: 'string' }, priority: { enum: ['high', 'medium', 'low'] },
          title: { type: 'string' }, rationale: { type: 'string' }, payload: { type: 'object' },
        },
      },
    },
    forecasts: { type: 'array', items: { type: 'object', required: ['kind', 'items'], properties: { kind: { type: 'string' }, personRef: { type: 'string' }, horizon: { type: 'string' }, items: { type: 'array', items: { type: 'object' } } } } },
    risks: { type: 'array', items: { type: 'object', required: ['title'], properties: { title: { type: 'string' }, personRef: { type: 'string' }, severity: { enum: ['high', 'medium', 'low'] }, mitigation: { type: 'string' } } } },
    leadCoaching: { type: 'array', items: { type: 'object', required: ['title'], properties: { title: { type: 'string' }, why: { type: 'string' }, tryThisWeek: { type: 'string' } } } },
  },
};

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Replaces names with codes, whole words, longest first. */
export function makeScrubber(pairs: [string, string][]): (s: string | undefined) => string | undefined {
  const list = pairs.filter(([n]) => n && n.trim().length >= 2).sort((a, b) => b[0].length - a[0].length);
  if (!list.length) return s => s;
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(${list.map(([n]) => escapeRe(n.trim())).join('|')})(?![\\p{L}\\p{N}])`, 'giu');
  const map = new Map(list.map(([n, c]) => [n.trim().toLowerCase(), c]));
  return s => (s === undefined ? s : s.replace(re, m => map.get(m.toLowerCase()) ?? m));
}

export interface Pack { pack: Record<string, unknown>; pseudonyms: Record<string, string>; counts: Record<string, number> }

export function buildPack(td: TeamData, o: AiPackOptions, exportId: string, now = new Date()): Pack {
  const today = td.today;
  const pseudo = o.pseudonymise;
  const all = td.members.filter(m => !m.isMe);
  const people: Member[] = o.scope === 'me' ? [] : o.scope === 'members' ? all.filter(m => o.memberIds?.includes(m.id)) : all;
  const withMe = !!td.me && (o.scope === 'me' || o.purpose === 'lead coaching' || o.purpose === 'full review');
  const codes: Record<string, string> = {};               // id → code
  const pseudonyms: Record<string, string> = {};          // code → id
  const put = (id: string, code: string) => { codes[id] = code; pseudonyms[code] = id; return code; };
  people.forEach((m, i) => put(m.id, `P${i + 1}`));
  if (td.me) put(td.me.id, 'ME');
  td.stakeholders.forEach((s, i) => put(s.id, `S${i + 1}`));
  (td.alloc?.projects ?? []).forEach((p, i) => put(p.id, `J${i + 1}`));
  const opps = (td.pipeline?.opportunities ?? []).filter(x => isOpenOpp(x) || (x.updatedAt.slice(0, 10) >= addDays(today, -90)));
  opps.forEach((x, i) => put(x.id, `OP${i + 1}`));
  const goals = (td.growth?.goals ?? []).filter(g => (codes[g.memberId] && (g.status === 'active' || g.status === 'draft')));
  goals.forEach((g, i) => put(g.id, `G${i + 1}`));
  const ref = (id?: string) => (id ? codes[id] ?? (pseudo ? undefined : id) : undefined);

  const names: [string, string][] = [];
  if (pseudo) {
    for (const m of [...all, ...(td.me ? [td.me] : [])]) {
      const c = codes[m.id] ?? 'someone';
      names.push([m.name, c], [m.shortName, c], ...m.aliases.map(a => [a, c] as [string, string]));
      const first = m.name.split(/\s+/)[0]; if (first && first.length >= 3) names.push([first, c]);
    }
    for (const s of td.stakeholders) { names.push([s.name, codes[s.id]]); const f = s.name.split(/\s+/)[0]; if (f.length >= 3) names.push([f, codes[s.id]]); }
    for (const p of td.alloc?.projects ?? []) names.push([p.name, codes[p.id]]);
    for (const x of td.pipeline?.opportunities ?? []) if (x.client) names.push([x.client, 'a client']);
    if (td.settings.teamName) names.push([td.settings.teamName, 'the team']);
  }
  const t = makeScrubber(names);
  const skillName = (id: string) => td.pipeline?.skills.find(s => s.id === id)?.name ?? id;
  const g = td.growth;
  const ws = weekStartOf(today, td.settings.weekStart);
  const weeks = Array.from({ length: Math.min(52, Math.max(1, Math.ceil(o.horizonWeeks))) }, (_, i) => addDays(ws, 7 * i));
  const from = td.alloc ? dataFrom(td.alloc, (td.batches ?? []).filter(b => !b.undoneAt).map(b => b.window.from)) : undefined;
  const mgr = managerIds(td.stakeholders);
  const hasAlloc = !!td.alloc && td.alloc.allocations.length > 0;

  const person = (m: Member) => {
    const out: Record<string, unknown> = { ref: codes[m.id] };
    if (!pseudo) out.name = m.name;
    if (m.role) out.role = t(m.role);
    if (m.level) out.level = m.level;
    out.track = m.track;
    if (m.sapSince) out.sapYears = Math.round(daysBetween(m.sapSince, today) / 36.5) / 10;
    if (m.joinedTeamOn) out.inTeamSince = m.joinedTeamOn.slice(0, 7);
    if (g) {
      out.skills = g.assessments.filter(a => a.memberId === m.id).map(a => ({ skill: skillName(a.skillId), level: a.level, target: a.target, targetBy: a.targetBy }));
      out.goals = g.goals.filter(x => x.memberId === m.id && codes[x.id]).map(x => {
        const v = goalView(x, g, today);
        return { ref: codes[x.id], title: t(x.title), category: x.category, status: x.status, start: x.start, due: x.due, progress: v.progress, expected: v.expected, health: v.health,
          keyResults: x.keyResults.map(k => ({ keyResultId: k.id, metric: t(k.metric), unit: k.unit, baseline: k.baseline, target: k.target, current: v.values[k.id] ?? k.current, direction: k.direction })) };
      });
      out.learning = {
        hoursPerWeekLast4Weeks: pace(g.logs, m.id, today), hoursLast90Days: hoursIn(g.logs, m.id, addDays(today, -90), today),
        items: g.items.filter(i => i.memberId === m.id && i.status !== 'dropped').map(i => ({ title: t(i.title), kind: i.kind, status: i.status, path: t(i.path), plannedHours: i.plannedHours, hoursDone: itemHours(g.logs, i.id), due: i.due, doneOn: i.doneOn, skills: i.skillIds.map(skillName) })),
        certificationsPassed: certifications(g.items, m.id).filter(c => c.cert?.result === 'pass').map(c => t(c.title)),
      };
    }
    if (hasAlloc && !m.isMe) {
      out.allocation = weeks.map(w => { const a = weekAlloc(m, w, td.alloc!); return { week: w, confirmedPct: a.confirmed, tentativePct: a.tentative, projects: a.parts.map(p => ref(p.allocation.projectId)).filter(Boolean) }; });
      const b = benchWeeks(m, today, td.alloc!, from);
      out.onBench = weekAlloc(m, ws, td.alloc!).confirmed < BENCH_PCT;
      if (b) out.benchWeeks = b.weeks;
      out.workloadLast8Weeks = Array.from({ length: 8 }, (_, i) => addDays(ws, -7 * (8 - i))).map(w => ({ week: w, loadPct: weekLoad(m, w, td.alloc!).load })).filter(x => x.loadPct !== undefined);
    }
    if (g && !m.isMe) { const r = readiness(m, today, { growth: g, points: td.points, managers: mgr }); out.readiness = { score: r.score, missing: r.missing.map(x => x.label) }; }
    out.leaveAhead = (td.alloc?.leaves ?? []).filter(l => l.memberId === m.id && l.status !== 'cancelled' && l.end >= today && l.start <= addDays(today, 7 * o.horizonWeeks)).map(l => ({ start: l.start, end: l.end }));
    out.winsLast90Days = td.wins.filter(w => w.memberIds.includes(m.id) && w.date >= addDays(today, -90)).map(w => ({ date: w.date, title: t(w.title), size: w.size, category: w.category, ...(o.freeText && w.detail ? { detail: t(w.detail) } : {}) }));
    const last = td.oneOnOnes.filter(x => x.withMemberId === m.id && x.status === 'done').map(x => x.date).sort().at(-1);
    if (last) out.lastOneOnOne = last;
    if (o.freeText) out.notes = td.notes.filter(n => n.memberIds.includes(m.id) && n.date >= addDays(today, -90)).map(n => ({ date: n.date, text: t(n.text) }));
    return out;
  };

  const pack: Record<string, unknown> = {
    format: PACK_FORMAT, version: 1, exportId, createdAt: now.toISOString(), today,
    options: { scope: o.scope, horizonWeeks: o.horizonWeeks, pseudonymise: pseudo, freeText: o.freeText, purpose: o.purpose },
    instructions: INSTRUCTIONS,
    suggestionKinds: KIND_PAYLOADS,
    responseSchema: RESPONSE_SCHEMA,
    team: {
      ...(pseudo ? {} : { name: td.settings.teamName }), workingDays: td.settings.workingDays, hoursPerDay: td.settings.hoursPerDay,
      benchThresholdPct: BENCH_PCT, size: all.length,
      timesheetsOnTimePct3Months: compliance(td.timesheetChecks ?? [], all.map(m => m.id), addDays(today, -91), today).pct,
    },
    skills: (td.pipeline?.skills ?? []).map(s => ({ name: s.name, category: s.category })),
    people: people.map(person),
    ...(withMe && td.me ? { lead: { ...person(td.me), reflections: td.reflections.filter(r => r.weekStart >= addDays(today, -56)).map(r => ({ week: r.weekStart, energy: r.energy, ...(o.freeText ? { wentWell: t(r.wentWell), avoided: t(r.avoided), nextWeek: t(r.nextWeek) } : {}) })) } } : {}),
    stakeholders: td.stakeholders.map(s => ({ ref: codes[s.id], relation: s.relation, ...(pseudo ? {} : { name: s.name, role: s.role }) })),
    projects: (td.alloc?.projects ?? []).map(p => ({ ref: codes[p.id], kind: p.kind, ...(pseudo ? {} : { name: p.name }) })),
    pipeline: opps.map(x => ({ ref: codes[x.id], name: t(x.name), ...(pseudo ? {} : { client: x.client }), status: x.status, probability: x.probability, expectedStart: x.expectedStart, weeks: x.weeks,
      roles: x.roles.map(r => ({ title: t(r.title), skills: r.skillIds.map(skillName), level: r.level, count: r.count })), candidates: x.candidateIds.map(ref).filter(Boolean),
      heardFrom: ref(x.sourceStakeholderId), ...(o.freeText ? { log: x.log.slice(-5).map(l => ({ on: l.on, text: t(l.text) })) } : {}) })),
    openPoints: td.points.filter(isOpen).filter(p => o.freeText || p.audience !== 'private').map(p => ({
      title: t(p.title), kind: p.audience, owner: p.owner.kind === 'me' ? 'ME' : ref(p.owner.id), about: p.memberIds.map(ref).filter(Boolean), due: p.due, ageDays: daysBetween(p.createdAt.slice(0, 10), today),
      ...(o.freeText && p.detail ? { detail: t(p.detail) } : {}) })),
    yearObjectives: (td.objectives ?? []).filter(x => x.status === 'active').map(x => { const v = objectiveView(x, td); return { code: x.code, title: t(x.title), keyResults: v.krs.map(k => ({ label: t(k.kr.label), value: k.value, target: k.kr.target, direction: k.kr.direction })) }; }),
  };
  const counts = { people: people.length, goals: goals.length, opportunities: opps.length, openPoints: (pack.openPoints as unknown[]).length };
  return { pack, pseudonyms, counts };
}

export const packFileName = (today: ISODate) => `team-compass-ai-pack-${today}.json`;
