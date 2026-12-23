// Leave form (LEV-01) with the coverage warning (LEV-05): it shows the days the leave would push below the
// rule and who else is out; you can still save.
import { useState } from 'preact/hooks';
import { addDays, formatDate, todayISO } from '../../core/dates';
import { leaveConflicts, leaveDays } from '../../core/calc/leave';
import { LEAVE_KIND_LABELS, LEAVE_STATUS_LABELS, type Leave, type LeaveKind, type LeaveStatus } from '../../core/model/types';
import { coverageCtx, coverageTeam } from '../../app/data';
import { app, members, run } from '../../app/state';
import { Area, Check, DateField, Errors, Select, useForm } from '../../ui/form';
import { Icon } from '../../ui/icons';
import { Sheet } from '../../ui/Sheet';

const kindOptions = (Object.keys(LEAVE_KIND_LABELS) as LeaveKind[]).map(k => ({ value: k, label: LEAVE_KIND_LABELS[k] }));
const statusOptions = (Object.keys(LEAVE_STATUS_LABELS) as LeaveStatus[]).map(k => ({ value: k, label: LEAVE_STATUS_LABELS[k] }));

export function LeaveForm({ leave, memberId, start, end: endIn, kind, onClose }: { leave?: Leave; memberId?: string; start?: string; end?: string; kind?: LeaveKind; onClose: () => void }) {
  const today = todayISO();
  const first = leave?.start ?? start ?? addDays(today, 1);
  const [f, set] = useForm({
    memberId: leave?.memberId ?? memberId ?? '',
    kind: (leave?.kind ?? kind ?? 'planned') as LeaveKind,
    start: first as string | undefined,
    end: (leave?.end ?? endIn ?? first) as string | undefined,
    halfStart: !!leave?.halfStart,
    halfEnd: !!leave?.halfEnd,
    status: (leave?.status ?? 'approved') as LeaveStatus,
    note: leave?.note ?? '',
  });
  const [problems, setProblems] = useState<string[]>([]);
  const team = coverageTeam();
  const pickable = [...members({ withMe: true })];
  const m = app.repo.find('member', f.memberId);
  const oneDay = !!f.start && f.start === f.end;
  const end = f.end && f.start && f.end < f.start ? f.start : f.end;
  const draft = { id: leave?.id, memberId: f.memberId, start: f.start ?? '', end: end ?? '', halfStart: f.halfStart, halfEnd: !oneDay && f.halfEnd };
  const ctx = coverageCtx();
  const conflicts = f.memberId && f.status !== 'cancelled' && team.some(x => x.id === f.memberId) ? leaveConflicts(draft, team, ctx) : [];
  const days = m && draft.start && draft.end >= draft.start ? leaveDays({ ...draft, status: f.status } as Leave, m, ctx) : 0;

  const save = async (e?: Event) => {
    e?.preventDefault();
    const fields = { memberId: f.memberId, kind: f.kind, start: f.start ?? '', end: end ?? '', halfStart: f.halfStart, halfEnd: !oneDay && f.halfEnd, status: f.status, note: f.note };
    const who = m ? m.shortName || m.name : 'leave';
    const label = leave ? `Saved leave of ${who}` : `Added leave for ${who}`;
    const res = await run(label, () => leave ? app.cmd.update('leave', leave.id, fields, label) : app.cmd.create('leave', fields, label));
    if (res.ok) onClose(); else setProblems(res.problems);
  };
  const remove = async () => {
    if (!leave) return;
    await run('Deleted leave', () => app.cmd.remove('leave', leave.id, 'Deleted leave'));
    onClose();
  };
  const setStart = (v: string | undefined) => { set('start', v); if (v && (!f.end || f.end < v || f.end === f.start)) set('end', v); };

  return (
    <Sheet title={leave ? 'Leave' : 'Add leave'} onClose={onClose}
      footer={<>{leave && <button type="button" class="btn ghost danger" onClick={remove}>Delete</button>}<span class="spacer" />{leave && leave.status !== 'cancelled' && <a class="btn" href={`#/leave/plan/${leave.start < todayISO() ? todayISO() : leave.start}/${leave.end}/${leave.id}`} onClick={onClose}>Plan cover</a>}<button type="button" class="btn" onClick={onClose}>Cancel</button><button type="submit" form="leave-form" class="btn primary">Save</button></>}>
      <form id="leave-form" class="form" onSubmit={save}>
        <Errors list={problems} />
        {!memberId && !leave && <Select label="Who" value={f.memberId} set={v => set('memberId', v)} options={[{ value: '', label: 'Pick…' }, ...pickable.map(x => ({ value: x.id, label: x.isMe ? `${x.name} (me)` : x.name }))]} />}
        <div class="row2">
          <DateField label="First day" value={f.start} set={setStart} />
          <DateField label="Last day" value={f.end} set={v => set('end', v)} />
        </div>
        <div class="chips">
          {oneDay ? <Check checked={f.halfStart} set={v => set('halfStart', v)}>Half day</Check> : <>
            <Check checked={f.halfStart} set={v => set('halfStart', v)}>First day: afternoon only</Check>
            <Check checked={f.halfEnd} set={v => set('halfEnd', v)}>Last day: morning only</Check>
          </>}
        </div>
        {m && draft.start && <p class="muted small" style={{ margin: 0 }}>{days === 0 ? 'No working days in this range (weekend or holidays).' : `${days} working day${days === 1 ? '' : 's'}.`}</p>}
        {conflicts.length > 0 && (
          <div class="notice warn" role="alert">
            <b><Icon name="alert" /> Coverage drops below the rule on {conflicts.length} day{conflicts.length === 1 ? '' : 's'}</b>
            <ul style={{ margin: '6px 0 0', paddingLeft: '18px' }}>
              {conflicts.slice(0, 5).map(d => (
                <li key={d.date}>{formatDate(d.date, { weekday: true, year: false })}: {d.pct}% at work{d.away.length ? `, out: ${d.away.map(a => (a.member.shortName || a.member.name) + (a.half ? ' (½)' : '')).join(', ')}` : ''}{d.projectGaps.length ? `; nobody for ${d.projectGaps.map(p => p.name).join(', ')}` : ''}</li>
              ))}
            </ul>
            <span class="small">You can still save; agree who covers.</span>
          </div>
        )}
        <div class="row2">
          <Select label="Kind" value={f.kind} set={v => set('kind', v)} options={kindOptions} />
          <Select label="Status" value={f.status} set={v => set('status', v)} options={statusOptions} />
        </div>
        <Area label="Note (optional)" hint="Never a medical reason." rows={2} value={f.note} set={v => set('note', v)} maxLength={300} />
      </form>
    </Sheet>
  );
}
