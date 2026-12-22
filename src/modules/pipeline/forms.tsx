// Pipeline forms: an opportunity (PIP-01), the manager log (PIP-02) and "Ask my manager" (PIP-04).
import { useState } from 'preact/hooks';
import { addDays, formatDate, todayISO } from '../../core/dates';
import { ulid } from '../../core/ids';
import { stripBase } from '../../core/commands/commands';
import { bestFit, isOpenOpp, readiness } from '../../core/calc/pipeline';
import {
  OPPORTUNITY_STATUS_LABELS, SKILL_LEVEL_LABELS, STATUS_PROBABILITY, type Member, type Opportunity, type OpportunityRole, type OpportunityStatus,
} from '../../core/model/types';
import { allOpportunities, allSkills, staffingCtx } from '../../app/data';
import { app, run, stakeholders } from '../../app/state';
import { Area, DateField, Errors, NumberField, Select, Text, useForm } from '../../ui/form';
import { Icon } from '../../ui/icons';
import { Sheet } from '../../ui/Sheet';

const statusOptions = (Object.keys(OPPORTUNITY_STATUS_LABELS) as OpportunityStatus[]).map(s => ({ value: s, label: OPPORTUNITY_STATUS_LABELS[s] }));
const levelOptions = [1, 2, 3, 4].map(l => ({ value: String(l), label: `${l} · ${SKILL_LEVEL_LABELS[l]}` }));
/** Who usually tells you about work: managers first, then staffing, leadership, PMs. */
function sources() {
  const rank: Record<string, number> = { manager: 0, staffing: 1, leadership: 2, pm: 3 };
  return stakeholders().slice().sort((a, b) => (rank[a.relation] ?? 9) - (rank[b.relation] ?? 9) || a.name.localeCompare(b.name));
}
export const managerOf = () => stakeholders().find(s => s.relation === 'manager');

export function RolesEditor({ roles, set }: { roles: OpportunityRole[]; set: (r: OpportunityRole[]) => void }) {
  const skills = allSkills();
  const upd = (i: number, patch: Partial<OpportunityRole>) => set(roles.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <div class="field">
      <span class="label">Needed roles</span>
      <div class="opp-roles">
        {roles.map((r, i) => (
          <div class="opp-role" key={r.id}>
            <div class="row2">
              <Text label={`Role ${i + 1} (optional name)`} value={r.title ?? ''} set={v => upd(i, { title: v || undefined })} maxLength={80} placeholder="e.g. CAP developer" />
              <div class="row2">
                <Select label="Level" value={String(r.level)} set={v => upd(i, { level: Number(v) as 1 | 2 | 3 | 4 })} options={levelOptions} />
                <NumberField label="People" value={r.count} set={v => upd(i, { count: v ?? 1 })} min={1} max={20} />
              </div>
            </div>
            {skills.length ? (
              <div class="toggle-chips" role="group" aria-label={`Skills for role ${i + 1}`}>
                {skills.map(s => { const on = r.skillIds.includes(s.id); return <button key={s.id} type="button" aria-pressed={on} class={on ? 'on' : ''} onClick={() => upd(i, { skillIds: on ? r.skillIds.filter(x => x !== s.id) : [...r.skillIds, s.id] })}>{s.name}</button>; })}
              </div>
            ) : <p class="faint xs" style={{ margin: 0 }}>No skills yet: add them under <a href="#/skills/catalog">Skills → Catalog</a> to match people.</p>}
            <div class="actions end"><button type="button" class="btn sm ghost danger" onClick={() => set(roles.filter((_, j) => j !== i))}>Remove role</button></div>
          </div>
        ))}
        <div><button type="button" class="btn sm" onClick={() => set([...roles, { id: ulid().slice(-8), skillIds: [], level: 3, count: 1 }])}><Icon name="plus" />Role</button></div>
      </div>
    </div>
  );
}

