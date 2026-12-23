// Add / edit an open point (PRD OPN-01). Owner = me, a member or a stakeholder; audience = team, manager, member, private.
import { useState } from 'preact/hooks';
import { addDays, todayISO } from '../../core/dates';
import { AUDIENCE_LABELS, POINT_STATUS_LABELS, type OpenPoint, type PointAudience, type PointOwner, type PointStatus } from '../../core/model/types';
import { app, members, run, settings, stakeholders } from '../../app/state';
import { allPoints, allocCtx, allSkills } from '../../app/data';
import { DELEGATION_LEVELS, delegateCandidates } from '../../core/calc/team';
import { weekStartOf } from '../../core/calc/people';
import { Area, DateField, Errors, Seg, Select, Text, useForm, Check } from '../../ui/form';
import { MemberPicker } from '../../ui/pickers';
import { Sheet } from '../../ui/Sheet';
import { confirmDialog } from '../../ui/dialog';

const ownerKey = (o: PointOwner) => (o.kind === 'me' ? 'me' : `${o.kind}:${o.id}`);
const keyOwner = (k: string): PointOwner => {
  if (k === 'me') return { kind: 'me' };
  const [kind, id] = k.split(':');
  return kind === 'member' ? { kind: 'member', id } : { kind: 'stakeholder', id };
};

export interface PointDefaults { title?: string; due?: string; memberIds?: string[]; owner?: PointOwner; audience?: PointAudience; source?: OpenPoint['source']; sourceId?: string }