export function OpportunityForm({ opp, onClose, onSaved }: { opp?: Opportunity; onClose: () => void; onSaved?: (o: Opportunity) => void }) {
  const mgr = managerOf();
  const [f, set] = useForm({
    name: opp?.name ?? '', client: opp?.client ?? '', source: opp?.sourceStakeholderId ?? mgr?.id ?? '',
    status: (opp?.status ?? 'heard') as OpportunityStatus, probability: opp?.probability as number | undefined,
    expectedStart: opp?.expectedStart, weeks: opp?.weeks, followUpOn: opp?.followUpOn ?? (opp ? undefined : addDays(todayISO(), 14)),
    roles: opp?.roles ?? [] as OpportunityRole[], note: '',
  });
  const [problems, setProblems] = useState<string[]>([]);
  const setStatus = (s: OpportunityStatus) => {
    // the probability follows the status unless it was changed by hand
    const auto = f.probability === undefined || f.probability === STATUS_PROBABILITY[f.status];
    set('status', s);
    if (auto) set('probability', STATUS_PROBABILITY[s]);
  };
  const save = async (e?: Event) => {
    e?.preventDefault();
    const today = todayISO();
    const fields = {
      name: f.name, client: f.client || undefined, sourceStakeholderId: f.source || undefined, status: f.status,
      probability: f.probability ?? STATUS_PROBABILITY[f.status], expectedStart: f.expectedStart, weeks: f.weeks, followUpOn: f.followUpOn,
      roles: f.roles, candidateIds: opp?.candidateIds ?? [], log: [...(opp?.log ?? []), ...(f.note.trim() ? [{ on: today, text: f.note.trim() }] : [])],
      projectId: opp?.projectId,
    };
    const label = opp ? `Saved ${f.name}` : `Added ${f.name || 'opportunity'} to the pipeline`;
    const res = await run(label, () => (opp ? app.cmd.update('opportunity', opp.id, fields, label) : app.cmd.create('opportunity', fields, label)));
    if (res.ok) { onSaved?.(res.value as Opportunity); onClose(); } else setProblems(res.problems);
  };
  return (
    <Sheet title={opp ? 'Edit opportunity' : 'New opportunity'} onClose={onClose}
      footer={<><span class="spacer" /><button type="button" class="btn" onClick={onClose}>Cancel</button><button type="submit" form="opp-form" class="btn primary">Save</button></>}>
      <form id="opp-form" class="form" onSubmit={save}>
        <Errors list={problems} />
        <div class="row2">
          <Text label="Name" value={f.name} set={v => set('name', v)} maxLength={120} autoFocus={!opp} placeholder="e.g. S/4 extension for ACME" />
          <Text label="Client / area (optional)" value={f.client} set={v => set('client', v)} maxLength={120} />
        </div>
        <div class="row2">
          <Select label="Status" value={f.status} set={v => setStatus(v as OpportunityStatus)} options={statusOptions} />
          <NumberField label="Probability (%)" value={f.probability ?? STATUS_PROBABILITY[f.status]} set={v => set('probability', v)} min={0} max={100} step={5} />
        </div>
        <div class="row2">
          <DateField label="Expected start" value={f.expectedStart} set={v => set('expectedStart', v)} />
          <NumberField label="Duration (weeks)" value={f.weeks} set={v => set('weeks', v)} min={1} max={520} />
        </div>
        <div class="row2">
          <Select label="Heard from" value={f.source} set={v => set('source', v)} options={[{ value: '', label: '—' }, ...sources().map(s => ({ value: s.id, label: `${s.name}${s.role ? ` (${s.role})` : ''}` }))]} />
          <DateField label="Next follow-up" value={f.followUpOn} set={v => set('followUpOn', v)} />
        </div>
        <RolesEditor roles={f.roles} set={v => set('roles', v)} />
        <Area label={opp ? 'Add to the log (optional)' : 'What you learned (optional)'} rows={2} value={f.note} set={v => set('note', v)} maxLength={2000} />
      </form>
    </Sheet>
  );
}

/**
 * Manager log (PIP-02): after a conversation, "what did I learn about upcoming work?" → a log line on an opportunity
 * (new or existing), its status and dates, and optionally a point for the manager.
 */
export function ManagerLogSheet({ onClose, oppId }: { onClose: () => void; oppId?: string }) {
  const today = todayISO();
  const opps = allOpportunities().filter(isOpenOpp).sort((a, b) => a.name.localeCompare(b.name));
  const first = (oppId && opps.find(o => o.id === oppId)) || undefined;
  const mgr = managerOf();
  const init = (o?: Opportunity) => ({
    source: o?.sourceStakeholderId ?? mgr?.id ?? '', on: today, target: o?.id ?? (opps.length ? '' : '__new'), name: '', client: '',
    text: '', status: (o?.status ?? 'heard') as OpportunityStatus, expectedStart: o?.expectedStart as string | undefined, followUpOn: addDays(today, 14) as string | undefined, point: '',
  });
  const [f, set, setAll] = useForm<ReturnType<typeof init>>(init(first));
  const [problems, setProblems] = useState<string[]>([]);
  const [saved, setSaved] = useState(0);
  const pick = (id: string) => {
    const o = opps.find(x => x.id === id);
    setAll({ ...f, target: id, status: o?.status ?? 'heard', expectedStart: o?.expectedStart });
  };
  const save = async (another: boolean) => {
    const errs: string[] = [];
    if (!f.target) errs.push('Pick the opportunity, or "+ New opportunity".');
    if (f.target === '__new' && !f.name.trim()) errs.push('Name the new opportunity.');
    if (!f.text.trim()) errs.push('What did you learn?');
    setProblems(errs);
    if (errs.length) return;
    const entry = { on: f.on, text: f.text.trim() };
    const ex = opps.find(o => o.id === f.target);
    const statusChanged = !ex || ex.status !== f.status;
    const prob = ex && !statusChanged ? ex.probability : STATUS_PROBABILITY[f.status];
    const label = ex ? `Logged news on ${ex.name}` : `Added ${f.name.trim()} to the pipeline`;
    const changes: { id: string; type: 'opportunity' | 'openPoint'; next: Record<string, unknown> }[] = [];
    if (ex) {
      changes.push({ id: ex.id, type: 'opportunity', next: { ...stripBase(ex), log: [...ex.log, entry], status: f.status, probability: prob, expectedStart: f.expectedStart, followUpOn: f.followUpOn, sourceStakeholderId: ex.sourceStakeholderId ?? (f.source || undefined) } });
    } else {
      changes.push({ id: ulid(), type: 'opportunity', next: { name: f.name.trim(), client: f.client || undefined, sourceStakeholderId: f.source || undefined, log: [entry], status: f.status, probability: prob, expectedStart: f.expectedStart, followUpOn: f.followUpOn, roles: [], candidateIds: [] } });
    }
    if (f.point.trim()) {
      const src = stakeholders().find(s => s.id === f.source);
      changes.push({ id: ulid(), type: 'openPoint', next: {
        title: f.point.trim(), owner: src ? { kind: 'stakeholder', id: src.id } : { kind: 'me' }, audience: 'manager', memberIds: [], priority: 'normal', status: 'open', source: 'managerOneOnOne',
      } });
    }
    const res = await run(label, () => app.cmd.apply(label, changes));
    if (!res.ok) { setProblems(res.problems); return; }
    if (another) { setSaved(saved + 1); setAll({ ...init(), source: f.source, on: f.on }); } else onClose();
  };
  return (
    <Sheet title="What did I learn about upcoming work?" onClose={onClose}
      footer={<><span class="spacer" /><button type="button" class="btn" onClick={() => save(true)}>Save and add another</button><button type="button" class="btn primary" onClick={() => save(false)}>Save</button></>}>
      <form class="form" onSubmit={e => { e.preventDefault(); void save(false); }}>
        <Errors list={problems} />
        {saved > 0 && <p class="notice ok small" style={{ margin: 0 }}>{saved} saved. Next one:</p>}
        <div class="row2">
          <Select label="From" value={f.source} set={v => set('source', v)} options={[{ value: '', label: '—' }, ...sources().map(s => ({ value: s.id, label: s.name }))]} />
          <DateField label="On" value={f.on} set={v => set('on', v || today)} />
        </div>
        <Select label="About" value={f.target} set={pick} options={[{ value: '', label: 'Pick…' }, ...opps.map(o => ({ value: o.id, label: o.name + (o.client ? ` (${o.client})` : '') })), { value: '__new', label: '+ New opportunity…' }]} />
        {f.target === '__new' && (
          <div class="row2">
            <Text label="New opportunity name" value={f.name} set={v => set('name', v)} maxLength={120} autoFocus />
            <Text label="Client / area (optional)" value={f.client} set={v => set('client', v)} maxLength={120} />
          </div>
        )}
        <Area label="What I learned" rows={3} value={f.text} set={v => set('text', v)} maxLength={2000} placeholder="Who, what, when, which skills, who decides" />
        <div class="row2">
          <Select label="Status now" value={f.status} set={v => set('status', v as OpportunityStatus)} options={statusOptions} />
          <DateField label="Expected start" value={f.expectedStart} set={v => set('expectedStart', v)} />
        </div>
        <DateField label="Follow up on" value={f.followUpOn} set={v => set('followUpOn', v)} />
        <Text label="Point for my manager (optional)" value={f.point} set={v => set('point', v)} maxLength={200} placeholder="e.g. Confirm whether ACME needs Fiori too" />
      </form>
    </Sheet>
  );
}