export function PointForm({ point, defaults, onClose, onSaved }: { point?: OpenPoint; defaults?: PointDefaults; onClose: () => void; onSaved?: (p: OpenPoint) => void }) {
  const [f, set] = useForm({
    title: point?.title ?? defaults?.title ?? '',
    detail: point?.detail ?? '',
    owner: ownerKey(point?.owner ?? defaults?.owner ?? { kind: 'me' }),
    audience: (point?.audience ?? defaults?.audience ?? (defaults?.memberIds?.length ? 'member' : 'team')) as PointAudience,
    memberIds: point?.memberIds ?? defaults?.memberIds ?? [],
    due: point?.due ?? defaults?.due,
    priority: point?.priority ?? 'normal',
    status: (point?.status ?? 'open') as PointStatus,
    resolution: point?.resolution ?? '',
    inReport: point?.inReport ?? false,
    delegLevel: point?.delegation?.level as number | undefined,
  });
  const [askDelegate, setAskDelegate] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const team = members();
  const ownerOptions = [
    { value: 'me', label: 'Me' },
    ...team.map(m => ({ value: `member:${m.id}`, label: m.name })),
    ...stakeholders().map(s => ({ value: `stakeholder:${s.id}`, label: `${s.name}${s.role ? ` (${s.role})` : ''}` })),
  ];
  const today = todayISO();

  const save = async (e?: Event) => {
    e?.preventDefault();
    if (busy) return;
    setBusy(true);
    const closing = (f.status === 'done' || f.status === 'dropped') && !(point && (point.status === 'done' || point.status === 'dropped'));
    const fields: Partial<OpenPoint> = {
      title: f.title, detail: f.detail, owner: keyOwner(f.owner), audience: f.audience, memberIds: f.memberIds, due: f.due,
      priority: f.priority, status: f.status, resolution: f.resolution, inReport: f.inReport,
      delegation: f.owner.startsWith('member:') && f.delegLevel ? { level: f.delegLevel as 1 | 2 | 3 | 4 | 5, to: f.owner.slice(7), on: point?.delegation?.on ?? today } : undefined,
      closedOn: f.status === 'done' || f.status === 'dropped' ? (closing ? today : point?.closedOn ?? today) : undefined,
      source: point?.source ?? defaults?.source ?? 'self', sourceId: point?.sourceId ?? defaults?.sourceId,
    };
    const label = point ? 'Saved point' : 'Added point';
    const res = point ? await run(label, () => app.cmd.update('openPoint', point.id, fields, label)) : await run(label, () => app.cmd.create('openPoint', fields, label));
    setBusy(false);
    if (res.ok) { onSaved?.(res.value); onClose(); } else setProblems(res.problems);
  };

  const remove = async () => {
    if (!point || !await confirmDialog({ title: 'Delete this point?', confirm: 'Delete', danger: true, body: <p>You can undo right after.</p> })) return;
    await run('Deleted point', () => app.cmd.remove('openPoint', point.id, 'Deleted point'));
    onClose();
  };

  const quickDue = (d: number) => set('due', addDays(today, d));

  return (
    <Sheet title={point ? 'Open point' : 'New open point'} onClose={onClose}
      footer={<>{point && <button type="button" class="btn ghost danger" onClick={remove}>Delete</button>}<span class="spacer" /><button type="button" class="btn" onClick={onClose}>Cancel</button><button type="submit" form="point-form" class="btn primary" disabled={busy}>Save</button></>}>
      <form id="point-form" class="form" onSubmit={save}>
        <Errors list={problems} />
        <Text label="What" value={f.title} set={v => set('title', v)} maxLength={200} autoFocus placeholder="e.g. Share the RAP course link" />
        <div class="row2">
          <Select label="Who does it" value={f.owner} set={v => set('owner', v)} options={ownerOptions} />
          <Select label="Kind" value={f.audience} set={v => set('audience', v as PointAudience)} options={(Object.keys(AUDIENCE_LABELS) as PointAudience[]).map(a => ({ value: a, label: AUDIENCE_LABELS[a] }))} />
        </div>
        {f.owner === 'me' && f.audience !== 'manager' && f.audience !== 'private' && team.length > 0 && (askDelegate ? (
          <div class="notice deleg">
            <div><strong>Could someone in the team do this as a growth opportunity?</strong></div>
            <ul class="list compact">{delegateCandidates(team, allPoints(), weekStartOf(today, settings().weekStart), allocCtx(), { text: `${f.title} ${f.detail}`, skills: allSkills(), assessments: app.repo.list('skillAssessment') }).slice(0, 3).map(c => (
              <li key={c.member.id} class="item"><div class="grow"><div class="t">{c.member.name}</div>
                <div class="s">{[c.skill ? `${c.skill.name} level ${c.skill.level}` : '', c.pct !== undefined ? `${c.pct} % allocated` : '', `${c.open} open point${c.open === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}</div></div>
                <button type="button" class="btn sm" onClick={() => { set('owner', `member:${c.member.id}`); set('delegLevel', 3); }}>Give to {c.member.shortName || c.member.name}</button></li>
            ))}</ul>
          </div>
        ) : <button type="button" class="btn sm ghost" style={{ justifySelf: 'start' }} onClick={() => setAskDelegate(true)}>Could someone in the team do this?</button>)}
        {f.owner.startsWith('member:') && (
          <Select label="Delegated? (level)" value={String(f.delegLevel ?? '')} set={v => set('delegLevel', v ? Number(v) : undefined)}
            options={[{ value: '', label: 'Not delegated by me' }, ...([1, 2, 3, 4, 5] as const).map(n => ({ value: String(n), label: DELEGATION_LEVELS[n] }))]} />
        )}
        {team.length > 0 && <MemberPicker label="About (optional)" multi value={f.memberIds} set={v => set('memberIds', v)} list={team} />}
        <div class="field">
          <DateField label="Due (optional)" value={f.due} set={v => set('due', v)} />
          <div class="chips">
            <button type="button" class="btn sm ghost" onClick={() => quickDue(1)}>Tomorrow</button>
            <button type="button" class="btn sm ghost" onClick={() => quickDue(7)}>In a week</button>
            <button type="button" class="btn sm ghost" onClick={() => quickDue(14)}>In 2 weeks</button>
            {f.due && <button type="button" class="btn sm ghost" onClick={() => set('due', undefined)}>No date</button>}
          </div>
        </div>
        <div class="field"><span class="label">Priority</span>
          <Seg label="Priority" block value={f.priority} set={v => set('priority', v)} options={[{ value: 'normal', label: 'Normal' }, { value: 'high', label: 'High' }]} />
        </div>
        <Check checked={f.inReport} set={v => set('inReport', v)}>Show under "Risks & asks" in the report</Check>
        {point && (
          <div class="field"><span class="label">Status</span>
            <Seg label="Status" block value={f.status} set={v => set('status', v)} options={(Object.keys(POINT_STATUS_LABELS) as PointStatus[]).map(s => ({ value: s, label: POINT_STATUS_LABELS[s] }))} />
          </div>
        )}
        <Area label="Detail (optional)" rows={3} value={f.detail} set={v => set('detail', v)} />
        {point && (f.status === 'done' || f.status === 'dropped') && <Text label="Resolution (optional)" value={f.resolution} set={v => set('resolution', v)} maxLength={1000} />}
      </form>
    </Sheet>
  );
}