/** "Ask my manager about X for Y" (PIP-04): a manager point with the readiness, and X becomes a candidate. */
export function AskManagerSheet({ member, opp, onClose }: { member: Member; opp?: Opportunity; onClose: () => void }) {
  const today = todayISO();
  const r = readiness(member, today, staffingCtx());
  const assess = staffingCtx().growth.assessments;
  const opps = allOpportunities().filter(isOpenOpp).map(o => ({ o, fit: bestFit(member.id, o, assess) })).sort((a, b) => b.fit - a.fit || a.o.name.localeCompare(b.o.name));
  const n = member.shortName || member.name;
  const text = (oid: string) => {
    const o = opps.find(x => x.o.id === oid)?.o;
    return o ? `Propose ${n} for ${o.name}${o.expectedStart ? ` from ${formatDate(o.expectedStart, { year: false })}` : ''} (readiness ${r.score}/100)`
      : `Staffing for ${n}: what is coming up? (readiness ${r.score}/100)`;
  };
  const startOpp = opp?.id ?? opps.find(x => x.fit >= 50)?.o.id ?? '';
  const [f, set, setAll] = useForm({ opp: startOpp, title: text(startOpp), due: addDays(today, 7) as string | undefined });
  const [problems, setProblems] = useState<string[]>([]);
  const mgr = managerOf();
  const save = async (e?: Event) => {
    e?.preventDefault();
    if (!f.title.trim()) { setProblems(['Write the ask.']); return; }
    const o = opps.find(x => x.o.id === f.opp)?.o;
    const detail = [`Readiness ${r.score}/100.`, r.missing.length ? `Still to do: ${r.missing.slice(0, 3).map(x => x.label.toLowerCase()).join('; ')}.` : 'Checklist complete.'].join(' ');
    const changes: { id: string; type: 'openPoint' | 'opportunity'; next: Record<string, unknown> }[] = [{ id: ulid(), type: 'openPoint', next: {
      title: f.title.trim(), detail, owner: mgr ? { kind: 'stakeholder', id: mgr.id } : { kind: 'me' }, audience: 'manager', memberIds: [member.id],
      due: f.due, priority: 'normal', status: 'open', source: 'self',
    } }];
    if (o && !o.candidateIds.includes(member.id)) {
      changes.push({ id: o.id, type: 'opportunity', next: { ...stripBase(o), candidateIds: [...o.candidateIds, member.id] } });
    }
    const label = `Asked your manager about ${n}`;
    const res = await run(label, () => app.cmd.apply(label, changes));
    if (res.ok) onClose(); else setProblems(res.problems);
  };
  return (
    <Sheet title={`Ask my manager about ${n}`} onClose={onClose}
      footer={<><span class="spacer" /><button type="button" class="btn" onClick={onClose}>Cancel</button><button type="submit" form="ask-form" class="btn primary">Add to manager points</button></>}>
      <form id="ask-form" class="form" onSubmit={save}>
        <Errors list={problems} />
        <p class="muted small" style={{ margin: 0 }}>A concrete ask works better than "any projects?". Readiness {r.score}/100{r.missing.length ? `; still to do: ${r.missing.slice(0, 2).map(x => x.label.toLowerCase()).join(', ')}` : ''}.</p>
        <Select label="For" value={f.opp} set={v => setAll({ ...f, opp: v, title: text(v) })}
          options={[{ value: '', label: 'No specific opportunity' }, ...opps.map(({ o, fit }) => ({ value: o.id, label: `${o.name}${o.roles.length ? ` · fit ${fit}%` : ''}` }))]} />
        <Text label="The ask" value={f.title} set={v => set('title', v)} maxLength={200} />
        <DateField label="Follow up by" value={f.due} set={v => set('due', v)} />
        {!mgr && <p class="faint xs" style={{ margin: 0 }}>Tip: add your manager under <a href="#/stakeholders">Stakeholders</a> so asks show as theirs.</p>}
      </form>
    </Sheet>
  );
}
